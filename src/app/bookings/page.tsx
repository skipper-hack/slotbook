import type { Metadata } from "next";
import Link from "next/link";
import { CancelForm } from "@/components/booking-forms";
import { BookingRow } from "@/components/booking-list";
import { memberBookings } from "@/lib/bookings";
import { requireBookingMember } from "@/lib/member";

export const metadata: Metadata = { title: "My bookings" };

export default async function BookingsPage({ searchParams }: {
  searchParams: Promise<{ notice?: string }>;
}) {
  const [member, query] = await Promise.all([requireBookingMember("/bookings"), searchParams]);
  const bookings = await memberBookings(member.id);
  const message = query.notice === "requested" ? "Request sent for approval."
    : query.notice === "cancelled" ? "Booking cancelled."
    : "";
  const now = new Date();

  return (
    <main id="main" className="container content-page">
      <div className="page-heading">
        <h1>My bookings</h1>
        <Link className="button primary" href="/">Book a room</Link>
      </div>
      <nav className="workspace-links" aria-label="Booking tools">
        <Link href="/bookings/check-in">Check-in</Link>
        <Link href="/bookings/alternatives">Alternatives</Link>
        <Link href="/bookings/recurring">Recurring requests</Link>
        <Link href="/bookings/waitlist">Waitlist</Link>
        <Link href="/bookings/notifications">Notifications</Link>
      </nav>
      {message && <p className="notice success" role="status">{message}</p>}
      <section className="paper listings" aria-labelledby="requests-heading">
        <div className="panel-title"><h2 id="requests-heading">Booking history</h2></div>
        {bookings.length ? (
          <ul className="booking-list">
            {bookings.map((booking) => (
              <BookingRow key={booking.id} booking={booking} activity={booking.noShow ? "Released after missed check-in." : undefined}>
                <div className="booking-row-links">
                  {booking.hasCalendar && <a href={`/bookings/${booking.id}/calendar`}>Calendar invite</a>}
                  {booking.start > now && (booking.status === "pending" || booking.status === "approved") && (
                    <CancelForm id={booking.id} status={booking.status} />
                  )}
                </div>
              </BookingRow>
            ))}
          </ul>
        ) : (
          <p className="empty-state">No bookings yet.</p>
        )}
      </section>
    </main>
  );
}
