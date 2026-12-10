migrate((app) => {
  const collection = app.findCollectionByNameOrId('private_matches');
  try { collection.fields.getByName('stateVersion'); }
  catch (_) { collection.fields.add(new NumberField({ name: 'stateVersion', min: 0, onlyInt: true })); }
  app.save(collection);
}, (app) => {
  const collection = app.findCollectionByNameOrId('private_matches');
  collection.fields.removeByName('stateVersion');
  app.save(collection);
});
