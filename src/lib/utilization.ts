import { db } from "./database";
import { workspace } from "./workspace";

export type RoomUtilization = {
  slug: string;
  name: string;
  bookableMinutes: number;
  reservedMinutes: number;
  usedMinutes: number;
  checkIns: number;
  noShows: number;
};

export async function roomUtilization(from: string, until: string) {
  const result = await db.query<RoomUtilization>(
    `WITH working_days AS (
       SELECT (day::date + time '09:00') AT TIME ZONE $3 AS opens,
              (day::date + time '18:00') AT TIME ZONE $3 AS closes
       FROM generate_series($1::date::timestamp, ($2::date - 1)::timestamp, interval '1 day') day
       WHERE extract(isodow FROM day) < 6
     ), closed_minutes AS (
       SELECT c.room_slug, SUM(EXTRACT(EPOCH FROM (
         LEAST(c.ends_at, COALESCE(c.released_at, c.ends_at), d.closes)
         - GREATEST(c.starts_at, d.opens)
       )) / 60) AS minutes
       FROM room_closures c
       JOIN working_days d
         ON LEAST(c.ends_at, COALESCE(c.released_at, c.ends_at)) > d.opens
        AND c.starts_at < d.closes
       WHERE c.released_at IS NULL OR c.released_at > c.starts_at
       GROUP BY c.room_slug
     ), booking_totals AS (
       SELECT b.room_slug,
         SUM(GREATEST(0, EXTRACT(EPOCH FROM (LEAST(b.ends_at, COALESCE(b.no_show_at, b.ends_at), d.closes)
             - GREATEST(b.starts_at, d.opens))) / 60)) AS reserved,
         SUM(GREATEST(0, EXTRACT(EPOCH FROM (LEAST(b.ends_at, COALESCE(b.checked_out_at, b.ends_at), d.closes)
             - GREATEST(b.starts_at, b.checked_in_at, d.opens))) / 60))
           FILTER (WHERE b.checked_in_at IS NOT NULL) AS used,
         COUNT(*) FILTER (WHERE b.checked_in_at IS NOT NULL)::int AS check_ins,
         COUNT(*) FILTER (WHERE b.no_show_at IS NOT NULL)::int AS no_shows
       FROM bookings b
       JOIN working_days d ON b.starts_at >= d.opens AND b.starts_at < d.closes
       WHERE b.status = 'approved' OR b.no_show_at IS NOT NULL OR b.checked_in_at IS NOT NULL
       GROUP BY b.room_slug
     )
     SELECT r.slug, r.name,
       GREATEST(0, (SELECT COUNT(*) * 540 FROM working_days) - COALESCE(c.minutes, 0))::int AS "bookableMinutes",
       COALESCE(b.reserved, 0)::int AS "reservedMinutes",
       COALESCE(b.used, 0)::int AS "usedMinutes",
       COALESCE(b.check_ins, 0) AS "checkIns", COALESCE(b.no_shows, 0) AS "noShows"
     FROM rooms r
     LEFT JOIN closed_minutes c ON c.room_slug = r.slug
     LEFT JOIN booking_totals b ON b.room_slug = r.slug
     ORDER BY r.name`,
    [from, until, workspace.timeZone],
  );
  return result.rows;
}
