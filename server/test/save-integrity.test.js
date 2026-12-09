'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseCurrencyLimits, inspectSave, registerSaveViolation, clearSaveIntegrityAfterCleanSave, resetPlayerGameData } = require('../src/save-integrity');

test('requires explicit known currency paths and safe maximums', () => {
  assert.deepEqual(parseCurrencyLimits('{"wallet.coins":1000}'), { 'wallet.coins': 1000 });
  assert.throws(() => parseCurrencyLimits('{"wallet.coins":-1}'));
  assert.throws(() => parseCurrencyLimits('not-json'));
});

test('does not guess at unknown save fields when no limits are configured', () => {
  assert.deepEqual(inspectSave({ coins: 999999999, gems: 999999999 }), []);
});

test('flags a configured currency above its server-defined maximum', () => {
  assert.deepEqual(
    inspectSave({ wallet: { coins: 1001 } }, { 'wallet.coins': 1000 }),
    [{ path: 'wallet.coins', code: 'currency_limit_exceeded', maximum: 1000 }]
  );
});

test('flags negative and non-integer configured currency values', () => {
  assert.equal(inspectSave({ wallet: { coins: -1 } }, { 'wallet.coins': 1000 })[0].code, 'negative_currency_value');
  assert.equal(inspectSave({ wallet: { coins: 1.25 } }, { 'wallet.coins': 1000 })[0].code, 'invalid_currency_value');
});

test('first two confirmed violations warn without replacing the current save', () => {
  const player = { id: 'p1', save: { progress: 12 } };
  const store = { quarantinedSaves: [] };
  const currentSave = { progress: 12 };
  const issues = [{ path: 'wallet.coins', code: 'currency_limit_exceeded', maximum: 1000 }];
  assert.deepEqual(registerSaveViolation({ player, store, currentSave, issues, now: '2026-12-09T00:00:00.000Z' }), { reset: false, warnings: 1, maxWarnings: 3 });
  assert.deepEqual(registerSaveViolation({ player, store, currentSave, issues, now: '2026-12-09T00:01:00.000Z' }), { reset: false, warnings: 2, maxWarnings: 3 });
  assert.deepEqual(player.save, { progress: 12 });
  assert.equal(store.quarantinedSaves.length, 0);
});

test('third confirmed violation quarantines the old save and starts a clean save', () => {
  const player = { id: 'p1', save: { progress: 12 } };
  const store = { quarantinedSaves: [] };
  const currentSave = { progress: 12 };
  const issues = [{ path: 'wallet.coins', code: 'currency_limit_exceeded', maximum: 1000 }];
  for (let i = 0; i < 2; i++) registerSaveViolation({ player, store, currentSave, issues });
  const result = registerSaveViolation({ player, store, currentSave, issues, now: '2026-12-09T00:03:00.000Z' });
  assert.deepEqual(result, { reset: true, warnings: 3, maxWarnings: 3 });
  assert.deepEqual(player.save, {});
  assert.equal(player.saveIntegrity.warnings, 3);
  assert.equal(store.quarantinedSaves.length, 1);
  assert.deepEqual(store.quarantinedSaves[0].save, { progress: 12 });
});

test('does not repeatedly quarantine a fresh save after the account reset', () => {
  const player = { id: 'p2', save: { progress: 1 } };
  const store = { quarantinedSaves: [] };
  const issues = [{ path: 'wallet.coins', code: 'currency_limit_exceeded', maximum: 1000 }];
  for (let i = 0; i < 3; i++) registerSaveViolation({ player, store, currentSave: { progress: 1 }, issues });
  player.save = { progress: 0 };
  const result = registerSaveViolation({ player, store, currentSave: player.save, issues });
  assert.deepEqual(result, { reset: false, locked: true, warnings: 3, maxWarnings: 3 });
  assert.deepEqual(player.save, { progress: 0 });
  assert.equal(store.quarantinedSaves.length, 1);
});


test('a clean save unlocks a reset account while preserving the quarantine snapshot', () => {
  const player = { id: 'p1', saveIntegrity: {
    warnings: 3, resetAt: '2026-12-09T00:00:00.000Z',
    resetReason: 'three_save_integrity_warnings'
  } };
  clearSaveIntegrityAfterCleanSave(player, '2026-12-09T00:05:00.000Z');
  assert.equal(player.saveIntegrity.warnings, 0);
  assert.equal(player.saveIntegrity.resetAt, null);
  assert.equal(player.saveIntegrity.lastResetAt, '2026-12-09T00:00:00.000Z');
  assert.equal(player.saveIntegrity.lastCleanSaveAt, '2026-12-09T00:05:00.000Z');
});

test('clean saves before the third warning do not erase warning history', () => {
  const player = { id: 'p1', saveIntegrity: { warnings: 2, resetAt: null } };
  clearSaveIntegrityAfterCleanSave(player, '2026-12-09T00:05:00.000Z');
  assert.equal(player.saveIntegrity.warnings, 2);
});

test('full reset clears only the selected player game data and preserves account identity', () => {
  const player = { id: 'p1', displayName: 'Player One', save: { level: 99 }, stats: { runs: 50, bestScore: 9000 }, inventory: { gems: 500 }, eventProgress: { eventA: 4 }, unknownGameField: { legacy: true }, saveIntegrity: { warnings: 2 } };
  const otherPlayer = { id: 'p2', save: { level: 12 } };
  const store = {
    players: { p1: player, p2: otherPlayer },
    leaderboard: [{ playerId: 'p1', score: 9000 }, { playerId: 'p2', score: 1200 }],
    races: [{ players: ['p1', 'p2'], results: [{ playerId: 'p1' }, { playerId: 'p2' }] }],
    quarantinedSaves: [{ playerId: 'p1', save: { level: 99 } }, { playerId: 'p2', save: { level: 12 } }]
  };
  const result = resetPlayerGameData({ player, store, now: '2026-12-09T01:00:00.000Z' });
  assert.equal(result.reset, true);
  assert.equal(player.id, 'p1');
  assert.equal(player.displayName, 'Player One');
  assert.deepEqual(player.save, {});
  assert.deepEqual(player.stats, { runs: 0, bestScore: 0 });
  assert.deepEqual(player.inventory, {});
  assert.deepEqual(player.eventProgress, {});
  assert.equal(player.unknownGameField, undefined);
  assert.deepEqual(store.leaderboard.map(row => row.playerId), ['p2']);
  assert.deepEqual(store.races[0].players, ['p2']);
  assert.deepEqual(store.races[0].results.map(row => row.playerId), ['p2']);
  assert.deepEqual(store.quarantinedSaves.map(row => row.playerId), ['p1', 'p2']);
  assert.deepEqual(otherPlayer.save, { level: 12 });
});
