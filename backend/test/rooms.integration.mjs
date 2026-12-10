import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const base = (process.env.POCKETBASE_URL || 'http://127.0.0.1:8090').replace(/\/$/, '');
const adminEmail = process.env.POCKETBASE_SUPERUSER_EMAIL;
const adminPassword = process.env.POCKETBASE_SUPERUSER_PASSWORD;
if (!adminEmail || !adminPassword) {
  console.error('Set POCKETBASE_SUPERUSER_EMAIL and POCKETBASE_SUPERUSER_PASSWORD for safe test cleanup.');
  process.exit(2);
}

const createdUserIds = [];
const createdRoomIds = new Set();
const prefix = `it${randomUUID().replaceAll('-', '').slice(0, 12)}`;
const password = `A-${randomUUID()}-z9`;
let adminToken;
let passed = 0;

async function request(path, { token, method = 'GET', body } = {}) {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: { ...(token ? { Authorization: token } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  let data;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { status: response.status, data };
}
function ok(response, label) {
  assert.ok(response.status >= 200 && response.status < 300, `${label}: HTTP ${response.status} ${JSON.stringify(response.data)}`);
  return response.data;
}
function rejected(response, label, statuses = [400, 401, 403, 404, 405, 422]) {
  assert.ok(statuses.includes(response.status), `${label}: expected rejection, got HTTP ${response.status} ${JSON.stringify(response.data)}`);
}
async function test(name, fn) { const result = await fn(); passed++; console.log(`PASS ${name}`); return result; }
async function authUser(index) {
  const email = `${prefix}.${index}@example.test`;
  const username = `${prefix}_${index}`;
  const created = ok(await request('/api/collections/users/records', {
    method: 'POST', body: { email, username, password, passwordConfirm: password, coins: 15 },
  }), `create ${username}`);
  assert.equal(created.coins, 1000, 'signup must ignore a client supplied balance');
  createdUserIds.push(created.id);
  return ok(await request('/api/collections/users/auth-with-password', {
    method: 'POST', body: { identity: email, password },
  }), `authenticate ${username}`);
}
async function createRoom(token, name, visibility = 'public') {
  return ok(await request('/api/rooms', { method: 'POST', token, body: { name, visibility } }), 'create room');
}
async function cleanup() {
  if (!adminToken) return;
  for (const id of createdRoomIds) {
    const result = await request(`/api/collections/rooms/records/${id}`, { token: adminToken, method: 'DELETE' });
    if (![204, 404].includes(result.status)) console.error(`Cleanup warning: room ${id} returned HTTP ${result.status}`);
  }
  for (const id of createdUserIds) {
    const result = await request(`/api/collections/users/records/${id}`, { token: adminToken, method: 'DELETE' });
    if (![204, 404].includes(result.status)) console.error(`Cleanup warning: user ${id} returned HTTP ${result.status}`);
  }
}

try {
  const admin = ok(await request('/api/collections/_superusers/auth-with-password', {
    method: 'POST', body: { identity: adminEmail, password: adminPassword },
  }), 'authenticate test cleanup superuser');
  adminToken = admin.token;
  let userIndex = 0;
  const users = async (count) => Promise.all(Array.from({ length: count }, () => authUser(++userIndex)));

  await test('unauthenticated room operations are rejected', async () => {
    rejected(await request('/api/room-lobby'), 'unauthenticated list', [401]);
    rejected(await request('/api/rooms', { method: 'POST', body: { name: 'No auth', visibility: 'public' } }), 'unauthenticated create', [401]);
  });

  const [a, b, c] = await users(3);
  const [ta, tb, tc] = [a.token, b.token, c.token];
  const publicRoom = await test('owner creates public room; public list includes it', async () => {
    const room = await createRoom(ta, `${prefix} pub`);
    createdRoomIds.add(room.id);
    assert.equal(room.status, 'waiting'); assert.equal(room.players.length, 1); assert.equal(room.owner, a.record.id);
    assert.ok(!Object.hasOwn(room.players[0], 'coins'), 'room responses must not expose any player balance');
    assert.ok(!Object.hasOwn(room, 'inviteCode'), 'public room must not expose invite code');
    const list = ok(await request('/api/room-lobby', { token: tb }), 'public listing');
    assert.ok(list.some((entry) => entry.id === room.id));
    return room;
  });

  await test('second member join starts the game and later joins are rejected', async () => {
    const joined = ok(await request('/api/rooms/join', { method: 'POST', token: tb, body: { roomId: publicRoom.id } }), 'join public room');
    assert.equal(joined.players.length, 2); assert.equal(joined.status, 'in_progress');
    assert.deepEqual(joined.players.map((player) => player.id), [a.record.id, b.record.id]);
    assert.ok(joined.players.every((player) => !Object.hasOwn(player, 'coins')), 'join response must not expose either balance');
    assert.deepEqual(joined.players.map((player) => player.username), [a.record.username, b.record.username]);
    const activeList = ok(await request('/api/room-lobby', { token: tc }), 'lobby keeps active public rooms visible');
    assert.equal(activeList.find((entry) => entry.id === publicRoom.id)?.status, 'in_progress');
    for (const token of [ta, tb]) {
      const detail = ok(await request(`/api/rooms/${publicRoom.id}`, { token }), 'member detail');
      assert.equal(detail.status, 'in_progress');
      assert.deepEqual(detail.players.map((player) => player.id), [a.record.id, b.record.id]);
      assert.deepEqual(detail.players.map((player) => player.username), [a.record.username, b.record.username]);
      assert.ok(detail.game?.currentPlayer, 'match should be initialized with a current player');
      assert.ok(detail.players.every((player) => !Object.hasOwn(player, 'coins')), 'room detail must not expose player balances');
    }
    rejected(await request(`/api/collections/users/records/${a.record.id}`, { token: tb }), 'opponent profile and balance are private');
    const rawRoom = ok(await request(`/api/collections/rooms/records/${publicRoom.id}`, { token: tb }), 'raw room record');
    assert.ok(!JSON.stringify(rawRoom).includes('coins'), 'room record must not contain balances');
    const matches = ok(await request(`/api/collections/private_matches/records?filter=${encodeURIComponent(`room="${publicRoom.id}"`)}`, { token: adminToken }), 'inspect private match count');
    assert.equal(matches.totalItems, 1, 'joining must create exactly one match');
    assert.equal(matches.items[0].initialized, true);
    assert.ok(matches.items[0].bullet >= 0 && matches.items[0].bullet < 7, 'server selected one of the seven chambers');
    const [balanceA, balanceB] = await Promise.all([ta, tb].map(async (token) => ok(await request('/api/account', { token }), 'player account balance')));
    assert.equal(balanceA.coins, 900);
    assert.equal(balanceB.coins, 900);
    rejected(await request(`/api/rooms/join`, { method: 'POST', token: tc, body: { roomId: publicRoom.id } }), 'join full room');
  });

  await test('public lobby lists waiting, full, and in-progress rooms but omits finished and private rooms', async () => {
    const [owner, visitor] = await users(2);
    const room = await createRoom(owner.token, `${prefix} lobby statuses`); createdRoomIds.add(room.id);
    const privateRoom = await createRoom(visitor.token, `${prefix} hidden lobby`, 'private'); createdRoomIds.add(privateRoom.id);
    let listing = ok(await request('/api/room-lobby', { token: visitor.token }), 'waiting lobby list');
    assert.equal(listing.find(item => item.id === room.id)?.status, 'waiting');
    ok(await request(`/api/collections/rooms/records/${room.id}`, { token: adminToken, method: 'PATCH', body: { status: 'full' } }), 'set full room for listing test');
    listing = ok(await request('/api/room-lobby', { token: visitor.token }), 'full lobby list');
    assert.equal(listing.find(item => item.id === room.id)?.status, 'full');
    rejected(await request('/api/rooms/join', { method: 'POST', token: visitor.token, body: { roomId: room.id } }), 'full room cannot be joined');
    ok(await request(`/api/collections/rooms/records/${room.id}`, { token: adminToken, method: 'PATCH', body: { status: 'in_progress' } }), 'set in-progress room for listing test');
    listing = ok(await request('/api/room-lobby', { token: visitor.token }), 'in-progress lobby list');
    assert.equal(listing.find(item => item.id === room.id)?.status, 'in_progress');
    ok(await request(`/api/collections/rooms/records/${room.id}`, { token: adminToken, method: 'PATCH', body: { status: 'finished' } }), 'finish room for listing test');
    listing = ok(await request('/api/room-lobby', { token: visitor.token }), 'finished lobby list');
    assert.ok(!listing.some(item => item.id === room.id));
    listing = ok(await request('/api/room-lobby', { token: visitor.token }), 'private room hidden from public lobby');
    assert.ok(!listing.some(item => item.id === privateRoom.id));
  });

  await test('private room hides details from nonmembers and joins by invite code', async () => {
    const [owner, guest, outsider] = await users(3);
    const room = await createRoom(owner.token, `${prefix} private`, 'private'); createdRoomIds.add(room.id);
    assert.ok(room.inviteCode, 'private response must include invite code');
    rejected(await request(`/api/rooms/${room.id}`, { token: outsider.token }), 'private details nonmember');
    const joined = ok(await request('/api/rooms/join', { method: 'POST', token: guest.token, body: { inviteCode: room.inviteCode } }), 'join by invite');
    assert.equal(joined.players.length, 2);
    ok(await request(`/api/rooms/${room.id}`, { token: guest.token }), 'private member detail');
  });

  await test('leaving a waiting room transfers ownership; last leave deletes room', async () => {
    const [owner, remaining] = await users(2);
    const room = await createRoom(owner.token, `${prefix} leave`); createdRoomIds.add(room.id);
    ok(await request('/api/rooms/join', { method: 'POST', token: remaining.token, body: { roomId: room.id } }), 'second player join');
    const afterLeave = ok(await request(`/api/rooms/${room.id}/leave`, { method: 'POST', token: owner.token, body: {} }), 'owner leaves');
    assert.equal(afterLeave.owner, remaining.record.id); assert.equal(afterLeave.status, 'waiting');
    const emptied = ok(await request(`/api/rooms/${room.id}/leave`, { method: 'POST', token: remaining.token, body: {} }), 'last player leaves');
    assert.equal(emptied.deleted, true);
    createdRoomIds.delete(room.id);
  });

  await test('direct client writes to protected room fields are denied', async () => {
    const [owner, other] = await users(2);
    const room = await createRoom(owner.token, `${prefix} protected`); createdRoomIds.add(room.id);
    rejected(await request(`/api/collections/rooms/records/${room.id}`, { token: owner.token, method: 'PATCH', body: { owner: other.record.id, players: [owner.record.id, other.record.id], status: 'full', maxPlayers: 99 } }), 'direct protected room update');
    rejected(await request('/api/collections/rooms/records', { token: owner.token, method: 'POST', body: { owner: owner.record.id, name: `${prefix} forged`, visibility: 'public', inviteCode: 'forged-code-1234', players: [owner.record.id], status: 'full', maxPlayers: 2 } }), 'direct room create');
  });

  await test('users cannot change their virtual coin balance directly', async () => {
    const [owner] = await users(1);
    const updated = ok(await request(`/api/collections/users/records/${owner.record.id}`, {
      token: owner.token, method: 'PATCH', body: { coins: 999999 },
    }), 'attempt to update coins');
    assert.equal(updated.coins, 1000);
  });

  await test('competing users cannot both claim the last slot', async () => {
    const [owner, contender1, contender2] = await users(3);
    const room = await createRoom(owner.token, `${prefix} race`); createdRoomIds.add(room.id);
    const results = await Promise.all([contender1, contender2].map((candidate) => request('/api/rooms/join', {
      method: 'POST', token: candidate.token, body: { roomId: room.id },
    })));
    assert.equal(results.filter((result) => result.status >= 200 && result.status < 300).length, 1, 'exactly one competing join must succeed');
    assert.equal(results.filter((result) => result.status >= 400).length, 1, 'the other competing join must be rejected');
    const final = ok(await request(`/api/rooms/${room.id}`, { token: owner.token }), 'race final room state');
    assert.equal(final.players.length, 2);
    assert.equal(final.status, 'in_progress');
  });

  await test('authenticated shots alternate turns and settle a live chamber exactly once', async () => {
    const [owner, opponent] = await users(2);
    const room = await createRoom(owner.token, `${prefix} gameplay`); createdRoomIds.add(room.id);
    const started = ok(await request('/api/rooms/join', { method: 'POST', token: opponent.token, body: { roomId: room.id } }), 'start gameplay match');
    assert.deepEqual(started.players.map(player => player.username), [owner.record.username, opponent.record.username]);
    assert.deepEqual(started.game.fired, []);
    const privateMatches = ok(await request(`/api/collections/private_matches/records?filter=${encodeURIComponent(`room="${room.id}"`)}`, { token: adminToken }), 'read test match bullet');
    const bullet = privateMatches.items[0].bullet;
    assert.ok(bullet >= 0 && bullet < 7);
    const tokens = { [owner.record.id]: owner.token, [opponent.record.id]: opponent.token };
    const wrongShooter = started.players.find(player => player.id !== started.game.currentPlayer).id;
    rejected(await request(`/api/rooms/${room.id}/shoot`, {
      method: 'POST', token: tokens[wrongShooter], body: { requestId: `${prefix}-wrong-turn` },
    }), 'non-current player cannot shoot');
    const treasuryBeforeResponse = ok(await request('/api/collections/game_treasury/records', { token: adminToken }), 'treasury before live shot');
    const treasuryBefore = treasuryBeforeResponse.items.reduce((sum, item) => sum + item.coins, 0);

    let state = started;
    let shotNumber = 0;
    let lastShooter = '';
    while (state.status === 'in_progress') {
      const shooter = state.game.currentPlayer;
      lastShooter = shooter;
      const requestId = `${prefix}-shot-${shotNumber++}`;
      const body = { requestId };
      const shots = await Promise.all([
        request(`/api/rooms/${room.id}/shoot`, { method: 'POST', token: tokens[shooter], body }),
        request(`/api/rooms/${room.id}/shoot`, { method: 'POST', token: tokens[shooter], body }),
      ]);
      const accepted = shots.find(result => result.status >= 200 && result.status < 300);
      assert.ok(accepted, 'at least one concurrent identical shot request succeeds');
      const first = ok(accepted, 'shoot chamber');
      const duplicate = ok(await request(`/api/rooms/${room.id}/shoot`, { method: 'POST', token: tokens[shooter], body }), 'retry identical shot');
      assert.deepEqual(first.game.fired, duplicate.game.fired);
      assert.equal(first.game.currentPlayer, duplicate.game.currentPlayer);
      assert.equal(first.game.stateVersion, duplicate.game.stateVersion, 'an idempotent retry does not advance match state twice');
      state = first;
      assert.equal(state.game.fired.length, shotNumber);
      assert.equal(state.game.stateVersion, shotNumber);
      if (shotNumber <= bullet) {
        assert.equal(state.status, 'in_progress', 'empty chamber keeps the match active');
        assert.notEqual(state.game.currentPlayer, shooter, 'empty chamber passes the turn');
      }
    }

    assert.equal(state.game.fired.length, bullet + 1);
    assert.equal(state.game.lastShot.live, true);
    assert.equal(state.game.loser, lastShooter);
    assert.equal(state.game.winner, state.game.loser === owner.record.id ? opponent.record.id : owner.record.id);
    for (const token of [owner.token, opponent.token]) {
      const view = ok(await request(`/api/rooms/${room.id}`, { token }), 'both players see final shot state');
      assert.equal(view.status, 'finished'); assert.equal(view.game.winner, state.game.winner);
      assert.equal(view.game.fired.length, bullet + 1);
    }
    const [ownerBalance, opponentBalance] = await Promise.all([owner.token, opponent.token].map(token => request('/api/account', { token }).then(result => ok(result, 'game balance'))));
    assert.equal(ownerBalance.coins, state.game.winner === owner.record.id ? 1080 : 900);
    assert.equal(opponentBalance.coins, state.game.winner === opponent.record.id ? 1080 : 900);
    const treasuryAfterResponse = ok(await request('/api/collections/game_treasury/records', { token: adminToken }), 'treasury after live shot');
    assert.equal(treasuryAfterResponse.items.reduce((sum, item) => sum + item.coins, 0) - treasuryBefore, 20);
  });

  await test('disconnect reconnect preserves the match and entry fees', async () => {
    const [owner, opponent] = await users(2);
    const room = await createRoom(owner.token, `${prefix} reconnect`); createdRoomIds.add(room.id);
    const started = ok(await request('/api/rooms/join', { method: 'POST', token: opponent.token, body: { roomId: room.id } }), 'start reconnect match');
    const before = started.game;
    const left = ok(await request(`/api/rooms/${room.id}/leave`, { method: 'POST', token: owner.token, body: {} }), 'leave active match');
    assert.equal(left.status, 'in_progress');
    assert.equal(left.game.disconnectedPlayer, owner.record.id);
    assert.ok(Date.parse(left.game.reconnectExpiresAt) > Date.now());
    assert.deepEqual(left.game.fired, before.fired);
    assert.equal(left.game.currentPlayer, before.currentPlayer);
    assert.equal(left.game.stateVersion, before.stateVersion + 1);
    const recovery = ok(await request('/api/account/reconnection', { token: owner.token }), 'reconnection state includes server timer');
    assert.equal(recovery.status, 'reconnect');
    assert.ok(recovery.reconnectSecondsRemaining > 0 && recovery.reconnectSecondsRemaining <= 15);
    const opponentView = ok(await request(`/api/rooms/${room.id}`, { token: opponent.token }), 'opponent sees disconnect state');
    assert.equal(opponentView.game.disconnectedPlayer, owner.record.id);
    const restored = ok(await request(`/api/rooms/${room.id}/reconnect`, { method: 'POST', token: owner.token, body: {} }), 'reconnect before deadline');
    assert.equal(restored.status, 'in_progress');
    assert.equal(restored.game.disconnectedPlayer, null);
    assert.deepEqual(restored.game.fired, before.fired);
    assert.equal(restored.game.currentPlayer, before.currentPlayer);
    assert.equal(restored.game.stateVersion, before.stateVersion + 2);
    const [ownerBalance, opponentBalance] = await Promise.all([owner.token, opponent.token].map(token => request('/api/account', { token }).then(r => ok(r, 'own balance'))));
    assert.equal(ownerBalance.coins, 900); assert.equal(opponentBalance.coins, 900);
  });

  await test('disconnect timeout settles once and the disconnected player cannot return', async () => {
    const [owner, opponent] = await users(2);
    const room = await createRoom(owner.token, `${prefix} timeout`); createdRoomIds.add(room.id);
    const started = ok(await request('/api/rooms/join', { method: 'POST', token: opponent.token, body: { roomId: room.id } }), 'start timeout match');
    const fired = started.game.fired;
    const treasuryBeforeResponse = ok(await request('/api/collections/game_treasury/records', { token: adminToken }), 'inspect treasury before timeout');
    const treasuryBefore = treasuryBeforeResponse.items.reduce((sum, item) => sum + item.coins, 0);
    const left = ok(await request(`/api/rooms/${room.id}/leave`, { method: 'POST', token: owner.token, body: {} }), 'leave for timeout');
    await new Promise(resolve => setTimeout(resolve, Math.max(0, Date.parse(left.game.reconnectExpiresAt) - Date.now() + 200)));
    const result = ok(await request(`/api/rooms/${room.id}`, { token: opponent.token }), 'server settles expired reconnect window');
    assert.equal(result.status, 'finished');
    assert.equal(result.game.winner, opponent.record.id); assert.equal(result.game.loser, owner.record.id);
    assert.equal(result.game.finishReason, 'disconnect'); assert.equal(result.game.disconnectForfeit, true);
    assert.deepEqual(result.game.fired, fired, 'timeout preserves chamber progress');
    const settledBalances = await Promise.all([owner.token, opponent.token].map(token => request('/api/account', { token }).then(r => ok(r, 'settled balance'))));
    assert.equal(settledBalances[0].coins, 900); assert.equal(settledBalances[1].coins, 1080);
    const treasuryAfter = ok(await request('/api/collections/game_treasury/records', { token: adminToken }), 'inspect treasury after timeout');
    const treasuryValue = treasuryAfter.items.reduce((sum, item) => sum + item.coins, 0);
    assert.equal(treasuryValue - treasuryBefore, 20, 'timeout awards the treasury commission exactly once');
    const wonAgain = ok(await request(`/api/rooms/${room.id}`, { token: opponent.token }), 'repeat result read');
    assert.equal(wonAgain.game.winner, opponent.record.id);
    const finalBalances = await Promise.all([owner.token, opponent.token].map(token => request('/api/account', { token }).then(r => ok(r, 'idempotent balance'))));
    assert.equal(finalBalances[1].coins, 1080, 'timeout retries must not pay twice');
    const treasuryAgain = ok(await request('/api/collections/game_treasury/records', { token: adminToken }), 'inspect treasury after repeated result');
    assert.equal(treasuryAgain.items.reduce((sum, item) => sum + item.coins, 0), treasuryValue, 'repeated result reads must not duplicate treasury credits');
    const [loserRecovery, winnerRecovery] = await Promise.all([owner.token, opponent.token].map(token => request('/api/account/reconnection', { token }).then(r => ok(r, 'finished match recovery'))));
    assert.equal(loserRecovery.status, 'finished'); assert.equal(winnerRecovery.status, 'finished');
    assert.deepEqual(loserRecovery.result, {
      winner: opponent.record.id, loser: owner.record.id,
      winnerUsername: opponent.record.username, loserUsername: owner.record.username,
    });
    const activeLobby = ok(await request('/api/room-lobby', { token: opponent.token }), 'active lobby after timeout');
    assert.ok(!activeLobby.some(item => item.id === room.id), 'finished room must not appear in active lobby listing');
    const blockedReturn = ok(await request(`/api/rooms/${room.id}/reconnect`, { method: 'POST', token: owner.token, body: {} }), 'late reconnect returns final state');
    assert.equal(blockedReturn.status, 'finished');
    assert.ok(treasuryAfter.items.length > 0);
  });
} catch (error) {
  console.error(`FAIL ${error.stack || error}`);
  process.exitCode = 1;
} finally {
  await cleanup();
}
console.log(`Completed ${passed} integration checks.`);
