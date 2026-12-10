migrate((app) => {
  const rooms = app.findCollectionByNameOrId('rooms');
  rooms.listRule = '(visibility = "public" && (status = "waiting" || status = "full" || status = "in_progress")) || players.id ?= @request.auth.id';
  app.save(rooms);
}, (app) => {
  const rooms = app.findCollectionByNameOrId('rooms');
  rooms.listRule = 'visibility = "public" && status = "waiting"';
  app.save(rooms);
});
