'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  fillLegacyRaceWithBots,
  joinLegacyMultiplayerMatch,
  validateRaceSubmission
} = require('./legacy-compat');

function makeRace(overrides = {}) {
  return {
    id: 'race-1',
    name: 'Arctic',
    mode: 'multiplayer',
    status: 'open',
    createdAt: new Date(1_000).toISOString(),
    players: ['player-1'],
    results: [],
    matchmaking: {
      status: 'waiting',
      playerCount: 1,
      maxPlayers: 4,
      expiresAt: new Date(11_000).toISOString()
    },
    ...overrides
  };
}

test('bot fill does not happen before the 10-second queue window', () => {
  const race = makeRace();
  assert.equal(fillLegacyRaceWithBots(race, 10_999), false);
  assert.equal(race.players.length, 1);
  assert.equal(race.matchmaking.status, 'waiting');
});

test('bot fill completes a multiplayer room at the 10-second boundary', () => {
  const race = makeRace();
  assert.equal(fillLegacyRaceWithBots(race, 11_000), true);
  assert.equal(race.players.length, 4);
  assert.equal(race.bots.length, 3);
  assert.equal(race.matchmaking.status, 'ready');
  assert.equal(race.matchmaking.botCount, 3);
  assert.ok(race.bots.every(bot => bot.isBot === true && bot.id.startsWith('bot:')));
});

test('human players can fill the room during the queue window', () => {
  const races = [makeRace()];
  const result = joinLegacyMultiplayerMatch({
    races,
    playerId: 'player-2',
    input: { theme_name: 'Arctic', length: 0 },
    now: 5_000,
    createId: () => 'race-2'
  });
  assert.equal(result.matched, true);
  assert.equal(result.race.players.length, 2);
  assert.equal(result.race.matchmaking.status, 'waiting');
  assert.equal(result.race.bots, undefined);
});

test('time-attack rooms are never filled with multiplayer bots', () => {
  const race = makeRace({ mode: 'time_attack' });
  assert.equal(fillLegacyRaceWithBots(race, 50_000), false);
  assert.equal(race.players.length, 1);
});

test('race submissions require an open room membership and a bounded integer score', () => {
  const race = makeRace();
  assert.equal(validateRaceSubmission(race, 'player-1', 123), null);
  assert.equal(validateRaceSubmission(race, 'stranger', 123), 'player_not_in_race');
  assert.equal(validateRaceSubmission(race, 'player-1', -1), 'invalid_score');
  assert.equal(validateRaceSubmission(race, 'player-1', 1.5), 'invalid_score');
});
