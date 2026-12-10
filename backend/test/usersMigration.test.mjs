import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const migrationUrl = new URL('../pb_migrations/1796568031_create_users_auth_collection.js', import.meta.url);

test('users migration defines public signup with private self-service auth records', async () => {
  const source = await readFile(migrationUrl, 'utf8');
  let up;
  let down;
  let savedCollection;
  const context = {
    Collection: class Collection { constructor(config) { Object.assign(this, config); } },
    migrate(upFn, downFn) { up = upFn; down = downFn; },
  };
  vm.runInNewContext(source, context, { filename: migrationUrl.pathname });

  up({ save(collection) { savedCollection = collection; } });
  assert.equal(savedCollection.name, 'users');
  assert.equal(savedCollection.type, 'auth');
  assert.equal(savedCollection.createRule, '');
  assert.equal(savedCollection.listRule, null);
  assert.equal(savedCollection.viewRule, 'id = @request.auth.id');
  assert.equal(savedCollection.updateRule, 'id = @request.auth.id');
  assert.ok(savedCollection.indexes.some((index) => index.includes('UNIQUE') && index.includes('username')));
  assert.deepEqual(JSON.parse(JSON.stringify(savedCollection.passwordAuth)), { enabled: true, identityFields: ['email'] });
  assert.equal(savedCollection.fields.find((field) => field.name === 'username').required, true);

  let deleted = false;
  down({
    findCollectionByNameOrId(name) { assert.equal(name, 'users'); return savedCollection; },
    delete(collection) { assert.equal(collection, savedCollection); deleted = true; },
  });
  assert.equal(deleted, true);
});
