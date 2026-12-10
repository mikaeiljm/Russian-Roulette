routerAdd('GET', '/api/room-lobby', (e) => {
  const { roomAuth, roomPayload } = require(`${__hooks}/room_helpers.js`);
  roomAuth(e);
  const rooms = $app.findRecordsByFilter('rooms', 'visibility = "public" && (status = "waiting" || status = "full" || status = "in_progress")', '-id', 100, 0);
  return e.json(200, rooms.map((room) => roomPayload($app, room)));
});

routerAdd('GET', '/api/account', (e) => {
  const { roomAuth } = require(`${__hooks}/room_helpers.js`);
  const auth = roomAuth(e);
  const user = $app.findRecordById('users', auth.id);
  return e.json(200, { id: user.id, username: user.get('username'), coins: user.get('coins') });
});

routerAdd('GET', '/api/account/reconnection', (e) => {
  const { roomAuth, member, roomPayload, expireOverdue } = require(`${__hooks}/room_helpers.js`);
  const auth = roomAuth(e);
  const activeRooms = $app.findRecordsByFilter('rooms', 'players.id ?= {:user} && status = "in_progress"', '-id', 10, 0, { user: auth.id });
  for (const activeRoom of activeRooms) expireOverdue($app, activeRoom.id);
  const rooms = $app.findRecordsByFilter('rooms', 'players.id ?= {:user} && (status = "in_progress" || status = "finished")', '-id', 10, 0, { user: auth.id });
  for (const room of rooms) {
    if (!member(room, auth.id)) continue;
    let match;
    try {
      match = $app.findFirstRecordByData('private_matches', 'room', room.id);
    } catch (_) { continue; }
    if (room.get('status') === 'finished' && match.get('finishReason') === 'disconnect') {
      const winner = match.get('winner');
      const loser = match.get('loser');
      const safeRoom = roomPayload($app, room);
      const winnerUsername = safeRoom.players.find((player) => player.id === winner)?.username;
      const loserUsername = safeRoom.players.find((player) => player.id === loser)?.username;
      if (!winnerUsername || !loserUsername) throw new InternalServerError('Unable to resolve match result players.');
      return e.json(200, {
        status: 'finished', roomId: room.id,
        result: { winner, loser, winnerUsername, loserUsername },
      });
    }
    if (room.get('status') !== 'in_progress') continue;
    const disconnected = match.get('disconnectedPlayer');
    if (disconnected) {
      return e.json(200, {
        status: disconnected === auth.id ? 'reconnect' : 'opponent-disconnected',
        roomId: room.id, reconnectExpiresAt: match.get('reconnectExpiresAt'),
        reconnectSecondsRemaining: Math.max(0, Math.ceil((Date.parse(match.get('reconnectExpiresAt') || '') - Date.now()) / 1000)),
      });
    }
    return e.json(200, { status: 'active', roomId: room.id });
  }
  return e.json(200, { status: 'none' });
});

routerAdd('GET', '/api/rooms/{id}', (e) => {
  const { roomAuth, member, roomPayload, expireOverdue } = require(`${__hooks}/room_helpers.js`);
  const auth = roomAuth(e);
  const id = e.request.pathValue('id');
  let room = $app.findRecordById('rooms', id);
  if (!member(room, auth.id)) throw new ForbiddenError('Room members only.');
  expireOverdue($app, id);
  room = $app.findRecordById('rooms', id);
  return e.json(200, roomPayload($app, room));
});

routerAdd('POST', '/api/rooms', (e) => {
  const { roomAuth, roomPayload, inviteCode } = require(`${__hooks}/room_helpers.js`);
  const auth = roomAuth(e);
  const data = new DynamicModel({ name: '', visibility: '' });
  e.bindBody(data);
  data.name = (data.name || '').trim();
  if (data.name.length < 1 || data.name.length > 48) throw new BadRequestError('Room name must be 1–48 characters.');
  if (['public', 'private'].indexOf(data.visibility) === -1) throw new BadRequestError('Choose public or private visibility.');
  const existing = $app.findRecordsByFilter('rooms', 'players.id ?= {:user} && (status = "waiting" || status = "full" || status = "in_progress")', '', 1, 0, { user: auth.id });
  if (existing.length) throw new BadRequestError('Leave your active room before creating another.');
  const room = new Record($app.findCollectionByNameOrId('rooms'));
  room.set('owner', auth.id); room.set('name', data.name); room.set('visibility', data.visibility);
  room.set('inviteCode', inviteCode()); room.set('status', 'waiting'); room.set('players', [auth.id]); room.set('maxPlayers', 2);
  $app.save(room);
  return e.json(200, roomPayload($app, room));
});

routerAdd('POST', '/api/rooms/join', (e) => {
  const { roomAuth, member, members, roomPayload, notifyRoom } = require(`${__hooks}/room_helpers.js`);
  const auth = roomAuth(e);
  const data = new DynamicModel({ roomId: '', inviteCode: '' }); e.bindBody(data);
  let joined;
  $app.runInTransaction((txApp) => {
    const room = data.roomId ? txApp.findRecordById('rooms', data.roomId) : txApp.findFirstRecordByData('rooms', 'inviteCode', data.inviteCode);
    if (member(room, auth.id)) throw new BadRequestError('You are already in this room.');
    if (room.get('status') !== 'waiting' || members(room).length >= 2) throw new BadRequestError('This room is full or unavailable.');
    const active = txApp.findRecordsByFilter('rooms', 'players.id ?= {:user} && (status = "waiting" || status = "full" || status = "in_progress")', '', 1, 0, { user: auth.id });
    if (active.length) throw new BadRequestError('Leave your active room before joining another.');
    const playerIds = members(room).concat([auth.id]);
    const players = playerIds.map((id) => txApp.findRecordById('users', id));
    if (players.some((player) => player.get('coins') < 100)) throw new BadRequestError('Each player needs 100 coins to enter.');
    players.forEach((player) => { player.set('coins', player.get('coins') - 100); txApp.save(player); });
    const first = Number($security.randomStringWithAlphabet(1, '01'));
    const match = new Record(txApp.findCollectionByNameOrId('private_matches'));
    match.set('room', room.id);
    match.set('bullet', Number($security.randomStringWithAlphabet(1, '0123456')));
    match.set('firstPlayer', playerIds[first]); match.set('currentPlayer', playerIds[first]);
    match.set('fired', []); match.set('shotRequestIds', []); match.set('stateVersion', 0); match.set('initialized', true);
    txApp.save(match);
    room.set('players', playerIds); room.set('status', 'in_progress'); txApp.save(room);
    joined = room;
  });
  notifyRoom($app, joined);
  return e.json(200, roomPayload($app, joined));
});

routerAdd('POST', '/api/rooms/{id}/leave', (e) => {
  const { roomAuth, member, members, roomPayload, setDisconnected, expireOverdue } = require(`${__hooks}/room_helpers.js`);
  const auth = roomAuth(e); const id = e.request.pathValue('id');
  let room = $app.findRecordById('rooms', id);
  if (!member(room, auth.id)) throw new ForbiddenError('Room members only.');
  if (room.get('status') === 'in_progress') {
    setDisconnected($app, id, auth.id);
    expireOverdue($app, id);
    room = $app.findRecordById('rooms', id);
    return e.json(200, roomPayload($app, room));
  }
  if (room.get('status') === 'finished') return e.json(200, roomPayload($app, room));
  const remaining = members(room).filter((playerId) => playerId !== auth.id);
  if (!remaining.length) { $app.delete(room); return e.json(200, { deleted: true }); }
  room.set('players', remaining); room.set('owner', remaining[0]); room.set('status', 'waiting'); $app.save(room);
  return e.json(200, roomPayload($app, room));
});

routerAdd('POST', '/api/rooms/{id}/reconnect', (e) => {
  const { roomAuth, member, roomPayload, notifyRoom, expireOverdue } = require(`${__hooks}/room_helpers.js`);
  const auth = roomAuth(e); const id = e.request.pathValue('id');
  let room; let reconnected = false;
  $app.runInTransaction((tx) => {
    room = tx.findRecordById('rooms', id);
    if (!member(room, auth.id)) throw new ForbiddenError('Room members only.');
    if (room.get('status') !== 'in_progress') return;
    const match = tx.findFirstRecordByData('private_matches', 'room', id);
    if (match.get('disconnectedPlayer') !== auth.id) return;
    if (Date.parse(match.get('reconnectExpiresAt') || '') <= Date.now()) return;
    match.set('disconnectedPlayer', ''); match.set('reconnectExpiresAt', '');
    match.set('disconnectForfeit', false);
    match.set('stateVersion', (match.get('stateVersion') || 0) + 1);
    tx.save(match);
    tx.save(room);
    reconnected = true;
  });
  expireOverdue($app, id);
  room = $app.findRecordById('rooms', id);
  if (reconnected) notifyRoom($app, room);
  return e.json(200, roomPayload($app, room));
});

routerAdd('POST', '/api/rooms/{id}/shoot', (e) => {
  const { roomAuth, member, members, roomPayload, notifyRoom, expireOverdue } = require(`${__hooks}/room_helpers.js`);
  const auth = roomAuth(e); const id = e.request.pathValue('id'); let room;
  const data = new DynamicModel({ requestId: '' }); e.bindBody(data);
  if (!/^[A-Za-z0-9-]{8,80}$/.test(data.requestId || '')) throw new BadRequestError('A valid shot request ID is required.');
  let duplicate = false;
  $app.runInTransaction((tx) => {
    room = tx.findRecordById('rooms', id);
    if (!member(room, auth.id)) throw new ForbiddenError('Room members only.');
    const match = tx.findFirstRecordByData('private_matches', 'room', room.id);
    const requestIds = match.get('shotRequestIds') || [];
    if (requestIds.indexOf(data.requestId) !== -1) { duplicate = true; return; }
    if (room.get('status') !== 'in_progress') throw new BadRequestError('This match is not in progress.');
    if (match.get('disconnectedPlayer')) throw new BadRequestError('Match paused while a player reconnects.');
    if (match.get('currentPlayer') !== auth.id) throw new BadRequestError('It is not your turn.');
    const fired = match.get('fired') || [];
    if (fired.length >= 7) throw new BadRequestError('No chambers remain.');
    const chamber = fired.length; const live = chamber === match.get('bullet');
    fired.push(chamber); match.set('fired', fired);
    requestIds.push(data.requestId); match.set('shotRequestIds', requestIds);
    match.set('stateVersion', (match.get('stateVersion') || 0) + 1);
    if (live) {
      const loser = auth.id; const winner = members(room).find((playerId) => playerId !== loser);
      const user = tx.findRecordById('users', winner); user.set('coins', user.get('coins') + 180); tx.save(user);
      const treasuryRows = tx.findAllRecords('game_treasury');
      const treasury = treasuryRows.length ? treasuryRows[0] : new Record(tx.findCollectionByNameOrId('game_treasury'));
      if (!treasuryRows.length) treasury.set('coins', 0);
      treasury.set('coins', treasury.get('coins') + 20); tx.save(treasury);
      match.set('winner', winner); match.set('loser', loser); match.set('lastShot', { chamber, live: true });
      match.set('finishReason', 'shot'); room.set('status', 'finished');
    } else {
      match.set('lastShot', { chamber, live: false });
      match.set('currentPlayer', members(room).find((playerId) => playerId !== auth.id));
    }
    tx.save(match);
    tx.save(room);
  });
  if (!duplicate) expireOverdue($app, id);
  room = $app.findRecordById('rooms', id);
  if (!duplicate) notifyRoom($app, room);
  return e.json(200, roomPayload($app, room));
});

// PocketBase's cron expressions are minute-based. Keep the scheduled worker
// alive for bounded one-second checks between minute ticks; each check only
// selects already-expired disconnects. API reads also settle deadlines so an
// active opponent is not waiting on the background worker.
cronAdd('rr-reconnect-recovery', '* * * * *', () => {
  const helpers = require(`${__hooks}/room_helpers.js`);
  for (let second = 0; second < 59; second++) {
    try { helpers.expireOverdue($app); }
    catch (error) { $app.logger().error('Reconnect expiry sweep failed', 'error', String(error)); }
    if (second < 58) sleep(1000);
  }
});

onRealtimeConnectRequest((e) => {
  const client = e.client;
  e.next(); // PocketBase resumes here after this SSE connection closes.
  try {
    const auth = client.get('auth');
    if (!auth || require(`${__hooks}/room_helpers.js`).hasOtherConnection($app, client, auth.id)) return;
    const rooms = $app.findRecordsByFilter('rooms', 'players.id ?= {:user} && status = "in_progress"', '-id', 10, 0, { user: auth.id });
    for (const room of rooms) require(`${__hooks}/room_helpers.js`).setDisconnected($app, room.id, auth.id);
  } catch (error) {
    $app.logger().error('Failed to record realtime disconnect', 'error', String(error));
  }
});
