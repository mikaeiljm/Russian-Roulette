migrate((app) => {
  const rooms = app.findCollectionByNameOrId('rooms');
  const matches = new Collection({
    name: 'private_matches', type: 'base', listRule: null, viewRule: null,
    createRule: null, updateRule: null, deleteRule: null,
    fields: [
      { name: 'room', type: 'relation', required: true, collectionId: rooms.id, maxSelect: 1, cascadeDelete: true },
      // Zero is a valid chamber index; PocketBase required numbers reject 0.
      { name: 'bullet', type: 'number', required: false, min: 0, max: 6, onlyInt: true },
      { name: 'firstPlayer', type: 'text', required: true },
      { name: 'currentPlayer', type: 'text', required: true },
      // An empty array is the valid initial state and is considered blank by
      // PocketBase's required JSON validation, so this field must be optional.
      { name: 'fired', type: 'json', required: false },
      { name: 'initialized', type: 'bool', required: true },
      { name: 'winner', type: 'text' },
      { name: 'loser', type: 'text' },
      { name: 'lastShot', type: 'json' },
    ],
    indexes: ['CREATE UNIQUE INDEX idx_private_matches_room ON private_matches (room)'],
  });
  app.save(matches);
  const treasury = new Collection({
    name: 'game_treasury', type: 'base', listRule: null, viewRule: null,
    createRule: null, updateRule: null, deleteRule: null,
    fields: [{ name: 'coins', type: 'number', required: true, min: 0, onlyInt: true }],
  });
  app.save(treasury);
}, (app) => {
  app.delete(app.findCollectionByNameOrId('game_treasury'));
  app.delete(app.findCollectionByNameOrId('private_matches'));
});
