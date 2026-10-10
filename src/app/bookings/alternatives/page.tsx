import type { Metadata } from "next";
import Link from "next/link";
import { AlternativeAnswerForm } from "@/components/rebooking-forms";
import { requireBookingMember } from "@/lib/member";
import { listMemberAlternatives } from "@/lib/rebooking";
import { bookingDate, bookingHours } from "@/lib/schedule";

export const metadata: Metadata = { title: "Booking alternatives" };

export default async function BookingAlternatives({ searchParams }: {
  searchParams: Promise<{ notice?: string }>;
}) {
  const [member, query] = await Promise.all([requireBookingMember("/bookings/alternatives"), searchParams]);
  const offers = await listMemberAlternatives(member.id);
  const message = query.notice === "accepted" ? "The alternative room is booked."
    : query.notice === "declined" ? "The offer was declined. Your original request is still open."
    : "";
  const labels = {
    proposed: "Awaiting response",
    accepted: "Accepted",
    declined: "Declined",
    superseded: "Replaced",
    closed: "Closed",
  };

  return (
    <main id="main" className="container content-page">
      <div className="page-heading">
        <h1>Booking alternatives</h1>
        <Link href="/bookings" className="button secondary">My bookings</Link>
      </div>
      {message && <p className="notice success" role="status">{message}</p>}
      <section className="paper listings" aria-labelledby="room-offers">
        <div className="panel-title"><h2 id="room-offers">Room offers</h2></div>
        {offers.length ? (
          <ul className="booking-list">
            {offers.map((offer) => (
              <li className="booking-row" key={offer.id}>
                <div className="booking-row-body">
                  <div className="booking-row-title">
                    <h3>{offer.purpose}</h3>
                    <span className="status" data-status={offer.status === "proposed" ? "pending" : offer.status === "accepted" ? "approved" : offer.status}>{labels[offer.status]}</span>
                  </div>
                  <p className="booking-member">Original request: {offer.originalRoom} · {bookingDate(offer.originalStart)} · {bookingHours(offer.originalStart, offer.originalEnd)}</p>
                  <p className="booking-member">Alternative: {offer.room} · {bookingDate(offer.start)} · {bookingHours(offer.start, offer.end)}</p>
                </div>
                {offer.status === "proposed" && <AlternativeAnswerForm id={offer.id} />}
              </li>
            ))}
          </ul>
        ) : <p className="empty-state">No alternatives have been offered.</p>}
      </section>
    </main>
  );
}
