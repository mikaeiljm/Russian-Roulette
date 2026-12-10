// PocketBase serializes each registered handler into an isolated JS context.
// Keep shared room helpers in a required module and load them inside handlers.
module.exports = {
  roomAuth(e) {
    if (!e.auth) throw new UnauthorizedError('Authentication required.');
    return e.auth;
  },
  members(room) { return (room.get('players') || []).map((player) => typeof player === 'string' ? player : player.id); },
  member(room, userId) { return (room.get('players') || []).some((player) => (typeof player === 'string' ? player : player.id) === userId); },
  roomPayload(app, room) {
    const result = room.publicExport();
    result.players = module.exports.members(room).map((id) => {
      const user = app.findRecordById('users', id);
      return { id: user.id, username: user.get('username') };
    });
    result.owner = room.get('owner');
    try {
      const match = app.findFirstRecordByData('private_matches', 'room', room.id);
      result.game = {
        currentPlayer: match.get('currentPlayer'), firstPlayer: match.get('firstPlayer'),
        fired: match.get('fired') || [], remaining: 7 - (match.get('fired') || []).length,
        winner: match.get('winner') || null, loser: match.get('loser') || null,
        lastShot: match.get('lastShot') || null,
        stateVersion: match.get('stateVersion') || 0,
        disconnectedPlayer: match.get('disconnectedPlayer') || null,
        reconnectExpiresAt: match.get('reconnectExpiresAt') || null,
        reconnectSecondsRemaining: match.get('disconnectedPlayer') && match.get('reconnectExpiresAt')
          ? Math.max(0, Math.ceil((Date.parse(match.get('reconnectExpiresAt')) - Date.now()) / 1000))
          : 0,
        disconnectForfeit: match.get('disconnectForfeit') === true,
        finishReason: match.get('finishReason') || null,
      };
    } catch (_) {}
    if (room.get('visibility') !== 'private') delete result.inviteCode;
    return result;
  },
  notifyRoom(app, room) {
    const topic = `rooms/${room.id}`;
    const msg = new SubscriptionMessage({ name: topic, data: JSON.stringify({ type: 'room_changed' }) });
    const clients = app.subscriptionsBroker().clients();
    const memberIds = module.exports.members(room);
    for (const id in clients) {
      const client = clients[id];
      try {
        const auth = client.get('auth');
        if (auth && memberIds.indexOf(auth.id) !== -1 && client.hasSubscription(topic)) client.send(msg);
      } catch (_) {}
    }
  },
  setDisconnected(app, roomId, userId) {
    let updated = null;
    app.runInTransaction((tx) => {
      const room = tx.findRecordById('rooms', roomId);
      if (room.get('status') !== 'in_progress' || !module.exports.member(room, userId)) return;
      const match = tx.findFirstRecordByData('private_matches', 'room', roomId);
      if (match.get('disconnectedPlayer')) return; // repeated disconnects do not extend the clock
      match.set('disconnectedPlayer', userId);
      match.set('reconnectExpiresAt', new Date(Date.now() + 15000).toISOString());
      match.set('disconnectForfeit', false);
      match.set('stateVersion', (match.get('stateVersion') || 0) + 1);
      tx.save(match);
      // Emit a normal authorized rooms-record Realtime update as well as the
      // private custom signal; the room record itself contains no game secrets.
      tx.save(room);
      updated = room;
    });
    if (updated) module.exports.notifyRoom(app, updated);
  },
  settleExpired(app, roomId) {
    let updated = null;
    app.runInTransaction((tx) => {
      const room = tx.findRecordById('rooms', roomId);
      if (room.get('status') !== 'in_progress') return;
      const match = tx.findFirstRecordByData('private_matches', 'room', roomId);
      const disconnected = match.get('disconnectedPlayer');
      const expiresAt = match.get('reconnectExpiresAt');
      if (!disconnected || match.get('disconnectForfeit') || !expiresAt || Date.parse(expiresAt) > Date.now()) return;
      const winner = module.exports.members(room).find((id) => id !== disconnected);
      if (!winner) return;
      const user = tx.findRecordById('users', winner);
      user.set('coins', user.get('coins') + 180); tx.save(user);
      const rows = tx.findAllRecords('game_treasury');
      const treasury = rows.length ? rows[0] : new Record(tx.findCollectionByNameOrId('game_treasury'));
      if (!rows.length) treasury.set('coins', 0);
      treasury.set('coins', treasury.get('coins') + 20); tx.save(treasury);
      match.set('winner', winner); match.set('loser', disconnected);
      match.set('disconnectForfeit', true); match.set('finishReason', 'disconnect');
      match.set('stateVersion', (match.get('stateVersion') || 0) + 1);
      tx.save(match);
      room.set('status', 'finished'); tx.save(room);
      updated = room;
    });
    if (updated) module.exports.notifyRoom(app, updated);
    return updated;
  },
  expireOverdue(app, roomId) {
    if (roomId) return module.exports.settleExpired(app, roomId);
    const now = new Date().toISOString();
    const matches = app.findRecordsByFilter('private_matches', 'disconnectedPlayer != "" && disconnectForfeit = false && reconnectExpiresAt <= {:now}', '', 1000, 0, { now });
    for (const match of matches) module.exports.settleExpired(app, match.get('room'));
  },
  hasOtherConnection(app, closingClient, userId) {
    const clients = app.subscriptionsBroker().clients();
    for (const id in clients) {
      const client = clients[id];
      if (client === closingClient) continue;
      try { const auth = client.get('auth'); if (auth && auth.id === userId) return true; } catch (_) {}
    }
    return false;
  },
  inviteCode() { return $security.randomString(16); },
  memberIds(room) { return (room.get('players') || []).map((player) => typeof player === 'string' ? player : player.id); },
};
