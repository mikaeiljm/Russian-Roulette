import type { PrivateMatchState, PublicMatchState } from './types';

export type ShotOutcome = { state: PrivateMatchState; result: 'empty' | 'bullet' };

/** Pure transition logic. The server supplies a state created with a secure RNG. */
export function resolveShot(state: PrivateMatchState, actorId: string, requestId: string): ShotOutcome {
  if (state.status !== 'active') throw new Error('Match is not active');
  if (actorId !== state.currentPlayerId) throw new Error('It is not your turn');
  if (!requestId || state.requestIds.includes(requestId)) throw new Error('Duplicate or invalid action');
  if (state.consumedChambers >= state.configSnapshot.chambersPerRound) throw new Error('No chambers remain');

  const chamber = state.consumedChambers;
  const next: PrivateMatchState = {
    ...state,
    requestIds: [...state.requestIds, requestId],
    consumedChambers: chamber + 1,
  };
  if (chamber === state.bulletChamber) {
    next.status = 'completed';
    next.winnerId = state.playerIds.find((id) => id !== actorId);
    next.result = 'bullet';
    return { state: next, result: 'bullet' };
  }
  next.currentPlayerId = state.playerIds.find((id) => id !== actorId)!;
  next.result = 'empty';
  return { state: next, result: 'empty' };
}

/** Whitelist the public fields so private bullet position/request IDs cannot leak. */
export function toPublicState(state: PrivateMatchState): PublicMatchState {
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
