'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { createServer } = require('node:net');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

let child;
let baseUrl;
let tempDir;

async function unusedPort() {
  const server = createServer();
  await new Promise((resolve, reject) => server.listen(0, '127.0.0.1', resolve).once('error', reject));
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}

before(async () => {
  tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'minion-rush-test-'));
  const port = await unusedPort();
  baseUrl = `http://127.0.0.1:${port}`;
  child = spawn(process.execPath, ['src/server.js'], {
    cwd: path.resolve(__dirname, '..'),
    env: {
      ...process.env,
      PORT: String(port),
      BASE_URL: baseUrl,
      SESSION_SECRET: 'test-only-secret-with-more-than-thirty-two-characters',
      DATA_FILE: path.join(tempDir, 'store.json'),
      COOKIE_SECURE: 'false',
      LEGACY_PROTOCOL_LOG: 'false'
    },
    stdio: ['ignore', 'ignore', 'pipe']
  });

  let stderr = '';
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', chunk => { stderr += chunk; });
  let ready = false;
  for (let attempt = 0; attempt < 100; attempt++) {
    if (child.exitCode !== null) throw new Error(`Test server exited early: ${stderr}`);
    try {
      const response = await fetch(`${baseUrl}/api/health`);
      if (response.ok) { ready = true; break; }
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  if (!ready) throw new Error(`Test server did not become ready: ${stderr}`);
});

after(async () => {
  if (child && child.exitCode === null) {
    child.kill('SIGTERM');
    await Promise.race([
      new Promise(resolve => child.once('exit', resolve)),
      new Promise(resolve => setTimeout(resolve, 2000))
    ]);
    if (child.exitCode === null) child.kill('SIGKILL');
  }
  if (tempDir) await fs.rm(tempDir, { recursive: true, force: true });
});

test('health endpoint reports the community API', async () => {
  const response = await fetch(`${baseUrl}/api/health`);
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.ok, true);
  assert.equal(data.service, 'minion-rush-community-api');
});

test('public config advertises the event feed and display-only store', async () => {
  const response = await fetch(`${baseUrl}/api/game/config`);
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.content.events.available, true);
  assert.equal(data.content.events.list, `${baseUrl}/api/events`);
  assert.equal(data.store.catalog_display_only, true);
  assert.equal(data.store.purchases_enabled, false);
});

test('public event feed is available and returns an empty list before events are configured', async () => {
  const response = await fetch(`${baseUrl}/api/events`);
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.deepEqual(data.events, []);
  assert.ok(data.serverTime);
});

test('game ticket exchange rejects malformed tickets', async () => {
  const response = await fetch(`${baseUrl}/api/game/session/exchange`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ticket: 'short' })
  });
  assert.equal(response.status, 400);
  assert.equal((await response.json()).error, 'invalid_game_ticket');
});

test('game ticket exchange rejects unknown tickets', async () => {
  const response = await fetch(`${baseUrl}/api/game/session/exchange`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ticket: 'x'.repeat(48) })
  });
  assert.equal(response.status, 401);
  assert.equal((await response.json()).error, 'game_ticket_expired_or_used');
});

test('player and cloud-save endpoints require authentication', async () => {
  const me = await fetch(`${baseUrl}/api/me`);
  const save = await fetch(`${baseUrl}/api/save`);
  assert.equal(me.status, 401);
  assert.equal(save.status, 401);
});

test('legacy sync and race endpoints require authentication', async () => {
  const sync = await fetch(`${baseUrl}/public/api_v10/scripts/general/sync_all.php`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sample: true })
  });
  const race = await fetch(`${baseUrl}/public/api_v10/scripts/multiplayer/start_race.php`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ theme_name: 'test' })
  });
  assert.equal(sync.status, 401);
  assert.equal(race.status, 401);
});

test('unmapped inventory endpoint does not claim a successful sync', async () => {
  const response = await fetch(`${baseUrl}/public/api_v10/scripts/server_inventory/powerups_sync.php`, {
    method: 'POST'
  });
  assert.equal(response.status, 501);
  assert.equal((await response.json()).error, 'legacy_protocol_not_mapped');
});
