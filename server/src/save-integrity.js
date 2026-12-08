'use strict';

function parseCurrencyLimits(raw = '{}') {
  let parsed;
  try {
    parsed = JSON.parse(raw || '{}');
  } catch {
    throw new Error('SAVE_CURRENCY_LIMITS_JSON must be valid JSON');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('SAVE_CURRENCY_LIMITS_JSON must be an object of dotted paths to maximum values');
  }
  const limits = {};
  for (const [path, maximum] of Object.entries(parsed)) {
    if (!path || path.length > 160 || !Number.isSafeInteger(maximum) || maximum < 0) {
      throw new Error('Each save currency limit must have a dotted path and a non-negative safe integer maximum');
    }
    limits[path] = maximum;
  }
  return limits;
}

function getPath(value, dottedPath) {
  return dottedPath.split('.').reduce((current, key) => {
    if (!current || typeof current !== 'object' || !Object.prototype.hasOwnProperty.call(current, key)) return undefined;
    return current[key];
  }, value);
}

function inspectSave(save, currencyLimits = {}) {
  const issues = [];
  for (const [path, maximum] of Object.entries(currencyLimits)) {
    const value = getPath(save, path);
    if (value === undefined) continue;
    if (!Number.isSafeInteger(value)) {
      issues.push({ path, code: 'invalid_currency_value' });
    } else if (value < 0) {
      issues.push({ path, code: 'negative_currency_value' });
    } else if (value > maximum) {
      issues.push({ path, code: 'currency_limit_exceeded', maximum });
    }
  }
  return issues;
}

function registerSaveViolation({ player, store, currentSave, issues, now = new Date().toISOString() }) {
  player.saveIntegrity ||= { warnings: 0, resetAt: null };
  if (player.saveIntegrity.resetAt) {
    return { reset: false, locked: true, warnings: 3, maxWarnings: 3 };
  }
  player.saveIntegrity.warnings += 1;
  player.saveIntegrity.lastWarningAt = now;
  player.saveIntegrity.lastIssueCodes = [...new Set(issues.map(issue => issue.code))];

  if (player.saveIntegrity.warnings < 3) {
    return { reset: false, warnings: player.saveIntegrity.warnings, maxWarnings: 3 };
  }

  // Quarantine the prior server copy instead of irreversibly destroying data.
  // The game receives a clean save and has no endpoint to restore this snapshot.
  store.quarantinedSaves ||= [];
  store.quarantinedSaves.push({
    playerId: player.id,
    quarantinedAt: now,
    reason: 'three_save_integrity_warnings',
    save: currentSave && typeof currentSave === 'object' ? currentSave : {}
  });
  store.quarantinedSaves = store.quarantinedSaves.slice(-500);
  player.save = {};
  player.saveUpdatedAt = now;
  player.saveIntegrity.resetAt = now;
  player.saveIntegrity.resetReason = 'three_save_integrity_warnings';
  return { reset: true, warnings: 3, maxWarnings: 3 };
}


function clearSaveIntegrityAfterCleanSave(player, now = new Date().toISOString()) {
  if (!player.saveIntegrity) return null;
  if (player.saveIntegrity.resetAt) {
    player.saveIntegrity.lastResetAt = player.saveIntegrity.resetAt;
    if (player.saveIntegrity.resetReason) {
      player.saveIntegrity.lastResetReason = player.saveIntegrity.resetReason;
    }
    player.saveIntegrity.warnings = 0;
    player.saveIntegrity.resetAt = null;
    delete player.saveIntegrity.resetReason;
    delete player.saveIntegrity.lastIssueCodes;
  }
  player.saveIntegrity.lastCleanSaveAt = now;
  return player.saveIntegrity;
}

function resetPlayerGameData({ player, store, now = new Date().toISOString() }) {
  const accountFields = new Set(['id', 'displayName', 'avatar', 'createdAt', 'updatedAt']);
  for (const key of Object.keys(player)) {
    if (!accountFields.has(key)) delete player[key];
  }
  player.save = {};
  player.saveUpdatedAt = now;
  player.stats = { runs: 0, bestScore: 0 };
  player.inventory = {};
  player.eventProgress = {};
  player.saveIntegrity = { warnings: 0, maxWarnings: 3, resetAt: now, resetReason: 'player_requested_full_reset' };
  player.updatedAt = now;
  store.leaderboard = (store.leaderboard || []).filter(row => row.playerId !== player.id);
  for (const race of store.races || []) {
    race.players = (race.players || []).filter(id => id !== player.id);
    race.results = (race.results || []).filter(result => result.playerId !== player.id);
    race.roundResults = (race.roundResults || []).filter(result => result.playerId !== player.id);
    if (race.winner?.playerId === player.id) delete race.winner;
  }
  store.quarantinedSaves = (store.quarantinedSaves || []).filter(item => item.playerId !== player.id);
  return { reset: true, resetAt: now };
}

module.exports = { parseCurrencyLimits, inspectSave, registerSaveViolation, clearSaveIntegrityAfterCleanSave, resetPlayerGameData };
