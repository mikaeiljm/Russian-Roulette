migrate((app) => {
  const collection = app.findCollectionByNameOrId('private_matches');
  collection.fields.add(new TextField({ name: 'disconnectedPlayer' }));
  collection.fields.add(new TextField({ name: 'reconnectExpiresAt' }));
  collection.fields.add(new BoolField({ name: 'disconnectForfeit' }));
  collection.fields.add(new TextField({ name: 'finishReason' }));
  app.save(collection);
}, (app) => {
  const collection = app.findCollectionByNameOrId('private_matches');
  for (const name of ['disconnectedPlayer', 'reconnectExpiresAt', 'disconnectForfeit', 'finishReason']) {
    collection.fields.removeByName(name);
  }
  app.save(collection);
});
