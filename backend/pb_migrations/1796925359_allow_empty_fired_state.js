migrate((app) => {
  const matches = app.findCollectionByNameOrId('private_matches');
  matches.fields.getByName('fired').required = false;
  app.save(matches);
}, (app) => {
  const matches = app.findCollectionByNameOrId('private_matches');
  matches.fields.getByName('fired').required = true;
  app.save(matches);
});
