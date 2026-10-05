CREATE UNIQUE INDEX one_identical_pending_request
  ON bookings (user_id, room_slug, starts_at, ends_at)
  WHERE status = 'pending';
