'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { validateRaceSubmission, recordRaceFinish, startTimeAttackRound, recordTimeAttackRoundFinish } = require('../src/legacy-compat');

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

test('time attack starts with a 90-second clock and five rounds', () => {
  const r = startTimeAttackRound({ mode: 'time_attack', currentRound: 1 }, 100000);
  assert.equal(r.roundDurationSeconds, 90);
  assert.equal(r.maxRounds, 5);
  assert.equal(r.currentRound, 1);
  assert.equal(Date.parse(r.roundStartedAt), 100000);
});

test('time attack advances to the next round when the player reaches the finish in time', () => {
  const r = startTimeAttackRound({ mode: 'time_attack', currentRound: 1 }, 100000);
  const result = recordTimeAttackRoundFinish(r, { playerId: 'player-a', score: 200 }, 150000);
  assert.deepEqual(result, { round: 1, completed: false, won: false, nextRound: 2 });
  assert.equal(r.currentRound, 2);
  assert.equal(r.status, 'open');
  assert.equal(Date.parse(r.roundStartedAt), 150000);
});

test('time attack awards the win only after completing round five', () => {
  const r = startTimeAttackRound({ mode: 'time_attack', currentRound: 1 }, 100000);
  for (let round = 1; round <= 5; round++) {
    const now = Date.parse(r.roundStartedAt) + 89000;
    const result = recordTimeAttackRoundFinish(r, { playerId: 'player-a', score: round * 100 }, now);
    assert.equal(result.round, round);
    assert.equal(result.won, round === 5);
  }
  assert.equal(r.currentRound, 5);
  assert.equal(r.status, 'finished');
  assert.equal(r.outcome, 'won');
  assert.equal(r.roundResults.length, 5);
});

test('time attack rejects a round finish after 90 seconds', () => {
  const r = startTimeAttackRound({ mode: 'time_attack', currentRound: 1 }, 100000);
  assert.deepEqual(
    recordTimeAttackRoundFinish(r, { playerId: 'player-a', score: 100 }, 190001),
    { error: 'round_time_expired', lost: true }
  );
  assert.equal(r.currentRound, 1);
  assert.equal(r.status, 'finished');
  assert.equal(r.outcome, 'lost');
});

test('time attack is independent of the regular-race first-finisher winner', () => {
  const r = startTimeAttackRound({ mode: 'time_attack', currentRound: 1 }, 100000);
  recordTimeAttackRoundFinish(r, { playerId: 'player-a', score: 100 }, 110000);
  assert.equal(r.winner, undefined);
  assert.equal(r.currentRound, 2);
});
