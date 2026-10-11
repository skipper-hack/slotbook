import { db } from "./database";

export const attendanceWindow = { early: 10, late: 10 };

export type AttendanceBooking = {
  id: string;
  room: string;
  purpose: string;
  startsAt: Date;
  endsAt: Date;
  checkInOpensAt: Date;
  checkInClosesAt: Date;
  checkedInAt: Date | null;
  checkedOutAt: Date | null;
  noShowAt: Date | null;
};

export async function memberAttendance(user: string) {
  const result = await db.query<AttendanceBooking>(
    `SELECT b.id, r.name AS room, b.purpose, b.starts_at AS "startsAt", b.ends_at AS "endsAt",
       b.starts_at - ($2 * interval '1 minute') AS "checkInOpensAt",
       b.starts_at + ($3 * interval '1 minute') AS "checkInClosesAt",
       b.checked_in_at AS "checkedInAt", b.checked_out_at AS "checkedOutAt", b.no_show_at AS "noShowAt"
     FROM bookings b
     JOIN rooms r ON r.slug = b.room_slug
     WHERE b.user_id = $1 AND b.attendance_required
       AND ((b.status = 'approved' AND b.ends_at > now()) OR b.no_show_at > now() - interval '7 days')
     ORDER BY (b.no_show_at IS NOT NULL), b.starts_at
     LIMIT 30`,
    [user, attendanceWindow.early, attendanceWindow.late],
  );
  return result.rows;
}

export async function checkInBooking(id: string, user: string) {
  const result = await db.query(
    `WITH attended AS (
       UPDATE bookings
       SET checked_in_at = now()
       WHERE id = $1 AND user_id = $2 AND status = 'approved' AND attendance_required
         AND checked_in_at IS NULL AND ends_at > now()
         AND now() >= starts_at - ($3 * interval '1 minute')
         AND now() < starts_at + ($4 * interval '1 minute')
       RETURNING id, user_id, room_slug, starts_at, ends_at
     )
     INSERT INTO booking_activity (booking_id, actor_id, event, room_slug, starts_at, ends_at)
     SELECT id, user_id, 'checked in', room_slug, starts_at, ends_at FROM attended`,
    [id, user, attendanceWindow.early, attendanceWindow.late],
  );
  return result.rowCount === 1;
}

export async function checkOutBooking(id: string, user: string) {
  const result = await db.query(
    `WITH attended AS (
       UPDATE bookings
       SET checked_out_at = now()
       WHERE id = $1 AND user_id = $2 AND status = 'approved'
         AND checked_in_at IS NOT NULL AND checked_out_at IS NULL
         AND starts_at <= now() AND ends_at > now()
       RETURNING id, user_id, room_slug, starts_at, ends_at
     )
     INSERT INTO booking_activity (booking_id, actor_id, event, room_slug, starts_at, ends_at)
     SELECT id, user_id, 'checked out', room_slug, starts_at, ends_at FROM attended`,
    [id, user],
  );
  return result.rowCount === 1;
}
