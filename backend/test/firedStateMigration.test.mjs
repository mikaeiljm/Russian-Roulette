import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

test('fired chamber list allows empty initial state', async () => {
  const source = await readFile(new URL('../pb_migrations/1796925359_allow_empty_fired_state.js', import.meta.url), 'utf8');
  let up;
  let down;
  const fired = { required: true };
  const matches = { fields: { getByName(name) { assert.equal(name, 'fired'); return fired; } } };
  const context = { migrate(upFn, downFn) { up = upFn; down = downFn; } };
  vm.runInNewContext(source, context);

  let saved = 0;
  const app = {
    findCollectionByNameOrId(name) { assert.equal(name, 'private_matches'); return matches; },
    save(collection) { assert.equal(collection, matches); saved += 1; },
  };
  up(app);
  assert.equal(fired.required, false);
  down(app);
  assert.equal(fired.required, true);
  assert.equal(saved, 2);
});

test('bullet index allows zero, the first valid chamber', async () => {
  const source = await readFile(new URL('../pb_migrations/1796926185_allow_zero_bullet_index.js', import.meta.url), 'utf8');
  let up;
  let down;
  const bullet = { required: true };
  const matches = { fields: { getByName(name) { assert.equal(name, 'bullet'); return bullet; } } };
  const context = { migrate(upFn, downFn) { up = upFn; down = downFn; } };
  vm.runInNewContext(source, context);

  const app = {
    findCollectionByNameOrId(name) { assert.equal(name, 'private_matches'); return matches; },
    save(collection) { assert.equal(collection, matches); },
  };
  up(app);
  assert.equal(bullet.required, false);
  down(app);
  assert.equal(bullet.required, true);
});
