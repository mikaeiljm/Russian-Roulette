migrate((app) => {
  const rooms = app.findAllRecords('rooms');
  for (const room of rooms) {
    if (room.get('status') === 'full' && (room.get('players') || []).length === 2) {
      room.set('status', 'in_progress');
      app.save(room);
    }
  }
}, (app) => {
  // Started rooms are not rolled back; the transition is intentionally final.
});
