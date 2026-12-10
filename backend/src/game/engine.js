// Runtime-neutral rules. The caller must persist transitions transactionally.
// PocketBase adapter supplies bullet selection via $security.randomString.
function initializeMatch(matchId, playerIds, config, secureIndex, firstPlayerIndex) {
  if (playerIds.length !== config.maxPlayers || playerIds.length !== 2) throw new Error('Invalid player count');
  var bulletChamber = secureIndex(config.chambersPerRound);
  var starterIndex = firstPlayerIndex(2);
  if (bulletChamber < 0 || bulletChamber >= config.chambersPerRound || starterIndex < 0 || starterIndex > 1) {
    throw new Error('Random source returned an invalid index');
  }
  return {
    matchId: matchId,
    modeId: config.id,
    configSnapshot: JSON.parse(JSON.stringify(config)),
    playerIds: playerIds.slice(),
    currentPlayerId: playerIds[starterIndex],
    consumedChambers: 0,
    status: 'active',
    bulletChamber: bulletChamber,
    requestIds: [],
  };
}

function resolveShot(state, actorId, requestId) {
  if (state.status !== 'active') throw new Error('Match is not active');
  if (actorId !== state.currentPlayerId) throw new Error('It is not your turn');
  if (!requestId || state.requestIds.indexOf(requestId) !== -1) throw new Error('Duplicate or invalid action');
  if (state.consumedChambers >= state.configSnapshot.chambersPerRound) throw new Error('No chambers remain');
  var chamber = state.consumedChambers;
  var next = Object.assign({}, state, {
    requestIds: state.requestIds.concat([requestId]),
    consumedChambers: chamber + 1,
  });
  if (chamber === state.bulletChamber) {
    next.status = 'completed';
    next.winnerId = state.playerIds.filter(function (id) { return id !== actorId; })[0];
    next.result = 'bullet';
    return { state: next, result: 'bullet' };
  }
  next.currentPlayerId = state.playerIds.filter(function (id) { return id !== actorId; })[0];
  next.result = 'empty';
  return { state: next, result: 'empty' };
}

function toPublicState(state) {
  return {
    matchId: state.matchId,
    modeId: state.modeId,
    configSnapshot: state.configSnapshot,
    playerIds: state.playerIds,
    currentPlayerId: state.currentPlayerId,
    consumedChambers: state.consumedChambers,
    status: state.status,
    winnerId: state.winnerId,
    result: state.result,
  };
}

module.exports = { initializeMatch: initializeMatch, resolveShot: resolveShot, toPublicState: toPublicState };
