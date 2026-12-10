export type ModeId = 'classic-1v1';

export interface RewardRules {
  winnerShareBps: number;
  treasuryShareBps: number;
}

export interface GameModeConfig {
  id: ModeId;
  version: number;
  minPlayers: number;
  maxPlayers: number;
  teams: readonly (readonly number[])[];
  turnOrder: 'alternating';
  rounds: number;
  chambersPerRound: number;
  entryFee: number;
  rewards: RewardRules;
  disconnectGraceSeconds: number;
}

export interface PublicMatchState {
  matchId: string;
  modeId: ModeId;
  configSnapshot: GameModeConfig;
  playerIds: readonly [string, string];
  currentPlayerId: string;
  consumedChambers: number;
  status: 'active' | 'completed' | 'cancelled';
  winnerId?: string;
  result?: 'empty' | 'bullet' | 'disconnect';
}

// Private state is server-only and must never be serialized to a client.
export interface PrivateMatchState extends PublicMatchState {
  bulletChamber: number;
  requestIds: string[];
}
