onRecordCreateRequest((e) => {
  // Ignore any client-supplied value. Signup always starts with the same
  // persisted balance, and ordinary clients cannot choose it.
  e.record.set('coins', 1000);
  return e.next();
}, 'users');

onRecordUpdateRequest((e) => {
  // Keep the balance immutable through the generic users update endpoint.
  e.record.set('coins', e.record.original().get('coins'));
  return e.next();
}, 'users');
