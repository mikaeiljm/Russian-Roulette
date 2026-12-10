import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

test('virtual coins migration adds the field and seeds existing accounts once', async () => {
  const source = await readFile(new URL('../pb_migrations/1796568033_add_virtual_coins.js', import.meta.url), 'utf8');
  let up;
  let down;
  const fieldNames = [];
  const records = [
    { coins: 0, set(name, value) { this[name] = value; } },
    { coins: 0, set(name, value) { this[name] = value; } },
  ];
  const users = {
    fields: {
      add(field) { fieldNames.push(field.name); },
      removeByName(name) { fieldNames.splice(fieldNames.indexOf(name), 1); },
    },
  };
  const context = {
    NumberField: class NumberField { constructor(config) { Object.assign(this, config); } },
    migrate(upFn, downFn) { up = upFn; down = downFn; },
  };
  vm.runInNewContext(source, context);
  let saves = 0;
  const app = {
    findCollectionByNameOrId(name) { assert.equal(name, 'users'); return users; },
    save() { saves += 1; },
    findAllRecords(name) { assert.equal(name, 'users'); return records; },
  };
  up(app);
  assert.deepEqual(fieldNames, ['coins']);
  assert.deepEqual(records.map((record) => record.coins), [1000, 1000]);
  assert.equal(saves, 3);
  down(app);
  assert.deepEqual(fieldNames, []);
});
