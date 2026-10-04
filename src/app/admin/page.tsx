import type { Metadata } from "next";
import { CircleCheck, ClipboardList } from "lucide-react";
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
  const message = query.notice === "approved" ? "Booking approved. The time is now reserved."
    : query.notice === "declined" ? "Request declined. The member can see the decision."
    : "";

  return (
    <main id="main" className="container content-page">
      <div className="page-heading">
        <div>
          <h1>Review requests</h1>
          <p>Approve or decline room requests from workspace members.</p>
        </div>
      </div>
      {message && <p className="notice success" role="status"><CircleCheck size={18} aria-hidden="true" /> {message}</p>}
      <section className="paper listings" aria-labelledby="queue-heading">
        <div className="panel-title">
          <h2 id="queue-heading"><ClipboardList size={19} aria-hidden="true" /> Awaiting review</h2>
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
          <div className="empty-state">
            <h3>You’re all caught up</h3>
            <p>New booking requests will appear here.</p>
          </div>
        )}
      </section>
    </main>
  );
}
