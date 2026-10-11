import { z } from "zod";
import { bookingCalendar, type BookingCalendar } from "@/lib/calendar-invite";
import { db } from "@/lib/database";
import { currentMember } from "@/lib/member";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const [member, { id }] = await Promise.all([currentMember(), params]);
  if (!member) return new Response(null, { status: 401 });
  const bookingId = z.uuid().safeParse(id);
  if (!bookingId.success || member.admin) return new Response(null, { status: 404 });

  const result = await db.query<BookingCalendar>(
    `SELECT b.id, b.purpose AS summary, r.name AS location, b.starts_at AS start, b.ends_at AS end,
       b.calendar_updated_at AS "updatedAt", b.calendar_sequence AS sequence,
       CASE b.status WHEN 'cancelled' THEN 'CANCELLED' ELSE 'CONFIRMED' END AS status
     FROM bookings b
     JOIN rooms r ON r.slug = b.room_slug
     WHERE b.id = $1 AND b.user_id = $2 AND
       (b.status = 'approved' OR (b.status = 'cancelled' AND b.decided_at IS NOT NULL))`,
    [bookingId.data, member.id],
  );
  const event = result.rows[0];
  if (!event) return new Response(null, { status: 404 });

  return new Response(bookingCalendar(event), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'attachment; filename="room-booking.ics"',
      "Cache-Control": "private, no-store",
    },
  });
}
