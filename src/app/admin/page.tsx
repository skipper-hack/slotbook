import type { Metadata } from "next";
import { ReviewForm } from "@/components/booking-forms";
import { BookingRow } from "@/components/booking-list";
import { reviewQueue } from "@/lib/bookings";
import { requireAdmin } from "@/lib/member";

export const metadata: Metadata = { title: "Review requests" };

export default async function AdminPage({ searchParams }: {
  searchParams: Promise<{ notice?: string }>;
}) {
  const [, query] = await Promise.all([requireAdmin(), searchParams]);
  const requests = await reviewQueue();
  const message = query.notice === "approved" ? "Booking approved."
    : query.notice === "declined" ? "Request declined."
    : "";

  return (
    <main id="main" className="container content-page">
      <div className="page-heading">
        <h1>Review requests</h1>
      </div>
      {message && <p className="notice success" role="status">{message}</p>}
      <section className="paper listings" aria-labelledby="queue-heading">
        <div className="panel-title">
          <h2 id="queue-heading">Pending requests</h2>
          <span>{requests.length} {requests.length === 1 ? "request" : "requests"}</span>
        </div>
        {requests.length ? (
          <ul className="booking-list">
            {requests.map((booking) => (
              <BookingRow key={booking.id} booking={booking} admin>
                <ReviewForm id={booking.id} />
              </BookingRow>
            ))}
          </ul>
        ) : (
          <p className="empty-state">No requests to review.</p>
        )}
      </section>
    </main>
  );
}
