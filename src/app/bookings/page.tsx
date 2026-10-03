import type { Metadata } from "next";
import { ArrowRight, CalendarDays, CircleCheck } from "lucide-react";
import Link from "next/link";
import { CancelForm } from "@/components/booking-forms";
import { BookingRow } from "@/components/booking-list";
import { memberBookings } from "@/lib/bookings";
import { requireMember } from "@/lib/member";

export const metadata: Metadata = { title: "My bookings" };

export default async function BookingsPage({ searchParams }: {
  searchParams: Promise<{ notice?: string }>;
}) {
  const [member, query] = await Promise.all([requireMember("/bookings"), searchParams]);
  const bookings = await memberBookings(member.id);
  const message = query.notice === "requested" ? "Request sent. Check here for the workspace team’s decision."
    : query.notice === "cancelled" ? "Your request or booking has been cancelled."
    : "";
  const now = new Date();

  return (
    <main id="main" className="container content-page">
      <div className="page-heading">
        <div>
          <h1>My bookings</h1>
          <p>Track your room requests and confirmed reservations.</p>
        </div>
        <Link className="button primary" href="/">Find a room <ArrowRight size={17} aria-hidden="true" /></Link>
      </div>
      {message && <p className="notice success" role="status"><CircleCheck size={18} aria-hidden="true" /> {message}</p>}
      <section className="paper listings" aria-labelledby="requests-heading">
        <div className="panel-title"><h2 id="requests-heading"><CalendarDays size={19} aria-hidden="true" /> Booking history</h2></div>
        {bookings.length ? (
          <ul className="booking-list">
            {bookings.map((booking) => (
              <BookingRow key={booking.id} booking={booking}>
                {booking.start > now && (booking.status === "pending" || booking.status === "approved") && (
                  <CancelForm id={booking.id} status={booking.status} />
                )}
              </BookingRow>
            ))}
          </ul>
        ) : (
          <div className="empty-state">
            <h3>No bookings yet</h3>
            <p>Choose a room and send a request to start a booking.</p>
          </div>
        )}
      </section>
    </main>
  );
}
