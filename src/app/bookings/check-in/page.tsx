import type { Metadata } from "next";
import Link from "next/link";
import { attendanceWindow, memberAttendance } from "@/lib/attendance";
import { requireBookingMember } from "@/lib/member";
import { bookingDate, bookingHours } from "@/lib/schedule";
import { recordAttendance } from "../attendance-actions";

export const metadata: Metadata = { title: "Check in" };

const notices: Record<string, string> = {
  in: "You’re checked in.",
  out: "You’re checked out.",
  unavailable: "This booking can’t be checked in or out right now.",
};

export default async function CheckInPage({ searchParams }: {
  searchParams: Promise<{ notice?: string }>;
}) {
  const [member, query] = await Promise.all([requireBookingMember("/bookings/check-in"), searchParams]);
  const bookings = await memberAttendance(member.id);
  const now = new Date();
  const notice = query.notice && Object.hasOwn(notices, query.notice) ? notices[query.notice] : undefined;

  return (
    <main id="main" className="container content-page">
      <div className="page-heading">
        <h1>Check in</h1>
        <Link className="button secondary" href="/bookings">My bookings</Link>
      </div>
      {notice && <p className={`notice ${query.notice === "unavailable" ? "error" : "success"}`} role="status">{notice}</p>}
      <section className="paper listings" aria-labelledby="attendance-title">
        <div className="panel-title">
          <h2 id="attendance-title">Room attendance</h2>
          <p>Check in from {attendanceWindow.early} minutes before to {attendanceWindow.late} minutes after your start time.</p>
        </div>
        {bookings.length ? (
          <ul className="booking-list">
            {bookings.map((booking) => {
              const awaiting = !booking.checkedInAt && !booking.noShowAt;
              const canCheckIn = awaiting && now >= booking.checkInOpensAt && now < booking.checkInClosesAt;
              const canCheckOut = booking.checkedInAt && !booking.checkedOutAt && now >= booking.startsAt && now < booking.endsAt;
              const label = booking.noShowAt ? "Released: no check-in"
                : booking.checkedOutAt ? "Checked out"
                : booking.checkedInAt ? "Checked in"
                : now < booking.checkInOpensAt ? "Check-in opens later"
                : canCheckIn ? "Ready to check in" : "Check-in window closed";
              return (
                <li className="booking-row" key={booking.id}>
                  <div className="booking-row-body">
                    <div className="booking-row-title">
                      <h3>{booking.purpose}</h3>
                    </div>
                    <div className="booking-metadata">
                      <span>{booking.room}</span>
                      <span>{bookingDate(booking.startsAt)}</span>
                      <span>{bookingHours(booking.startsAt, booking.endsAt)}</span>
                    </div>
                    <p className="booking-member">{label}</p>
                  </div>
                  {(canCheckIn || canCheckOut) && (
                    <form action={recordAttendance}>
                      <input type="hidden" name="id" value={booking.id} />
                      <button className="button primary small" name="direction" value={canCheckIn ? "in" : "out"}>
                        {canCheckIn ? "Check in" : "Check out"}
                      </button>
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="empty-state">Your approved bookings will appear here.</p>
        )}
      </section>
    </main>
  );
}
