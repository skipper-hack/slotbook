CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TYPE booking_status AS ENUM ('pending', 'approved', 'declined', 'cancelled');

CREATE TABLE bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_slug text NOT NULL REFERENCES rooms (slug),
  user_id text NOT NULL REFERENCES "user" (id) ON DELETE CASCADE,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  purpose text NOT NULL CHECK (char_length(btrim(purpose)) BETWEEN 1 AND 120),
  status booking_status NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz,
  decided_by text REFERENCES "user" (id) ON DELETE SET NULL,
  CHECK (ends_at - starts_at IN (interval '30 minutes', interval '60 minutes', interval '90 minutes')),
  CONSTRAINT no_approved_overlap
    EXCLUDE USING gist (room_slug WITH =, tstzrange(starts_at, ends_at, '[)') WITH &&)
    WHERE (status = 'approved')
);

CREATE INDEX bookings_by_member ON bookings (user_id, starts_at DESC);
CREATE INDEX booking_review_queue ON bookings (created_at) WHERE status = 'pending';
