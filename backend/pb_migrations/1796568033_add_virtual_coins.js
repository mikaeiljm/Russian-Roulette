migrate((app) => {
  const users = app.findCollectionByNameOrId('users');
  users.fields.add(new NumberField({ name: 'coins', min: 0, onlyInt: true }));
  app.save(users);

  // This field is new, so existing accounts have its zero value and receive
  // their one-time starting balance as part of this migration.
  const records = app.findAllRecords('users');
  for (const user of records) {
    user.set('coins', 1000);
    app.save(user);
  }
}, (app) => {
  const users = app.findCollectionByNameOrId('users');
  users.fields.removeByName('coins');
  app.save(users);
});
