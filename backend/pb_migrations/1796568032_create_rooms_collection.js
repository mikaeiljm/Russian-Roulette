migrate((app) => {
  const users = app.findCollectionByNameOrId('users');
  const collection = new Collection({
    name: 'rooms', type: 'base', listRule: 'visibility = "public" && status = "waiting"',
    viewRule: 'visibility = "public" || players.id ?= @request.auth.id',
    createRule: null, updateRule: null, deleteRule: null,
    fields: [
      { name: 'owner', type: 'relation', required: true, collectionId: users.id, maxSelect: 1, cascadeDelete: false },
      { name: 'name', type: 'text', required: true, min: 1, max: 48 },
      { name: 'visibility', type: 'select', required: true, maxSelect: 1, values: ['public', 'private'] },
      { name: 'inviteCode', type: 'text', required: true, min: 8, max: 24 },
      { name: 'status', type: 'select', required: true, maxSelect: 1, values: ['waiting', 'full', 'in_progress', 'finished'] },
      { name: 'players', type: 'relation', required: true, collectionId: users.id, maxSelect: 2, cascadeDelete: false },
      { name: 'maxPlayers', type: 'number', required: true, min: 2, max: 2 },
    ],
    indexes: ['CREATE UNIQUE INDEX idx_rooms_invite_code ON rooms (inviteCode)'],
  });
  app.save(collection);
}, (app) => {
  app.delete(app.findCollectionByNameOrId('rooms'));
});
