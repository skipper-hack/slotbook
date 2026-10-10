CREATE TABLE room_closures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_slug text NOT NULL REFERENCES rooms (slug) ON DELETE CASCADE,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  reason text NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 1 AND 120),
  created_by text REFERENCES "user" (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  released_by text REFERENCES "user" (id) ON DELETE SET NULL,
  released_at timestamptz,
  CHECK (starts_at < ends_at)
);

CREATE TABLE room_occupancy (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  room_slug text NOT NULL REFERENCES rooms (slug),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  booking_id uuid UNIQUE REFERENCES bookings (id) ON DELETE CASCADE,
  closure_id uuid UNIQUE REFERENCES room_closures (id) ON DELETE CASCADE,
  CHECK ((booking_id IS NOT NULL) <> (closure_id IS NOT NULL)),
  CHECK (starts_at < ends_at),
  CONSTRAINT no_room_occupancy_overlap
    EXCLUDE USING gist (room_slug WITH =, tstzrange(starts_at, ends_at, '[)') WITH &&)
);

INSERT INTO room_occupancy (room_slug, starts_at, ends_at, booking_id)
SELECT room_slug, starts_at, ends_at, id
FROM bookings
WHERE status = 'approved';

CREATE FUNCTION sync_booking_occupancy() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status = 'approved' THEN
    INSERT INTO room_occupancy (room_slug, starts_at, ends_at, booking_id)
    VALUES (NEW.room_slug, NEW.starts_at, NEW.ends_at, NEW.id)
    ON CONFLICT (booking_id) DO UPDATE SET
      room_slug = EXCLUDED.room_slug,
      starts_at = EXCLUDED.starts_at,
      ends_at = EXCLUDED.ends_at;
  ELSIF TG_OP = 'UPDATE' THEN
    DELETE FROM room_occupancy WHERE booking_id = NEW.id;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER booking_occupancy
AFTER INSERT OR UPDATE OF status, room_slug, starts_at, ends_at ON bookings
FOR EACH ROW EXECUTE FUNCTION sync_booking_occupancy();

CREATE FUNCTION sync_closure_occupancy() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO room_occupancy (room_slug, starts_at, ends_at, closure_id)
    VALUES (NEW.room_slug, NEW.starts_at, NEW.ends_at, NEW.id);
  ELSIF NEW.released_at IS NOT NULL THEN
    DELETE FROM room_occupancy WHERE closure_id = NEW.id;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER closure_occupancy
AFTER INSERT OR UPDATE OF released_at ON room_closures
FOR EACH ROW EXECUTE FUNCTION sync_closure_occupancy();

CREATE TABLE booking_activity (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  booking_id uuid NOT NULL REFERENCES bookings (id) ON DELETE CASCADE,
  actor_id text REFERENCES "user" (id) ON DELETE SET NULL,
  event text NOT NULL,
  room_slug text NOT NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX booking_activity_recent ON booking_activity (occurred_at DESC, id DESC);

CREATE FUNCTION record_booking_activity() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  activity text;
  actor text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    activity := 'requested';
    actor := NEW.user_id;
  ELSIF NEW.status = 'cancelled' AND OLD.status <> NEW.status THEN
    activity := CASE WHEN to_jsonb(NEW)->>'no_show_at' IS NOT NULL THEN 'no-show released' ELSE 'cancelled' END;
    actor := CASE WHEN activity = 'cancelled' THEN NEW.user_id END;
  ELSIF OLD.status <> NEW.status AND NEW.status IN ('approved', 'declined') THEN
    activity := NEW.status::text;
    actor := NEW.decided_by;
  ELSIF NEW.status = 'approved'
    AND (OLD.room_slug, OLD.starts_at, OLD.ends_at) IS DISTINCT FROM (NEW.room_slug, NEW.starts_at, NEW.ends_at) THEN
    activity := 'rescheduled';
    actor := NEW.decided_by;
  END IF;

  IF activity IS NOT NULL THEN
    INSERT INTO booking_activity (booking_id, actor_id, event, room_slug, starts_at, ends_at)
    VALUES (NEW.id, actor, activity, NEW.room_slug, NEW.starts_at, NEW.ends_at);
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER booking_activity_log
AFTER INSERT OR UPDATE OF status, room_slug, starts_at, ends_at ON bookings
FOR EACH ROW EXECUTE FUNCTION record_booking_activity();

INSERT INTO rooms (slug, name, description, floor, capacity, amenities) VALUES
  ('project-room', 'Project Room', 'Meeting room across from the boardroom.', 'Floor 2', 10, ARRAY['Display', 'Whiteboard']);
