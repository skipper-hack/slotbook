ALTER TABLE bookings
  ADD COLUMN attendance_required boolean NOT NULL DEFAULT false,
  ADD COLUMN checked_in_at timestamptz,
  ADD COLUMN checked_out_at timestamptz,
  ADD COLUMN no_show_at timestamptz,
  ADD CONSTRAINT booking_attendance_one_outcome
    CHECK (checked_in_at IS NULL OR no_show_at IS NULL),
  ADD CONSTRAINT booking_attendance_checkout
    CHECK (checked_out_at IS NULL OR (checked_in_at IS NOT NULL AND checked_out_at >= checked_in_at));

UPDATE bookings SET attendance_required = true WHERE ends_at > now();
ALTER TABLE bookings ALTER COLUMN attendance_required SET DEFAULT true;

CREATE INDEX bookings_attendance_due
  ON bookings (starts_at)
  WHERE status = 'approved' AND attendance_required AND checked_in_at IS NULL;

CREATE TABLE booking_waitlist (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL REFERENCES "user" (id) ON DELETE CASCADE,
  room_slug text NOT NULL REFERENCES rooms (slug),
  purpose text NOT NULL CHECK (char_length(btrim(purpose)) BETWEEN 1 AND 120),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'offered', 'booked', 'expired', 'withdrawn')),
  created_at timestamptz NOT NULL DEFAULT now(),
  offer_starts_at timestamptz,
  offer_ends_at timestamptz,
  offered_at timestamptz,
  offer_expires_at timestamptz,
  booking_id uuid UNIQUE REFERENCES bookings (id) ON DELETE SET NULL,
  CHECK (ends_at - starts_at IN (interval '30 minutes', interval '60 minutes', interval '90 minutes')),
  CHECK (
    status <> 'offered' OR (
      offer_starts_at IS NOT NULL AND offer_ends_at IS NOT NULL
      AND offered_at IS NOT NULL AND offer_expires_at IS NOT NULL
      AND offered_at < offer_expires_at AND offer_expires_at <= offer_starts_at
      AND offer_starts_at >= starts_at AND offer_ends_at <= ends_at
      AND offer_ends_at - offer_starts_at IN (interval '30 minutes', interval '60 minutes', interval '90 minutes')
    )
  ),
  EXCLUDE USING gist (
    room_slug WITH =,
    tstzrange(offer_starts_at, offer_ends_at, '[)') WITH &&
  ) WHERE (status = 'offered')
);

CREATE UNIQUE INDEX booking_waitlist_one_active_entry
  ON booking_waitlist (user_id, room_slug, starts_at, ends_at)
  WHERE status IN ('waiting', 'offered');

CREATE INDEX booking_waitlist_fifo
  ON booking_waitlist (room_slug, created_at, id) WHERE status = 'waiting';
CREATE INDEX booking_waitlist_by_member ON booking_waitlist (user_id, created_at DESC);
