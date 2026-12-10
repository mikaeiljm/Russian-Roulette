migrate((app) => {
  const collection = app.findCollectionByNameOrId('private_matches');
  try { collection.fields.getByName('shotRequestIds'); }
  catch (_) { collection.fields.add(new JSONField({ name: 'shotRequestIds' })); }
  app.save(collection);
}, (app) => {
  const collection = app.findCollectionByNameOrId('private_matches');
  collection.fields.removeByName('shotRequestIds');
  app.save(collection);
});
