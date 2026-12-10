import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const engine = require('../src/game/engine.js');
const mode = require('../src/modes/classic.js');

function match(bullet = 6, starter = 0) {
  return engine.initializeMatch('m1', ['p1', 'p2'], mode, () => bullet, () => starter);
}

test('classic snapshot configures exactly seven chambers and one server-selected bullet index', () => {
  const state = match(4);
  assert.equal(state.configSnapshot.chambersPerRound, 7);
  assert.ok(state.bulletChamber >= 0 && state.bulletChamber < 7);
  assert.equal(state.consumedChambers, 0);
});

test('server chooses the first player through injected secure index source', () => {
  assert.equal(match(3, 1).currentPlayerId, 'p2');
});

test('empty shot consumes a chamber and passes the turn', () => {
  const result = engine.resolveShot(match(6), 'p1', 'req-1');
  assert.equal(result.result, 'empty');
  assert.equal(result.state.consumedChambers, 1);
  assert.equal(result.state.currentPlayerId, 'p2');
});

test('bullet ends match and assigns other player as winner', () => {
  let state = match(1);
  state = engine.resolveShot(state, 'p1', 'a').state;
  const result = engine.resolveShot(state, 'p2', 'b');
  assert.equal(result.result, 'bullet');
  assert.equal(result.state.status, 'completed');
  assert.equal(result.state.winnerId, 'p1');
});

test('rejects wrong turn, duplicate action, and exposes no secret in public state', () => {
  const state = match(3);
  assert.throws(() => engine.resolveShot(state, 'p2', 'x'), /turn/);
  const played = engine.resolveShot(state, 'p1', 'x').state;
  assert.throws(() => engine.resolveShot(played, 'p2', 'x'), /Duplicate/);
  const publicState = engine.toPublicState(state);
  assert.equal('bulletChamber' in publicState, false);
  assert.equal('requestIds' in publicState, false);
});
