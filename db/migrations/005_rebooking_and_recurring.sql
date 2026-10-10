CREATE TABLE booking_alternatives (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES bookings (id) ON DELETE CASCADE,
  proposed_by text REFERENCES "user" (id) ON DELETE SET NULL,
  room_slug text NOT NULL REFERENCES rooms (slug),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'proposed'
    CHECK (status IN ('proposed', 'accepted', 'declined', 'superseded')),
  created_at timestamptz NOT NULL DEFAULT now(),
  responded_at timestamptz,
  CHECK (ends_at - starts_at IN (interval '30 minutes', interval '60 minutes', interval '90 minutes')),
  CHECK ((status = 'proposed') = (responded_at IS NULL))
);

CREATE UNIQUE INDEX one_proposed_alternative ON booking_alternatives (booking_id)
  WHERE status = 'proposed';
CREATE INDEX alternatives_by_booking ON booking_alternatives (booking_id, created_at DESC);

CREATE TABLE booking_series (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL REFERENCES "user" (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE bookings
  ADD COLUMN series_id uuid REFERENCES booking_series (id) ON DELETE SET NULL;

CREATE INDEX bookings_by_series ON bookings (series_id, starts_at) WHERE series_id IS NOT NULL;
