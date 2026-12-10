import type { GameModeConfig, ModeId } from './types';

const classic: GameModeConfig = {
  id: 'classic-1v1',
  version: 1,
  minPlayers: 2,
  maxPlayers: 2,
  teams: [[0], [1]],
  turnOrder: 'alternating',
  rounds: 1,
  chambersPerRound: 7,
  entryFee: 100,
  rewards: { winnerShareBps: 9000, treasuryShareBps: 1000 },
  disconnectGraceSeconds: 30,
};

export const gameModes: Readonly<Record<ModeId, GameModeConfig>> = {
  'classic-1v1': classic,
};

export function snapshotMode(id: ModeId): GameModeConfig {
  return structuredClone(gameModes[id]);
}
