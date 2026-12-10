migrate((app) => {
  try { app.findCollectionByNameOrId('users'); return; } catch (_) {}
  const collection = new Collection({
    name: 'users', type: 'auth', listRule: null, viewRule: 'id = @request.auth.id',
    createRule: '', updateRule: 'id = @request.auth.id', deleteRule: null,
    fields: [
      { name: 'username', type: 'text', required: true, min: 3, max: 24, pattern: '^[A-Za-z0-9_]+$' },
    ],
    indexes: ['CREATE UNIQUE INDEX idx_users_username ON users (username)'],
    passwordAuth: { enabled: true, identityFields: ['email'] },
  });
  app.save(collection);
}, (app) => {
  const collection = app.findCollectionByNameOrId('users');
  app.delete(collection);
});
