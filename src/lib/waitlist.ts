import { db } from "./database";
import { durations, parseDate, requestInterval } from "./schedule";

type WaitingStatus = "waiting" | "offered" | "booked" | "expired" | "withdrawn";

export type WaitlistEntry = {
  id: string;
  room: string;
  purpose: string;
  status: WaitingStatus;
  start: Date;
  end: Date;
  offerStart: Date | null;
  offerEnd: Date | null;
  expiresAt: Date | null;
};

export function waitlistInterval(room: string, date: string, time: string, duration: string) {
  const day = parseDate(date);
  const minutes = durations.find((value) => String(value) === duration);
  return day && minutes ? requestInterval(room, day, time, minutes) : null;
}

export async function memberWaitlist(user: string) {
  const result = await db.query<WaitlistEntry>(
    `SELECT w.id, r.name AS room, w.purpose, w.starts_at AS start, w.ends_at AS end, w.status,
       w.offer_starts_at AS "offerStart", w.offer_ends_at AS "offerEnd", w.offer_expires_at AS "expiresAt"
     FROM booking_waitlist w
     JOIN rooms r ON r.slug = w.room_slug
     WHERE w.user_id = $1
     ORDER BY CASE w.status WHEN 'offered' THEN 0 WHEN 'waiting' THEN 1 ELSE 2 END, w.created_at DESC
     LIMIT 30`,
    [user],
  );
  return result.rows;
}

export async function joinWaitlist({ user, room, purpose, start, end }: {
  user: string;
  room: string;
  purpose: string;
  start: Date;
  end: Date;
}) {
  const result = await db.query<{ id: string }>(
    `INSERT INTO booking_waitlist (user_id, room_slug, purpose, starts_at, ends_at)
     SELECT $1, r.slug, $3, $4, $5
     FROM rooms r
     WHERE r.slug = $2 AND $4::timestamptz > now()
       AND (
         EXISTS (
           SELECT 1 FROM room_occupancy held
           WHERE held.room_slug = r.slug
             AND tstzrange(held.starts_at, held.ends_at, '[)') && tstzrange($4, $5, '[)')
         ) OR EXISTS (
           SELECT 1 FROM booking_waitlist queued
           WHERE queued.room_slug = r.slug
             AND (queued.status = 'waiting' OR (queued.status = 'offered' AND queued.offer_expires_at > now()))
             AND tstzrange(queued.starts_at, queued.ends_at, '[)') && tstzrange($4, $5, '[)')
         )
       )
       AND NOT EXISTS (
         SELECT 1 FROM bookings owned
         WHERE owned.room_slug = r.slug AND owned.user_id = $1 AND owned.status = 'approved'
           AND tstzrange(owned.starts_at, owned.ends_at, '[)') && tstzrange($4, $5, '[)')
       )
     ON CONFLICT (user_id, room_slug, starts_at, ends_at)
       WHERE status IN ('waiting', 'offered') DO NOTHING
     RETURNING id`,
    [user, room, purpose, start, end],
  );
  return result.rows[0]?.id;
}

export async function withdrawWaitlist(id: string, user: string) {
  const result = await db.query(
    `UPDATE booking_waitlist SET status = 'withdrawn'
     WHERE id = $1 AND user_id = $2 AND status IN ('waiting', 'offered')`,
    [id, user],
  );
  return result.rowCount === 1;
}

export async function acceptWaitlistOffer(id: string, user: string) {
  try {
    const result = await db.query<{ booking_id: string }>(
      `WITH offer AS (
         SELECT id, room_slug, purpose, offer_starts_at, offer_ends_at
         FROM booking_waitlist
         WHERE id = $1 AND user_id = $2 AND status = 'offered'
           AND offer_expires_at > now() AND offer_starts_at > now()
         FOR UPDATE
       ), booked AS (
         INSERT INTO bookings (user_id, room_slug, purpose, starts_at, ends_at, status, decided_at)
         SELECT $2, room_slug, purpose, offer_starts_at, offer_ends_at, 'approved', now()
         FROM offer
         RETURNING id, user_id, room_slug, starts_at, ends_at
       ), activity AS (
         INSERT INTO booking_activity (booking_id, actor_id, event, room_slug, starts_at, ends_at)
         SELECT id, user_id, 'waitlist accepted', room_slug, starts_at, ends_at FROM booked
         RETURNING booking_id
       )
       UPDATE booking_waitlist w
       SET status = 'booked', booking_id = activity.booking_id
       FROM offer, activity WHERE w.id = offer.id
       RETURNING w.booking_id`,
      [id, user],
    );
    return result.rows[0] ? "booked" : "unavailable";
  } catch (error) {
    if (
      typeof error === "object" && error !== null && "code" in error && error.code === "23P01" &&
      "constraint" in error && (error.constraint === "no_approved_overlap" || error.constraint === "no_room_occupancy_overlap")
    ) {
      return "overlap";
    }
    throw error;
  }
}
