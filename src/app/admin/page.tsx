import type { Metadata } from "next";
import Link from "next/link";
import { ReviewForm } from "@/components/booking-forms";
import { BookingRow } from "@/components/booking-list";
import { recentDecisions, reviewQueue } from "@/lib/bookings";
import { requireAdmin } from "@/lib/member";
import { bookingDate } from "@/lib/schedule";
import { workspace } from "@/lib/workspace";

export const metadata: Metadata = { title: "Review requests" };

export default async function AdminPage({ searchParams }: {
  searchParams: Promise<{ notice?: string; view?: string }>;
}) {
  const [, query] = await Promise.all([requireAdmin(), searchParams]);
  const reviewed = query.view === "reviewed";
  const message = query.notice === "approved" ? "Booking approved."
    : query.notice === "declined" ? "Request declined."
    : query.notice === "alternative" ? "Alternative sent."
    : "";

  const rows = reviewed
    ? (await recentDecisions()).map((booking) => (
        <BookingRow
          key={booking.id}
          booking={booking}
          review="reviewed"
          activity={`${booking.reviewer ? `Reviewed by ${booking.reviewer}` : "Reviewed"} · ${bookingDate(booking.reviewedAt)}`}
        />
      ))
    : (await reviewQueue()).map((booking) => (
        <BookingRow key={booking.id} booking={booking} review="pending">
          <div className="review-row-actions">
            <ReviewForm id={booking.id} conflict={booking.conflict} />
            <Link href={`/admin/alternatives/${booking.id}`} className="text-action">
              {booking.hasAlternative ? "Alternative pending" : "Suggest alternative"}
            </Link>
          </div>
        </BookingRow>
      ));

  return (
    <main id="main" className="container content-page">
      <div className="page-heading">
        <h1>Review requests</h1>
        <p>{workspace.timeZoneLabel}</p>
      </div>
      <nav className="view-tabs" aria-label="Request views">
        <Link href="/admin" aria-current={reviewed ? undefined : "page"}>Pending</Link>
        <Link href="/admin?view=reviewed" aria-current={reviewed ? "page" : undefined}>Reviewed</Link>
        <Link href="/admin/activity">Activity</Link>
      </nav>
      {message && <p className="notice success" role="status">{message}</p>}
      <section className="paper listings" aria-labelledby="queue-heading">
        <div className="panel-title">
          <h2 id="queue-heading">{reviewed ? "Recent decisions" : "Approval queue"}</h2>
          <span>{reviewed && rows.length === 50 ? "Latest 50" : `${rows.length} ${rows.length === 1 ? "request" : "requests"}`}</span>
        </div>
        {rows.length ? (
          <ul className="booking-list">{rows}</ul>
        ) : (
          <p className="empty-state">{reviewed ? "No reviewed requests yet." : "No requests to review."}</p>
        )}
      </section>
    </main>
  );
}
