'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { validateRaceSubmission, recordRaceFinish } = require('../src/legacy-compat');

function race(overrides = {}) {
  return {
    status: 'open',
    players: ['player-a', 'player-b'],
    results: [],
    ...overrides
  };
}

test('accepts a valid participant score', () => {
  assert.equal(validateRaceSubmission(race(), 'player-a', 1200), null);
});

test('rejects a player who is not in the race', () => {
  assert.equal(validateRaceSubmission(race(), 'outsider', 1200), 'player_not_in_race');
});

test('rejects a result after the race is closed', () => {
  assert.equal(validateRaceSubmission(race({ status: 'finished' }), 'player-a', 1200), 'race_not_open');
});

test('rejects duplicate result submissions', () => {
  assert.equal(
    validateRaceSubmission(race({ results: [{ playerId: 'player-a', score: 1200 }] }), 'player-a', 1200),
    'result_already_submitted'
  );
});

test('rejects negative, fractional, and excessive scores', () => {
  for (const score of [-1, 1.5, 100000001, NaN]) {
    assert.equal(validateRaceSubmission(race(), 'player-a', score), 'invalid_score');
  }
});

test('rejects missing race records', () => {
  assert.equal(validateRaceSubmission(null, 'player-a', 1200), 'race_not_found');
});

test('allows later participants to report after the first finisher', () => {
  const r = race({ status: 'finishing', results: [{ playerId: 'player-a', score: 900, finishOrder: 1 }] });
  assert.equal(validateRaceSubmission(r, 'player-b', 1500), null);
});

test('keeps the first finisher as winner even if the chaser submits a higher score later', () => {
  const r = race();
  const first = recordRaceFinish(r, {
    playerId: 'player-a', displayName: 'First', score: 900,
    submittedAt: '2026-12-09T10:00:00.000Z'
  });
  const second = recordRaceFinish(r, {
    playerId: 'player-b', displayName: 'Chaser', score: 1500,
    submittedAt: '2026-12-09T10:00:05.000Z'
  });

  assert.equal(first.finishOrder, 1);
  assert.equal(second.finishOrder, 2);
  assert.equal(r.winner.playerId, 'player-a');
  assert.equal(r.winner.finishOrder, 1);
  assert.equal(r.status, 'finished');
});

test('keeps a one-player race open for its first result and then closes it', () => {
  const r = race({ players: ['player-a'] });
  recordRaceFinish(r, { playerId: 'player-a', score: 10, submittedAt: '2026-12-09T10:00:00.000Z' });
  assert.equal(r.status, 'finished');
  assert.equal(r.winner.playerId, 'player-a');
});
