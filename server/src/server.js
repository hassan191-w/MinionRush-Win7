'use strict';

require('dotenv').config();
const express = require('express');
const helmet = require('helmet');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const { installLegacyCompat } = require('./legacy-compat');
const { installLegacyProtocolObserver } = require('./legacy-protocol-observer');
const { parseCurrencyLimits, inspectSave, registerSaveViolation, clearSaveIntegrityAfterCleanSave, resetPlayerGameData } = require('./save-integrity');
const { installEventAdminRoutes } = require('./event-admin');
const SAVE_CURRENCY_LIMITS = parseCurrencyLimits(process.env.SAVE_CURRENCY_LIMITS_JSON || '{}');

const app = express();
const PORT = Number(process.env.PORT || 3000);
const BASE_URL = process.env.BASE_URL || `http://localhost:${PORT}`;
const DATA_FILE = path.resolve(process.env.DATA_FILE || './data/store.json');
const SECRET = process.env.SESSION_SECRET || '';
const COOKIE_SECURE = process.env.COOKIE_SECURE === 'true';
const COOKIE = 'mr_session';
const OAUTH_COOKIE = 'mr_oauth_state';
const SESSION_TTL = 30 * 24 * 60 * 60 * 1000;
const GAME_TOKEN_TTL = 14 * 24 * 60 * 60 * 1000;
const GAME_TICKET_TTL = 2 * 60 * 1000;
const GAME_CALLBACK_URI = process.env.GAME_CALLBACK_URI || 'minionrush://auth';

if (SECRET.length < 32) {
  console.error('SESSION_SECRET must be at least 32 characters. Copy .env.example to .env and set it.');
  process.exit(1);
}

app.disable('x-powered-by');
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(express.json({ limit: '256kb' }));
app.use(express.urlencoded({ extended: false, limit: '256kb' }));
// Optional: log legacy request shape only (never tokens or payload values).
installLegacyProtocolObserver(app);
app.use(express.static(path.join(__dirname, '..', 'public')));
app.get('/', (_req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'index.html')));

let store = { players: {}, sessions: {}, gameTokens: {}, gameTickets: {}, races: [], leaderboard: [], events: [], quarantinedSaves: [] };
let writeQueue = Promise.resolve();

async function loadStore() {
  await fs.mkdir(path.dirname(DATA_FILE), { recursive: true });
  try {
    store = JSON.parse(await fs.readFile(DATA_FILE, 'utf8'));
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
    await persist();
  }
  store.players ||= {};
  store.sessions ||= {};
  store.gameTokens ||= {};
  store.gameTickets ||= {};
  store.races ||= [];
  store.leaderboard ||= [];
  store.events ||= [];
  store.quarantinedSaves ||= [];
  pruneSessions();
}
function persist() {
  writeQueue = writeQueue.then(async () => {
    const tmp = DATA_FILE + '.tmp';
    await fs.writeFile(tmp, JSON.stringify(store, null, 2), { mode: 0o600 });
    await fs.rename(tmp, DATA_FILE);
  });
  return writeQueue;
}
function pruneSessions() {
  const now = Date.now();
  for (const [id, s] of Object.entries(store.sessions)) if (s.expiresAt < now) delete store.sessions[id];
  for (const [hash, s] of Object.entries(store.gameTokens || {})) if (s.expiresAt < now) delete store.gameTokens[hash];
  for (const [hash, t] of Object.entries(store.gameTickets || {})) if (t.expiresAt < now) delete store.gameTickets[hash];
}
function sign(value) {
  return crypto.createHmac('sha256', SECRET).update(value).digest('hex');
}
function safeEqual(a, b) {
  const x = Buffer.from(String(a)); const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
function parseCookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
function setCookie(res, name, value, maxAge) {
  res.append('Set-Cookie', `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${COOKIE_SECURE ? '; Secure' : ''}`);
}
function clearCookie(res, name) {
  res.append('Set-Cookie', `${name}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${COOKIE_SECURE ? '; Secure' : ''}`);
}
function newSession(res, playerId) {
  const id = crypto.randomBytes(32).toString('hex');
  store.sessions[id] = { playerId, expiresAt: Date.now() + SESSION_TTL };
  setCookie(res, COOKIE, id + '.' + sign(id), SESSION_TTL / 1000);
}
function authCookie(req, res, next) {
  const token = parseCookies(req)[COOKIE] || '';
  const [id, mac] = token.split('.');
  if (!id || !mac || !safeEqual(sign(id), mac)) return res.status(401).json({ error: 'login_required' });
  const session = store.sessions[id];
  if (!session || session.expiresAt < Date.now()) {
    delete store.sessions[id];
    return res.status(401).json({ error: 'session_expired' });
  }
  req.player = store.players[session.playerId];
  if (!req.player) return res.status(401).json({ error: 'player_not_found' });
  req.sessionId = id;
  next();
}
function tokenHash(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}
function authGame(req, res, next) {
  const header = req.get('authorization') || '';
  const match = /^Bearer ([A-Za-z0-9_-]{40,})$/.exec(header);
  if (!match) return res.status(401).json({ error: 'game_login_required' });
  const hash = tokenHash(match[1]);
  const session = store.gameTokens[hash];
  if (!session || session.expiresAt < Date.now()) {
    if (session) delete store.gameTokens[hash];
    return res.status(401).json({ error: 'game_token_expired' });
  }
  req.player = store.players[session.playerId];
  if (!req.player) return res.status(401).json({ error: 'player_not_found' });
  req.gameTokenHash = hash;
  next();
}
function auth(req, res, next) {
  if ((req.get('authorization') || '').startsWith('Bearer ')) return authGame(req, res, next);
  return authCookie(req, res, next);
}
function publicPlayer(p) {
  return { id: p.id, displayName: p.displayName, avatar: p.avatar || null, createdAt: p.createdAt, updatedAt: p.updatedAt };
}
function validText(v, max = 32) { return typeof v === 'string' && v.trim().length > 0 && v.trim().length <= max; }

app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'minion-rush-community-api', version: '0.1.0' }));

// Public service directory for the game client. BASE_URL must be the stable,
// public HTTPS origin configured by the server operator (not localhost).
app.get('/api/game/config', (_req, res) => {
  let origin;
  try {
    const parsed = new URL(BASE_URL);
    if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('invalid_protocol');
    origin = parsed.origin;
  } catch {
    return res.status(503).json({ error: 'public_server_url_not_configured' });
  }

  const url = (path) => origin + path;
  res.set('Cache-Control', 'public, max-age=60');
  res.json({
    service: 'minion-rush-community',
    api_version: 1,
    server: { origin, secure: origin.startsWith('https://') },
    account: {
      discord_login: url('/api/auth/discord?client=game'),
      game_ticket_exchange: url('/api/game/session/exchange'),
      profile: url('/api/me'),
      logout: url('/api/logout')
    },
    integrity: {
      modified_client_detection: false,
      note: 'Requires a signed client-side integrity check; the server cannot prove a local EXE is modified from save data alone.'
    },
    cloud_save: {
      get: url('/api/save'),
      put: url('/api/save'),
      reset: url('/api/game/reset'),
      available: true,
      integrity: {
        warning_limit: 3,
        currency_checks_enabled: Object.keys(SAVE_CURRENCY_LIMITS).length > 0,
        server_configured_currency_paths: Object.keys(SAVE_CURRENCY_LIMITS).length
      }
    },
    competition: {
      leaderboard: url('/api/leaderboard'),
      races: url('/api/races'),
      time_attack_start: url('/public/api_v10/scripts/time_attack/start_race.php'),
      time_attack_finish: url('/public/api_v10/scripts/time_attack/end_race.php'),
      multiplayer_start: url('/public/api_v10/scripts/multiplayer/start_race.php'),
      multiplayer_finish: url('/public/api_v10/scripts/multiplayer/end_race.php'),
      available: true,
      matchmaking: true,
      matchmaking_limits: { max_players: 4, queue_window_seconds: 10, fill_empty_seats_with_bots: true },
      bots: { enabled: true, label: 'Bot', excluded_from_real_player_leaderboard: true },
      score_verification: false
    },
    content: {
      events: { list: url('/api/events'), available: true },
      resources: { available: false },
      advertising: { available: false }
    },
    store: { catalog_display_only: true, purchases_enabled: false },
    updated_at: new Date().toISOString()
  });
});

app.get('/api/auth/discord', (req, res) => {
  const { DISCORD_CLIENT_ID, DISCORD_REDIRECT_URI } = process.env;
  if (!DISCORD_CLIENT_ID || !DISCORD_REDIRECT_URI) return res.status(503).json({ error: 'discord_oauth_not_configured' });
  const state = crypto.randomBytes(24).toString('hex');
  const flow = req.query.client === 'game' ? 'game' : 'web';
  setCookie(res, OAUTH_COOKIE, state + '.' + flow, 600);
  const url = new URL('https://discord.com/oauth2/authorize');
  url.searchParams.set('client_id', DISCORD_CLIENT_ID);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('redirect_uri', DISCORD_REDIRECT_URI);
  url.searchParams.set('scope', 'identify');
  url.searchParams.set('state', state);
  res.redirect(url.toString());
});

app.get('/api/auth/discord/callback', async (req, res) => {
  const cookieState = parseCookies(req)[OAUTH_COOKIE] || '';
  clearCookie(res, OAUTH_COOKIE);
  const [expected, flow = 'web'] = cookieState.split('.');
  if (!req.query.code || !req.query.state || !safeEqual(expected, req.query.state) || !['web', 'game'].includes(flow)) return res.status(400).send('Discord sign-in could not be verified. Return to the game and try again.');
  try {
    const form = new URLSearchParams({
      client_id: process.env.DISCORD_CLIENT_ID,
      client_secret: process.env.DISCORD_CLIENT_SECRET,
      grant_type: 'authorization_code',
      code: String(req.query.code),
      redirect_uri: process.env.DISCORD_REDIRECT_URI
    });
    const tokenResponse = await fetch('https://discord.com/api/oauth2/token', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: form
    });
    if (!tokenResponse.ok) throw new Error('Discord token exchange failed');
    const token = await tokenResponse.json();
    const userResponse = await fetch('https://discord.com/api/users/@me', {
      headers: { Authorization: `Bearer ${token.access_token}` }
    });
    if (!userResponse.ok) throw new Error('Discord profile request failed');
    const discordUser = await userResponse.json();
    const id = String(discordUser.id);
    const now = new Date().toISOString();
    const avatar = discordUser.avatar ? `https://cdn.discordapp.com/avatars/${id}/${discordUser.avatar}.png` : null;
    store.players[id] ||= { id, createdAt: now, save: {}, stats: { runs: 0, bestScore: 0 } };
    store.players[id].displayName = String(discordUser.global_name || discordUser.username || 'Player').slice(0, 32);
    store.players[id].avatar = avatar;
    store.players[id].updatedAt = now;
    if (flow === 'game') {
      const ticket = crypto.randomBytes(32).toString('base64url');
      store.gameTickets[tokenHash(ticket)] = { playerId: id, expiresAt: Date.now() + GAME_TICKET_TTL };
      await persist();
      const callback = new URL(GAME_CALLBACK_URI);
      callback.searchParams.set('ticket', ticket);
      return res.redirect(callback.toString());
    }
    newSession(res, id);
    await persist();
    res.redirect(BASE_URL + '/');
  } catch (err) {
    console.error('Discord OAuth error:', err.message);
    res.status(502).send('Discord sign-in failed. Please try again later.');
  }
});

app.post('/api/game/session/exchange', async (req, res) => {
  const ticket = typeof req.body?.ticket === 'string' ? req.body.ticket : '';
  if (ticket.length < 40 || ticket.length > 128) return res.status(400).json({ error: 'invalid_game_ticket' });
  const hash = tokenHash(ticket);
  const pending = store.gameTickets[hash];
  delete store.gameTickets[hash];
  if (!pending || pending.expiresAt < Date.now()) {
    await persist();
    return res.status(401).json({ error: 'game_ticket_expired_or_used' });
  }
  const token = crypto.randomBytes(48).toString('base64url');
  store.gameTokens[tokenHash(token)] = { playerId: pending.playerId, expiresAt: Date.now() + GAME_TOKEN_TTL };
  await persist();
  res.json({ access_token: token, token_type: 'Bearer', expires_in: GAME_TOKEN_TTL / 1000 });
});
app.get('/api/me', auth, (req, res) => res.json({ player: publicPlayer(req.player), stats: req.player.stats || {} }));
app.post('/api/logout', auth, async (req, res) => {
  if (req.sessionId) delete store.sessions[req.sessionId];
  if (req.gameTokenHash) delete store.gameTokens[req.gameTokenHash];
  if (req.sessionId) clearCookie(res, COOKIE);
  await persist();
  res.json({ ok: true });
});

app.get('/api/save', auth, (req, res) => {
  const save = req.player.save && typeof req.player.save === 'object' ? req.player.save : {};
  const hasSave = Object.keys(save).length > 0;
  res.json({ hasSave, save: hasSave ? save : null, updatedAt: req.player.saveUpdatedAt || null, integrity: { warnings: req.player.saveIntegrity?.warnings || 0, maxWarnings: 3, resetAt: req.player.saveIntegrity?.resetAt || null } });
});
app.put('/api/save', auth, async (req, res) => {
  const save = req.body && req.body.save;
  if (!save || typeof save !== 'object' || Array.isArray(save) || Buffer.byteLength(JSON.stringify(save)) > 128 * 1024) {
    return res.status(400).json({ error: 'invalid_save', maxBytes: 131072 });
  }
  const issues = inspectSave(save, SAVE_CURRENCY_LIMITS);
  if (issues.length) {
    const currentSave = req.player.save && typeof req.player.save === 'object' ? req.player.save : {};
    const result = registerSaveViolation({ player: req.player, store, currentSave, issues });
    await persist();
    return res.status(result.locked ? 423 : 422).json({ error: result.reset ? 'save_reset_after_three_warnings' : result.locked ? 'save_integrity_locked_until_clean_save' : 'save_integrity_warning', warning: result.warnings, maxWarnings: 3, reset: result.reset, locked: Boolean(result.locked), issues });
  }
  clearSaveIntegrityAfterCleanSave(req.player);
  req.player.save = save;
  req.player.saveUpdatedAt = new Date().toISOString();
  req.player.updatedAt = req.player.saveUpdatedAt;
  await persist();
  res.json({ ok: true, hasSave: true, updatedAt: req.player.saveUpdatedAt, integrity: { warnings: req.player.saveIntegrity?.warnings || 0, maxWarnings: 3 } });
});


app.post('/api/game/reset', auth, async (req, res) => {
  if (req.body?.confirm !== 'RESET_MY_GAME') {
    return res.status(400).json({ error: 'explicit_confirmation_required', required: 'RESET_MY_GAME' });
  }
  const result = resetPlayerGameData({ player: req.player, store });
  await persist();
  res.json({
    ok: true,
    ...result,
    account_preserved: true,
    fresh_start: true,
    next: 'download_fresh_game_data',
    message: 'Your game progress was reset. The game client must now request the clean starter data and assets.'
  });
});

installEventAdminRoutes(app, { store, persist, adminToken: process.env.EVENTS_ADMIN_TOKEN || '' });

// Public event feed. Operators manage store.events through the protected admin endpoint;
// the client should treat serverTime as authoritative for event windows.
app.get('/api/events', (_req, res) => {
  const now = Date.now();
  const events = (store.events || []).filter(event => {
    if (!event || typeof event.id !== 'string' || typeof event.title !== 'string') return false;
    const end = event.endsAt ? Date.parse(event.endsAt) : NaN;
    return !Number.isFinite(end) || end > now;
  }).map(event => {
    const start = event.startsAt ? Date.parse(event.startsAt) : NaN;
    const end = event.endsAt ? Date.parse(event.endsAt) : NaN;
    return {
      id: event.id,
      title: event.title,
      description: typeof event.description === 'string' ? event.description : '',
      type: typeof event.type === 'string' ? event.type : 'challenge',
      startsAt: event.startsAt || null,
      endsAt: event.endsAt || null,
      status: Number.isFinite(start) && start > now ? 'upcoming' : 'active',
      rewards: Array.isArray(event.rewards) ? event.rewards : []
    };
  });
  res.set('Cache-Control', 'public, max-age=30');
  res.json({ events, serverTime: new Date(now).toISOString() });
});

app.get('/api/leaderboard', (req, res) => {
  const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100);
  const rows = [...store.leaderboard].sort((a, b) => b.score - a.score).slice(0, limit);
  res.json({ entries: rows });
});

// Community race API. Submitted scores are not independently anti-cheat verified.
app.post('/api/races', auth, async (req, res) => {
  const name = validText(req.body?.name, 48) ? req.body.name.trim() : 'Quick Race';
  const race = { id: crypto.randomUUID(), name, status: 'open', createdBy: req.player.id, createdAt: new Date().toISOString(), players: [req.player.id], results: [] };
  store.races.unshift(race);
  store.races = store.races.slice(0, 500);
  await persist();
  res.status(201).json({ race });
});
function publicRace(race) {
  return {
    id: race.id,
    name: race.name,
    mode: race.mode || 'multiplayer',
    status: race.status,
    createdAt: race.createdAt,
    playerCount: race.players.length,
    maxPlayers: race.matchmaking?.maxPlayers || race.players.length,
    matchmaking: race.matchmaking ? {
      status: race.matchmaking.status,
      playerCount: race.matchmaking.playerCount,
      maxPlayers: race.matchmaking.maxPlayers,
      expiresAt: race.matchmaking.expiresAt || null,
      botCount: race.matchmaking.botCount || 0,
      filledByBotsAt: race.matchmaking.filledByBotsAt || null
    } : null,
    players: race.players.map(id => {
      const bot = (race.bots || []).find(item => item.id === id);
      if (bot) return { id, displayName: bot.displayName, avatar: null, isBot: true };
      const player = store.players[id];
      return player ? { id, displayName: player.displayName, avatar: player.avatar || null, isBot: false } : { id, displayName: 'Player', avatar: null, isBot: false };
    }),
    results: (race.results || []).map(result => ({
      playerId: result.playerId,
      displayName: result.displayName,
      score: result.score,
      finishOrder: result.finishOrder || null,
      submittedAt: result.submittedAt,
      isBot: Boolean(result.isBot)
    })),
    bots: (race.bots || []).map(bot => ({
      id: bot.id, displayName: bot.displayName, isBot: true
    })),
    winner: race.winner || null
  };
}
app.get('/api/races', auth, (req, res) => {
  const status = ['open', 'finished'].includes(req.query.status) ? req.query.status : null;
  const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100);
  res.json({ races: store.races.filter(race => !status || race.status === status).slice(0, limit).map(publicRace) });
});
app.get('/api/races/:id', auth, (req, res) => {
  const race = store.races.find(r => r.id === req.params.id);
  if (!race) return res.status(404).json({ error: 'race_not_found' });
  res.json({ race: publicRace(race) });
});
app.post('/api/races/:id/join', auth, async (req, res) => {
  const race = store.races.find(r => r.id === req.params.id && r.status === 'open');
  if (!race) return res.status(404).json({ error: 'open_race_not_found' });
  if (!race.players.includes(req.player.id)) race.players.push(req.player.id);
  await persist();
  res.json({ race: publicRace(race) });
});
app.post('/api/races/:id/finish', auth, async (req, res) => {
  const race = store.races.find(r => r.id === req.params.id && r.status === 'open');
  const score = Number(req.body?.score);
  if (!race || !race.players.includes(req.player.id)) return res.status(404).json({ error: 'race_or_player_not_found' });
  if (!Number.isSafeInteger(score) || score < 0 || score > 100000000) return res.status(400).json({ error: 'invalid_score' });
  if (race.results.some(x => x.playerId === req.player.id)) return res.status(409).json({ error: 'result_already_submitted' });
  race.results.push({ playerId: req.player.id, displayName: req.player.displayName, score, submittedAt: new Date().toISOString() });
  if (race.results.length >= race.players.length) race.status = 'finished';
  store.leaderboard.push({ playerId: req.player.id, displayName: req.player.displayName, score, raceId: race.id, submittedAt: new Date().toISOString() });
  req.player.stats ||= { runs: 0, bestScore: 0 };
  req.player.stats.runs += 1;
  req.player.stats.bestScore = Math.max(req.player.stats.bestScore || 0, score);
  await persist();
  res.json({ ok: true, race: publicRace(race) });
});

installLegacyCompat({ app, auth, store, persist, crypto, inspectSave: (save) => inspectSave(save, SAVE_CURRENCY_LIMITS), registerSaveViolation, clearSaveIntegrityAfterCleanSave });

app.use((err, _req, res, _next) => {
  console.error('API error:', err.message);
  res.status(500).json({ error: 'internal_error' });
});

loadStore().then(() => {
  app.listen(PORT, '0.0.0.0', () => console.log(`Minion Rush API listening on ${PORT}`));
}).catch(err => {
  console.error('Could not load data store:', err);
  process.exit(1);
});
