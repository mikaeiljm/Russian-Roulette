// Mode contracts are immutable snapshots copied into each match at creation.
module.exports = {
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
