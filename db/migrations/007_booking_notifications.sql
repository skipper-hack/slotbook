ALTER TABLE bookings
  ADD COLUMN calendar_sequence integer NOT NULL DEFAULT 0 CHECK (calendar_sequence >= 0),
  ADD COLUMN calendar_updated_at timestamptz NOT NULL DEFAULT now();

CREATE TABLE booking_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL REFERENCES "user" (id) ON DELETE CASCADE,
  booking_id uuid REFERENCES bookings (id) ON DELETE SET NULL,
  recipient text NOT NULL,
  kind text NOT NULL,
  subject text NOT NULL,
  body text NOT NULL,
  calendar jsonb,
  dedupe_key text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  first_attempt_at timestamptz,
  attempts integer NOT NULL DEFAULT 0,
  lease_token uuid,
  lease_until timestamptz,
  sent_at timestamptz,
  failed_at timestamptz,
  provider_id text,
  last_error text
);

CREATE INDEX booking_notifications_by_member ON booking_notifications (user_id, created_at DESC);
CREATE INDEX booking_notifications_due ON booking_notifications (next_attempt_at, created_at)
  WHERE sent_at IS NULL AND failed_at IS NULL;

CREATE FUNCTION enqueue_booking_notification(
  p_user_id text,
  p_kind text,
  p_subject text,
  p_body text,
  p_dedupe_key text,
  p_booking_id uuid DEFAULT NULL,
  p_calendar jsonb DEFAULT NULL
) RETURNS void
LANGUAGE sql
AS $$
  INSERT INTO booking_notifications (user_id, booking_id, recipient, kind, subject, body, calendar, dedupe_key)
  SELECT id, p_booking_id, email, p_kind, p_subject, p_body, p_calendar, p_dedupe_key
  FROM "user"
  WHERE id = p_user_id
  ON CONFLICT (dedupe_key) DO NOTHING;
$$;

CREATE FUNCTION increment_booking_calendar_revision() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF ROW(NEW.status, NEW.room_slug, NEW.starts_at, NEW.ends_at, NEW.purpose)
    IS DISTINCT FROM ROW(OLD.status, OLD.room_slug, OLD.starts_at, OLD.ends_at, OLD.purpose) THEN
    NEW.calendar_sequence := OLD.calendar_sequence + 1;
    NEW.calendar_updated_at := clock_timestamp();
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER book_calendar_revision BEFORE UPDATE ON bookings
  FOR EACH ROW EXECUTE FUNCTION increment_booking_calendar_revision();

CREATE FUNCTION booking_notification_details(p_room text, p_start timestamptz, p_end timestamptz)
RETURNS text
LANGUAGE sql
STABLE
AS $$
  SELECT name || ' · ' || to_char(p_start AT TIME ZONE 'Europe/Bucharest', 'Dy, DD Mon YYYY, HH24:MI')
    || '–' || to_char(p_end AT TIME ZONE 'Europe/Bucharest', 'HH24:MI') || ' (Bucharest time)'
  FROM rooms
  WHERE slug = p_room;
$$;

CREATE FUNCTION notify_member_of_booking_change() RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  event_kind text;
  event_subject text;
  event_summary text;
  calendar_attachment jsonb;
  room_name text;
BEGIN
  CASE
    WHEN TG_OP = 'INSERT' AND NEW.status = 'pending' THEN
      event_kind := 'requested';
      event_subject := 'Booking request received';
      event_summary := 'Your room request is awaiting review.';
    WHEN NEW.status = 'approved' AND (TG_OP = 'INSERT' OR OLD.status <> 'approved') THEN
      event_kind := 'approved';
      event_subject := 'Booking approved';
      event_summary := 'Your room is reserved.';
    WHEN TG_OP = 'UPDATE' AND NEW.status = 'approved' AND NEW.calendar_sequence <> OLD.calendar_sequence THEN
      event_kind := 'updated';
      event_subject := 'Booking updated';
      event_summary := 'Your approved booking has changed. Use the calendar file for the updated details.';
    WHEN TG_OP = 'UPDATE' AND NEW.status = 'declined' AND OLD.status <> 'declined' THEN
      event_kind := 'declined';
      event_subject := 'Booking request declined';
      event_summary := 'Your request was declined. You can look for another available time.';
    WHEN TG_OP = 'UPDATE' AND NEW.status = 'cancelled' AND OLD.status <> 'cancelled' THEN
      event_kind := 'cancelled';
      event_subject := 'Booking cancelled';
      event_summary := CASE
        WHEN NEW.no_show_at IS NOT NULL THEN 'The room was released because nobody checked in.'
        WHEN OLD.status = 'pending' THEN 'Your booking request was withdrawn.'
        ELSE 'Your room reservation has been cancelled.'
      END;
    ELSE
      RETURN NEW;
  END CASE;

  IF NEW.status = 'approved' OR (NEW.status = 'cancelled' AND OLD.status = 'approved') THEN
    SELECT name INTO room_name FROM rooms WHERE slug = NEW.room_slug;
    calendar_attachment := jsonb_build_object(
      'id', NEW.id, 'summary', NEW.purpose, 'location', room_name,
      'start', NEW.starts_at, 'end', NEW.ends_at, 'updatedAt', NEW.calendar_updated_at,
      'sequence', NEW.calendar_sequence, 'status', CASE
        WHEN NEW.status = 'cancelled' THEN 'CANCELLED'
        ELSE 'CONFIRMED'
      END
    );
  END IF;

  PERFORM enqueue_booking_notification(
    NEW.user_id, event_kind, event_subject,
    event_summary || E'\n\n' || NEW.purpose || E'\n'
      || booking_notification_details(NEW.room_slug, NEW.starts_at, NEW.ends_at),
    'booking:' || NEW.id || ':' || NEW.calendar_sequence || ':' || event_kind, NEW.id, calendar_attachment
  );
  RETURN NEW;
END;
$$;

CREATE TRIGGER notify_booking_changes AFTER INSERT OR UPDATE ON bookings
  FOR EACH ROW EXECUTE FUNCTION notify_member_of_booking_change();

CREATE FUNCTION notify_member_of_alternative() RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  requested_by text;
  booking_purpose text;
BEGIN
  SELECT user_id, purpose INTO requested_by, booking_purpose FROM bookings WHERE id = NEW.booking_id;
  PERFORM enqueue_booking_notification(
    requested_by, 'alternative-proposed', 'An alternative room or time is available',
    'Review the proposed booking and accept it if it works for you.' || E'\n\n' || booking_purpose || E'\n'
      || booking_notification_details(NEW.room_slug, NEW.starts_at, NEW.ends_at),
    'alternative:' || NEW.id || ':proposed', NEW.booking_id
  );
  RETURN NEW;
END;
$$;

CREATE TRIGGER notify_booking_alternative AFTER INSERT ON booking_alternatives
  FOR EACH ROW WHEN (NEW.status = 'proposed') EXECUTE FUNCTION notify_member_of_alternative();
