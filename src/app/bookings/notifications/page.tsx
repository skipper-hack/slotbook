import type { Metadata } from "next";
import Link from "next/link";
import { requireBookingMember } from "@/lib/member";
import { notificationFeed, notificationPage } from "@/lib/notifications";
import { bookingDate } from "@/lib/schedule";

export const metadata: Metadata = { title: "Notifications" };

export default async function NotificationsPage() {
  const member = await requireBookingMember("/bookings/notifications");
  const notices = await notificationFeed(member.id);

  return (
    <main id="main" className="container content-page">
      <div className="page-heading"><h1>Notifications</h1></div>
      <section className="paper listings" aria-labelledby="latest-notifications">
        <div className="panel-title"><h2 id="latest-notifications">Recent activity</h2></div>
        {notices.length ? (
          <ul className="booking-list">
            {notices.map((notice) => (
              <li className="booking-row" key={notice.id}>
                <div className="booking-row-body">
                  <div className="booking-row-title"><h3>{notice.subject}</h3></div>
                  <p className="booking-member">{bookingDate(notice.createdAt)}</p>
                  <p className="booking-member" style={{ whiteSpace: "pre-line" }}>{notice.body}</p>
                </div>
                {notice.hasCalendar && notice.bookingId ? (
                  <a className="button secondary small" href={`/bookings/${notice.bookingId}/calendar`}>Calendar file</a>
                ) : (
                  <Link className="button secondary small" href={notificationPage(notice.kind)}>View update</Link>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="empty-state">No booking updates yet.</p>
        )}
      </section>
    </main>
  );
}
