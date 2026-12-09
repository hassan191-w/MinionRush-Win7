'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { joinLegacyMultiplayerMatch, fillLegacyRaceWithBots } = require('../src/legacy-compat');

function setup() {
  const races = [];
  let id = 0;
  const input = { theme_name: 'Jungle', length: 1200, lane: 1, items: [], ghosts: [] };
  const join = (playerId, overrides = {}, now = 1_800_000_000_000) =>
    joinLegacyMultiplayerMatch({
      races,
      playerId,
      input: { ...input, ...overrides },
      now,
      createId: () => `race-${++id}`
    });
  return { races, join };
}

test('legacy matchmaking groups up to four players in the same race', () => {
  const { races, join } = setup();
  const first = join('p1');
  assert.equal(first.race.matchmaking.status, 'waiting');
  assert.equal(first.race.players.length, 1);

  const second = join('p2');
  const third = join('p3');
  const fourth = join('p4');
  assert.equal(second.race.id, first.race.id);
  assert.equal(third.race.id, first.race.id);
  assert.equal(fourth.race.id, first.race.id);
  assert.equal(fourth.race.matchmaking.status, 'ready');
  assert.equal(fourth.race.players.length, 4);
  assert.equal(races.length, 1);
});

test('legacy matchmaking retry does not add the same player twice', () => {
  const { races, join } = setup();
  const first = join('p1');
  const retry = join('p1');
  assert.equal(retry.reused, true);
  assert.equal(retry.race.id, first.race.id);
  assert.deepEqual(retry.race.players, ['p1']);
  assert.equal(races.length, 1);
});

test('legacy matchmaking separates different themes and race lengths', () => {
  const { races, join } = setup();
  const first = join('p1');
  const otherTheme = join('p2', { theme_name: 'Residential' });
  const otherLength = join('p3', { length: 2400 });
  assert.notEqual(first.race.id, otherTheme.race.id);
  assert.notEqual(first.race.id, otherLength.race.id);
  assert.equal(races.length, 3);
});

test('legacy matchmaking does not join an expired waiting room', () => {
  const { races, join } = setup();
  const first = join('p1', {}, 1_800_000_000_000);
  const later = join('p2', {}, 1_800_000_061_000);
  assert.notEqual(first.race.id, later.race.id);
  assert.equal(races.length, 2);
});

test('legacy matchmaking never exceeds four players', () => {
  const { races, join } = setup();
  const first = join('p1');
  join('p2');
  join('p3');
  join('p4');
  const fifth = join('p5');
  const fullRoom = races.find(race => race.id === first.race.id);
  assert.equal(fullRoom.players.length, 4);
  assert.equal(fullRoom.matchmaking.status, 'ready');
  assert.equal(fifth.race.players.length, 1);
  assert.equal(races.length, 2);
});

test('a player retry after the queue window reuses the bot-filled race', () => {
  const { races, join } = setup();
  const first = join('p1', {}, 1_800_000_000_000);
  const retry = join('p1', {}, 1_800_000_061_000);
  assert.equal(retry.race.id, first.race.id);
  assert.equal(retry.reused, true);
  assert.equal(first.race.matchmaking.status, 'ready');
  assert.equal(first.race.bots.length, 3);
  assert.equal(first.race.players.length, 4);
  assert.equal(races.length, 1);
});

test('a waiting race fills remaining seats with labeled bots after 10 seconds', () => {
  const { races, join } = setup();
  const first = join('human-1', {}, 1_800_000_000_000);
  const race = first.race;
  assert.equal(fillLegacyRaceWithBots(race, 1_800_000_009_999), false);
  assert.equal(race.players.length, 1);
  assert.equal(fillLegacyRaceWithBots(race, 1_800_000_010_000), true);
  assert.equal(race.players.length, 4);
  assert.equal(race.bots.length, 3);
  assert.equal(race.matchmaking.status, 'ready');
  assert.equal(race.matchmaking.botCount, 3);
  assert.ok(race.bots.every(bot => bot.displayName.startsWith('Bot ') && bot.isBot));
  assert.equal(fillLegacyRaceWithBots(race, 1_800_000_020_000), false);
});

test('bots are not added to time-attack races', () => {
  const race = {
    mode: 'time_attack', status: 'open',
    createdAt: new Date(1_800_000_000_000).toISOString(),
    players: ['human-1'],
    matchmaking: { status: 'waiting' }
  };
  assert.equal(fillLegacyRaceWithBots(race, 1_800_000_070_000), false);
  assert.deepEqual(race.players, ['human-1']);
});
