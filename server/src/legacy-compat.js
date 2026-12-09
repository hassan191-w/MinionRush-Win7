'use strict';

// Compatibility endpoints for the legacy Minion Rush PHP API.
// These routes intentionally exclude all billing, IAP and store endpoints.
// The old client wire format is only partially documented; responses are
// normalized JSON until a real client capture confirms the original schema.

function validateRaceSubmission(race, playerId, score) {
  if (!race) return 'race_not_found';
  if (!['open', 'finishing'].includes(race.status)) return 'race_not_open';
  if (!Array.isArray(race.players) || !race.players.includes(playerId)) return 'player_not_in_race';
  if (!Number.isSafeInteger(score) || score < 0 || score > 100000000) return 'invalid_score';
  if ((race.results || []).some(result => result.playerId === playerId)) return 'result_already_submitted';
  return null;
}

function recordRaceFinish(race, result) {
  race.results ||= [];
  const finishOrder = race.results.length + 1;
  const recorded = { ...result, finishOrder };
  race.results.push(recorded);
  if (!race.winner) {
    race.winner = {
      playerId: recorded.playerId,
      displayName: recorded.displayName,
      finishOrder,
      finishedAt: recorded.submittedAt
    };
  }
  race.status = 'finishing';
  if (race.results.length >= race.players.length) race.status = 'finished';
  return recorded;
}

function fillLegacyRaceWithBots(race, now = Date.now()) {
  if (!race || race.mode === 'time_attack' || race.status !== 'open' ||
      race.matchmaking?.status !== 'waiting') return false;
  const created = Date.parse(race.createdAt);
  if (!Number.isFinite(created) || now < created || now - created < 10_000) return false;
  race.bots ||= [];
  const names = ['Bot Rookie', 'Bot Runner', 'Bot Expert'];
  while (race.players.length < 4) {
    const index = race.bots.length;
    const id = `bot:${race.id}:${index + 1}`;
    if (!race.players.includes(id)) {
      race.players.push(id);
      race.bots.push({ id, displayName: names[index % names.length], isBot: true });
    }
  }
  race.matchmaking.status = 'ready';
  race.matchmaking.playerCount = race.players.length;
  race.matchmaking.botCount = race.bots.length;
  race.matchmaking.filledByBotsAt = new Date(now).toISOString();
  return true;
}

function joinLegacyMultiplayerMatch({ races, playerId, input, now = Date.now(), createId }) {
  const theme = typeof input.theme_name === 'string' ? input.theme_name.slice(0, 48) : 'Multiplayer Race';
  const length = Number.isSafeInteger(Number(input.length)) && Number(input.length) >= 0 ? Number(input.length) : 0;
  const windowMs = 10_000;
  const maxPlayers = 4;

  // Fill a queue with clearly marked NPC opponents once its wait window ends.
  for (const race of races) {
    if (race.matchmaking?.status !== 'waiting') continue;
    const created = Date.parse(race.createdAt);
    if (Number.isFinite(created) && now >= created && now - created >= windowMs) {
      fillLegacyRaceWithBots(race, now);
    } else if (!Number.isFinite(created) || now < created) {
      race.matchmaking.status = 'expired';
      race.matchmaking.expiredAt = new Date(now).toISOString();
    }
  }

  // A retry reuses only a room that is still inside its queue window.
  const own = races.find(race =>
    race.mode !== 'time_attack' &&
    race.status === 'open' &&
    Array.isArray(race.players) &&
    race.players.includes(playerId) &&
    ['waiting', 'ready'].includes(race.matchmaking?.status)
  );
  if (own) return { race: own, matched: false, reused: true };

  const candidate = races.find(race => {
    if (race.mode === 'time_attack' || race.status !== 'open') return false;
    if (!Array.isArray(race.players) || race.players.length >= maxPlayers || race.players.includes(playerId)) return false;
    if (race.matchmaking?.status !== 'waiting') return false;
    const created = Date.parse(race.createdAt);
    if (!Number.isFinite(created) || now - created > windowMs || now < created) return false;
    return race.name === theme && Number(race.legacy?.length || 0) === length;
  });

  if (candidate) {
    candidate.players.push(playerId);
    candidate.matchmaking.playerCount = candidate.players.length;
    if (candidate.players.length >= maxPlayers) candidate.matchmaking.status = 'ready';
    return { race: candidate, matched: true, reused: false };
  }

  const race = {
    id: createId(),
    name: theme,
    status: 'open',
    createdBy: playerId,
    createdAt: new Date(now).toISOString(),
    players: [playerId],
    results: [],
    matchmaking: {
      status: 'waiting',
      playerCount: 1,
      maxPlayers,
      expiresAt: new Date(now + windowMs).toISOString()
    },
    legacy: {
      lane: input.lane ?? null,
      length,
      ghosts: input.ghosts ?? null,
      items: input.items ?? null,
      themes_info: input.themes_info ?? null
    }
  };
  races.unshift(race);
  races.splice(500);
  return { race, matched: false, reused: false };
}

function startTimeAttackRound(race, now = Date.now()) {
  race.currentRound = race.currentRound || 1;
  race.maxRounds = 5;
  race.roundDurationSeconds = 90;
  race.roundStartedAt = new Date(now).toISOString();
  race.status = 'open';
  return race;
}

function recordTimeAttackRoundFinish(race, result, now = Date.now()) {
  const startedAt = Date.parse(race.roundStartedAt);
  const elapsedMs = now - startedAt;
  if (!Number.isFinite(startedAt) || elapsedMs < 0) return { error: 'invalid_round_clock' };
  if (elapsedMs > 90000) {
    race.status = 'finished';
    race.outcome = 'lost';
    race.finishedAt = new Date(now).toISOString();
    return { error: 'round_time_expired', lost: true };
  }

  race.roundResults ||= [];
  const round = race.currentRound || 1;
  race.roundResults.push({
    round,
    playerId: result.playerId,
    score: result.score,
    elapsedMs,
    finishedAt: new Date(now).toISOString()
  });

  if (round >= 5) {
    race.currentRound = 5;
    race.status = 'finished';
    race.outcome = 'won';
    race.wonAt = new Date(now).toISOString();
    return { round, completed: true, won: true };
  }

  race.currentRound = round + 1;
  startTimeAttackRound(race, now);
  return { round, completed: false, won: false, nextRound: race.currentRound };
}

function installLegacyCompat({ app, auth, store, persist, crypto, inspectSave, registerSaveViolation, clearSaveIntegrityAfterCleanSave }) {
  const router = require('express').Router();

  function bodyObject(req) {
    if (req.body && typeof req.body === 'object' && !Array.isArray(req.body)) return req.body;
    return {};
  }
  function asInt(value, fallback = 0) {
    const n = Number(value);
    return Number.isSafeInteger(n) && n >= 0 ? n : fallback;
  }
  function publicPlayer(player) {
    return {
      player_id: player.id,
      player_name: player.displayName || 'Player',
      avatar_url: player.avatar || null
    };
  }
  function legacyOk(res, data = {}) {
    // Include common success indicators while the exact legacy envelope is
    // awaiting capture from the original client.
    return res.json({ success: 1, status: 'ok', ok: true, ...data });
  }

  // Cloud-save synchronization. Keep the complete submitted payload because
  // the game's save schema is proprietary and must not be flattened.
  router.post('/public/api_v10/scripts/general/sync_all.php', auth, async (req, res) => {
    const payload = bodyObject(req);
    if (!Object.keys(payload).length) return res.status(400).json({ success: 0, error: 'empty_sync_payload' });
    const bytes = Buffer.byteLength(JSON.stringify(payload));
    if (bytes > 128 * 1024) return res.status(413).json({ success: 0, error: 'sync_payload_too_large' });
    const issues = inspectSave(payload);
    if (issues.length) {
      const currentSave = req.player.save && typeof req.player.save === 'object' ? req.player.save : {};
      const result = registerSaveViolation({ player: req.player, store, currentSave, issues });
      await persist();
      return res.status(result.locked ? 423 : 422).json({
        success: 0,
        error: result.reset ? 'save_reset_after_three_warnings' : result.locked ? 'save_integrity_locked_until_clean_save' : 'save_integrity_warning',
        warning: result.warnings,
        max_warnings: 3,
        reset: result.reset,
        locked: Boolean(result.locked),
        issues
      });
    }
    if (clearSaveIntegrityAfterCleanSave) clearSaveIntegrityAfterCleanSave(req.player);
    req.player.save = { ...(req.player.save || {}), legacySync: payload };
    req.player.saveUpdatedAt = new Date().toISOString();
    req.player.updatedAt = req.player.saveUpdatedAt;
    await persist();
    return legacyOk(res, { player: publicPlayer(req.player), updated_at: req.player.updatedAt });
  });

  // Multiplayer start/end. We retain the client race metadata and submitted
  // scores, but do not claim anti-cheat verification.
  router.post('/public/api_v10/scripts/multiplayer/start_race.php', auth, async (req, res) => {
    const input = bodyObject(req);
    const result = joinLegacyMultiplayerMatch({
      races: store.races,
      playerId: req.player.id,
      input,
      createId: () => crypto.randomUUID()
    });
    if (result.race.matchmaking?.status === 'waiting') {
      const waitingRace = result.race;
      const timer = setTimeout(async () => {
        if (fillLegacyRaceWithBots(waitingRace)) await persist();
      }, 10_000);
      timer.unref?.();
    }
    await persist();
    return legacyOk(res, {
      race_id: result.race.id,
      client_race_id: result.race.id,
      matchmaking_status: result.race.matchmaking.status,
      player_count: result.race.players.length,
      max_players: result.race.matchmaking.maxPlayers,
      matched: result.matched,
      race: result.race
    });
  });

  router.post('/public/api_v10/scripts/multiplayer/end_race.php', auth, async (req, res) => {
    const input = bodyObject(req);
    const raceId = String(input.client_race_id || input.race_id || '');
    const race = store.races.find(item => item.id === raceId && item.mode !== 'time_attack');
    const scoreValue = input.new_score ?? (Number(input.position_score) + Number(input.streak_score));
    const score = Number(scoreValue);
    const validationError = validateRaceSubmission(race, req.player.id, score);
    if (validationError) {
      const status = validationError === 'race_not_found' ? 404
        : validationError === 'player_not_in_race' ? 403
        : validationError === 'invalid_score' ? 400 : 409;
      return res.status(status).json({ success: 0, error: validationError });
    }
    {
      const result = recordRaceFinish(race, {
        playerId: req.player.id,
        displayName: req.player.displayName || 'Player',
        score,
        submittedAt: new Date().toISOString(),
        legacy: {
          theme: input.theme ?? null,
          theme_version: input.theme_version ?? null,
          ghost_version: input.ghost_version ?? null,
          winning_streak: asInt(input.winning_streak),
          max_winning_streak: asInt(input.max_winning_streak)
        }
      });
      store.leaderboard.push({
        playerId: req.player.id,
        displayName: req.player.displayName || 'Player',
        score,
        raceId: race.id,
        submittedAt: new Date().toISOString()
      });
      // NPC results complete the room but never enter the real-player leaderboard.
      for (const bot of race.bots || []) {
        if (race.results.some(item => item.playerId === bot.id)) continue;
        const botScore = Math.max(0, Math.min(100000000, Math.round(score * (0.72 + ((race.bots.indexOf(bot) + 1) * 0.11)))));
        race.results.push({
          playerId: bot.id,
          displayName: bot.displayName,
          score: botScore,
          submittedAt: new Date().toISOString(),
          isBot: true
        });
      }
      race.results.sort((a, b) => b.score - a.score);
      race.results.forEach((item, index) => { item.finishOrder = index + 1; });
      const winner = race.results[0];
      if (winner) race.winner = {
        playerId: winner.playerId,
        displayName: winner.displayName,
        finishOrder: 1,
        finishedAt: winner.submittedAt,
        isBot: Boolean(winner.isBot)
      };
      if (race.results.length >= race.players.length) race.status = 'finished';
      req.player.stats ||= { runs: 0, bestScore: 0 };
      req.player.stats.runs += 1;
      req.player.stats.bestScore = Math.max(req.player.stats.bestScore || 0, score);
    }
    await persist();
    return legacyOk(res, { race_id: race.id, score, race });
  });

  // Time-attack records share the same storage model but remain distinguishable.
  router.post('/public/api_v10/scripts/time_attack/start_race.php', auth, async (req, res) => {
    const race = startTimeAttackRound({
      id: crypto.randomUUID(), name: 'Time Attack', mode: 'time_attack',
      status: 'open', createdBy: req.player.id, createdAt: new Date().toISOString(),
      players: [req.player.id], results: [], roundResults: [], legacy: bodyObject(req)
    });
    store.races.unshift(race);
    store.races = store.races.slice(0, 500);
    await persist();
    return legacyOk(res, {
      race_id: race.id, client_race_id: race.id,
      round: race.currentRound, max_rounds: race.maxRounds,
      round_duration_seconds: race.roundDurationSeconds,
      round_started_at: race.roundStartedAt
    });
  });

  router.post('/public/api_v10/scripts/time_attack/end_race.php', auth, async (req, res) => {
    const input = bodyObject(req);
    const raceId = String(input.client_race_id || input.race_id || '');
    const race = store.races.find(item => item.id === raceId && item.mode === 'time_attack');
    if (!race) return res.status(404).json({ success: 0, error: 'time_attack_not_found' });
    if (race.status !== 'open') return res.status(409).json({ success: 0, error: 'time_attack_not_open' });
    if (!race.players.includes(req.player.id)) return res.status(403).json({ success: 0, error: 'player_not_in_time_attack' });
    const score = Number(input.new_score ?? input.score);
    if (!Number.isSafeInteger(score) || score < 0 || score > 100000000) {
      return res.status(400).json({ success: 0, error: 'invalid_score' });
    }
    const progress = recordTimeAttackRoundFinish(race, {
      playerId: req.player.id, score
    });
    if (progress.error) {
      const status = progress.error === 'round_time_expired' ? 409 : 400;
      return res.status(status).json({ success: 0, error: progress.error, round: race.currentRound });
    }
    const submittedAt = new Date().toISOString();
    race.results.push({
      playerId: req.player.id, displayName: req.player.displayName || 'Player',
      score, round: progress.round, submittedAt
    });
    store.leaderboard.push({
      playerId: req.player.id, displayName: req.player.displayName || 'Player',
      score, raceId: race.id, round: progress.round, submittedAt
    });
    await persist();
    return legacyOk(res, {
      race_id: race.id, score, round_completed: progress.round,
      current_round: race.currentRound, max_rounds: race.maxRounds,
      round_duration_seconds: race.roundDurationSeconds,
      next_round: progress.nextRound ?? null,
      won: progress.won, status: race.status
    });
  });

  // Leaderboard score posts used by several legacy game modes.
  for (const endpoint of [
    '/public/api_v10/post_score.php',
    '/public/api_v10/post_score_event.php',
    '/public/api_v10/post_score_map.php'
  ]) {
    router.post(endpoint, auth, async (req, res) => {
      const input = bodyObject(req);
      const score = asInt(input.score, asInt(input.new_score));
      store.leaderboard.push({
        playerId: req.player.id,
        displayName: req.player.displayName || 'Player',
        score,
        submittedAt: new Date().toISOString(),
        source: endpoint.split('/').pop()
      });
      store.leaderboard = store.leaderboard.slice(-5000);
      req.player.stats ||= { runs: 0, bestScore: 0 };
      req.player.stats.bestScore = Math.max(req.player.stats.bestScore || 0, score);
      await persist();
      return legacyOk(res, { score });
    });
  }

  // Other discovered routes are deliberately reported as unsupported rather
  // than returning fake success or touching inventory/store state.
  const unsupported = [
    '/public/api_v10/scripts/server_inventory/gadget_pods_sync.php',
    '/public/api_v10/scripts/server_inventory/powerups_sync.php',
    '/public/api_v10/scripts/gadget_pods/open_gadget_pod.php',
    '/public/api_v10/scripts/gifts/claim_gift.php',
    '/public/api_v10/scripts/tle/claim_tle.php',
    '/public/api_v10/awards_script.php',
    '/social_player.php'
  ];
  for (const endpoint of unsupported) {
    router.all(endpoint, (_req, res) => res.status(501).json({
      success: 0,
      error: 'legacy_protocol_not_mapped',
      endpoint
    }));
  }

  app.use(router);
}

module.exports = { installLegacyCompat, validateRaceSubmission, recordRaceFinish, joinLegacyMultiplayerMatch, fillLegacyRaceWithBots, startTimeAttackRound, recordTimeAttackRoundFinish };
