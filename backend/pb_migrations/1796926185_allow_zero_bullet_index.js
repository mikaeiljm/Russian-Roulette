migrate((app) => {
  const matches = app.findCollectionByNameOrId('private_matches');
  matches.fields.getByName('bullet').required = false;
  app.save(matches);
}, (app) => {
  const matches = app.findCollectionByNameOrId('private_matches');
  matches.fields.getByName('bullet').required = true;
  app.save(matches);
});
