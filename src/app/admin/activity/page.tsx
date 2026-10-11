import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/lib/member";
import { workspaceActivity } from "@/lib/operations";
import { bookingDate, bookingHours, bookingTime } from "@/lib/schedule";

export const metadata: Metadata = { title: "Activity" };

export default async function ActivityPage() {
  await requireAdmin("/admin/activity");
  const entries = await workspaceActivity();

  return (
    <main id="main" className="container content-page">
      <div className="page-heading">
        <h1>Activity</h1>
        <Link className="button secondary" href="/admin">Review requests</Link>
      </div>
      <section className="paper" aria-labelledby="recent-activity">
        <div className="panel-title"><h2 id="recent-activity">Recent booking and room changes</h2></div>
        {entries.length ? (
          <ul className="booking-list">
            {entries.map((entry) => (
              <li className="booking-row" key={entry.key}>
                <div className="booking-row-body">
                  <div className="booking-row-title"><h3>{entry.label}</h3><span className="status activity-event">{entry.event}</span></div>
                  <p className="booking-member">{entry.room} · {bookingDate(entry.start)} · {bookingHours(entry.start, entry.end)}</p>
                </div>
                <p className="booking-member">{entry.actor ?? "Workspace system"} · {bookingDate(entry.at)} · {bookingTime(entry.at)}</p>
              </li>
            ))}
          </ul>
        ) : <p className="empty-state">No booking or room changes recorded yet.</p>}
      </section>
    </main>
  );
}
