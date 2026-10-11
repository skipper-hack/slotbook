import { attendanceWindow } from "./attendance";
import { db } from "./database";
import { bookingDate, bookingHours } from "./schedule";
import { workspace } from "./workspace";

const clock = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit", minute: "2-digit", timeZone: workspace.timeZone,
});

type IssuedOffer = {
  id: string;
  user: string;
  room: string;
  start: Date;
  end: Date;
  expiresAt: Date;
};

export async function runAttendanceJobs(room?: string) {
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const lock = await client.query<{ acquired: boolean }>(
      "SELECT pg_try_advisory_xact_lock(79042140) AS acquired",
    );
    if (!lock.rows[0].acquired) {
      await client.query("COMMIT");
      return { released: 0, expired: 0, offered: 0, skipped: true };
    }

    const released = await client.query(
      `UPDATE bookings
       SET status = 'cancelled', no_show_at = now()
       WHERE status = 'approved' AND attendance_required AND checked_in_at IS NULL
         AND starts_at + ($1 * interval '1 minute') <= now()
         AND ($2::text IS NULL OR room_slug = $2)`,
      [attendanceWindow.late, room ?? null],
    );

    const expired = await client.query(
      `UPDATE booking_waitlist SET status = 'expired'
       WHERE ($1::text IS NULL OR room_slug = $1)
         AND ((status = 'offered' AND offer_expires_at <= now())
           OR (status = 'waiting' AND starts_at <= now()
             AND ends_at < date_bin(interval '30 minutes', now(), '2000-01-01 UTC'::timestamptz) + interval '1 hour'))`,
      [room ?? null],
    );

    // Each run offers the oldest available request per room. Overlapping live offers
    // are excluded even when members are waiting for different durations.
    const offered = await client.query<IssuedOffer>(
      `WITH candidates AS (
         SELECT w.id, w.room_slug, w.created_at, w.ends_at,
           CASE WHEN w.starts_at > now() THEN w.starts_at
             ELSE date_bin(interval '30 minutes', now(), '2000-01-01 UTC'::timestamptz) + interval '30 minutes'
           END AS offer_start
         FROM booking_waitlist w
         WHERE w.status = 'waiting' AND ($1::text IS NULL OR w.room_slug = $1)
       ), ready AS (
         SELECT DISTINCT ON (w.room_slug) w.id, w.offer_start, w.ends_at, r.name AS room
         FROM candidates w
         JOIN rooms r ON r.slug = w.room_slug
         WHERE w.ends_at >= w.offer_start + interval '30 minutes'
           AND NOT EXISTS (
             SELECT 1 FROM room_occupancy held
             WHERE held.room_slug = w.room_slug
               AND tstzrange(held.starts_at, held.ends_at, '[)')
                   && tstzrange(w.offer_start, w.ends_at, '[)')
           )
           AND NOT EXISTS (
             SELECT 1 FROM booking_waitlist live_offer
             WHERE live_offer.room_slug = w.room_slug AND live_offer.status = 'offered'
               AND tstzrange(live_offer.offer_starts_at, live_offer.offer_ends_at, '[)')
                   && tstzrange(w.offer_start, w.ends_at, '[)')
           )
         ORDER BY w.room_slug, w.created_at, w.id
       )
       UPDATE booking_waitlist w
       SET status = 'offered', offered_at = now(), offer_starts_at = ready.offer_start,
         offer_ends_at = ready.ends_at,
         offer_expires_at = LEAST(now() + interval '10 minutes', ready.offer_start)
       FROM ready WHERE w.id = ready.id AND w.status = 'waiting'
       RETURNING w.id, w.user_id AS "user", ready.room, w.offer_starts_at AS start,
         w.offer_ends_at AS end, w.offer_expires_at AS "expiresAt"`,
      [room ?? null],
    );

    for (const offer of offered.rows) {
      await client.query("SELECT enqueue_booking_notification($1, $2, $3, $4, $5)", [
        offer.user,
        "waitlist-offered",
        `A time opened up for ${offer.room}`,
        `${offer.room} is available on ${bookingDate(offer.start)} at ${bookingHours(offer.start, offer.end)}. Open My bookings → Waitlist to accept your offer before ${bookingDate(offer.expiresAt)} at ${clock.format(offer.expiresAt)} (Bucharest time).`,
        `waitlist:${offer.id}:offered`,
      ]);
    }

    await client.query("COMMIT");
    return { released: released.rowCount ?? 0, expired: expired.rowCount ?? 0, offered: offered.rowCount ?? 0 };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
