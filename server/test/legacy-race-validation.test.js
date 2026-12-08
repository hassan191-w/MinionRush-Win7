'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { validateRaceSubmission } = require('../src/legacy-compat');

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
