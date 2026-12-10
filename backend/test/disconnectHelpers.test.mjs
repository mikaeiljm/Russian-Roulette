import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

globalThis.SubscriptionMessage = class SubscriptionMessage {
  constructor(value) { Object.assign(this, value); }
};

const require = createRequire(import.meta.url);
const helpers = require('../pb_hooks/room_helpers.js');

function record(id, values) {
  return {
    id,
    get(key) { return values[key]; },
    set(key, value) { values[key] = value; },
    publicExport() { return { id, ...values }; },
  };
}

function appFixture({ expiresAt = '' } = {}) {
  const room = record('room1', { status: 'in_progress', players: ['alice', 'bob'] });
  const match = record('match1', {
    room: 'room1', disconnectedPlayer: '', reconnectExpiresAt: expiresAt,
    disconnectForfeit: false, stateVersion: 0, fired: [0, 1], currentPlayer: 'bob',
  });
  const alice = record('alice', { username: 'Alice', coins: 900 });
  const bob = record('bob', { username: 'Bob', coins: 900 });
  const treasury = record('treasury1', { coins: 5 });
  const sent = { alice: [], bob: [], outsider: [] };
  const clients = {};
  for (const id of Object.keys(sent)) {
    clients[id] = {
      get(key) { return key === 'auth' && id !== 'outsider' ? { id } : null; },
      hasSubscription(topic) { return topic === 'rooms/room1'; },
      send(message) { sent[id].push(message); },
    };
  }
  const app = {
    rooms: { room1: room },
    matches: { match1: match },
    users: { alice, bob },
    treasury,
    findRecordById(collection, id) { return this[collection][id]; },
    findFirstRecordByData() { return match; },
    findAllRecords(collection) { return collection === 'game_treasury' ? [treasury] : []; },
    runInTransaction(callback) { callback(this); },
    save() {},
    subscriptionsBroker() { return { clients: () => clients }; },
  };
  return { app, room, match, alice, bob, treasury, sent };
}

test('disconnect persists one server deadline and notifies only subscribed match members', () => {
  const fixture = appFixture();
  const before = Date.now();
  helpers.setDisconnected(fixture.app, 'room1', 'alice');
  const expires = Date.parse(fixture.match.get('reconnectExpiresAt'));

  assert.equal(fixture.match.get('disconnectedPlayer'), 'alice');
  assert.ok(expires >= before + 14900 && expires <= Date.now() + 15100);
  assert.equal(fixture.match.get('stateVersion'), 1);
  assert.deepEqual(fixture.match.get('fired'), [0, 1]);
  assert.equal(fixture.sent.alice.length, 1);
  assert.equal(fixture.sent.bob.length, 1);
  assert.equal(fixture.sent.outsider.length, 0);
  assert.deepEqual(JSON.parse(fixture.sent.bob[0].data), { type: 'room_changed' });

  helpers.setDisconnected(fixture.app, 'room1', 'alice');
  assert.equal(fixture.match.get('reconnectExpiresAt'), new Date(expires).toISOString(), 'duplicate leave must not extend the deadline');
  assert.equal(fixture.match.get('stateVersion'), 1);
});

test('expired disconnect awards once, preserves chambers, and publishes the finished state', () => {
  const fixture = appFixture({ expiresAt: new Date(Date.now() - 1000).toISOString() });
  fixture.match.set('disconnectedPlayer', 'alice');
  fixture.match.set('stateVersion', 1);

  helpers.settleExpired(fixture.app, 'room1');
  assert.equal(fixture.room.get('status'), 'finished');
  assert.equal(fixture.match.get('winner'), 'bob');
  assert.equal(fixture.match.get('loser'), 'alice');
  assert.equal(fixture.match.get('finishReason'), 'disconnect');
  assert.equal(fixture.match.get('disconnectForfeit'), true);
  assert.deepEqual(fixture.match.get('fired'), [0, 1]);
  assert.equal(fixture.bob.get('coins'), 1080);
  assert.equal(fixture.treasury.get('coins'), 25);

  helpers.settleExpired(fixture.app, 'room1');
  assert.equal(fixture.bob.get('coins'), 1080, 'second timeout sweep must not pay again');
  assert.equal(fixture.treasury.get('coins'), 25, 'second timeout sweep must not credit treasury again');
});
