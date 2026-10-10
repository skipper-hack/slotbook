ALTER TABLE booking_alternatives
  ADD COLUMN original_room_slug text REFERENCES rooms (slug),
  ADD COLUMN original_starts_at timestamptz,
  ADD COLUMN original_ends_at timestamptz;

UPDATE booking_alternatives a
SET original_room_slug = b.room_slug,
    original_starts_at = b.starts_at,
    original_ends_at = b.ends_at
FROM bookings b
WHERE b.id = a.booking_id;

ALTER TABLE booking_alternatives
  ALTER COLUMN original_room_slug SET NOT NULL,
  ALTER COLUMN original_starts_at SET NOT NULL,
  ALTER COLUMN original_ends_at SET NOT NULL;
