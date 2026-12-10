import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { roomPayload } = require('../pb_hooks/room_helpers.js');

test('safe room projection omits all balances and the private chamber position', () => {
  const users = {
    alice: { id: 'alice', get: (field) => ({ username: 'Alice', coins: 900 }[field]) },
    bob: { id: 'bob', get: (field) => ({ username: 'Bob', coins: 1200 }[field]) },
  };
  const matchFields = {
    currentPlayer: 'alice', firstPlayer: 'bob', fired: [0, 1], winner: '', loser: '',
    lastShot: { chamber: 1, live: false }, disconnectedPlayer: 'bob',
    reconnectExpiresAt: new Date(Date.now() + 5000).toISOString(), disconnectForfeit: false,
    finishReason: '', bullet: 5,
  };
  const match = { get: (field) => matchFields[field] };
  const room = {
    id: 'room1',
    get: (field) => ({ players: ['alice', 'bob'], owner: 'alice', visibility: 'public' })[field],
    publicExport: () => ({ id: 'room1', status: 'in_progress', inviteCode: 'hidden', players: ['alice', 'bob'] }),
  };
  const app = {
    findRecordById: (_collection, id) => users[id],
    findFirstRecordByData: () => match,
  };

  const payload = roomPayload(app, room);
  assert.deepEqual(payload.players, [{ id: 'alice', username: 'Alice' }, { id: 'bob', username: 'Bob' }]);
  assert.equal(payload.game.disconnectedPlayer, 'bob');
  assert.ok(payload.game.reconnectSecondsRemaining >= 1 && payload.game.reconnectSecondsRemaining <= 5);
  assert.ok(!JSON.stringify(payload).includes('coins'));
  assert.ok(!Object.hasOwn(payload.game, 'bullet'));
  assert.ok(!JSON.stringify(payload).includes('"bullet"'));
  assert.ok(!Object.hasOwn(payload, 'inviteCode'));
});
