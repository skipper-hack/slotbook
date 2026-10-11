import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/lib/member";
import { workspaceDate } from "@/lib/schedule";
import { roomUtilization } from "@/lib/utilization";
import { workspace } from "@/lib/workspace";

export const metadata: Metadata = { title: "Utilization" };
const periods = [7, 30, 90];

function hours(minutes: number) {
  return `${(minutes / 60).toLocaleString("en-GB", { maximumFractionDigits: 1 })} h`;
}

function utilization(reserved: number, bookable: number) {
  return bookable ? `${Math.round(reserved / bookable * 100)}%` : "—";
}

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ period?: string }> }) {
  const [, query] = await Promise.all([requireAdmin("/admin/reports"), searchParams]);
  const period = periods.find((days) => String(days) === query.period) ?? 30;
  const today = workspaceDate();
  const first = today.subtract({ days: period });
  const last = today.subtract({ days: 1 });
  const rooms = await roomUtilization(first.toString(), today.toString());
  const summary = rooms.reduce((total, room) => ({
    bookable: total.bookable + room.bookableMinutes,
    reserved: total.reserved + room.reservedMinutes,
    used: total.used + room.usedMinutes,
    noShows: total.noShows + room.noShows,
  }), { bookable: 0, reserved: 0, used: 0, noShows: 0 });

  return (
    <main id="main" className="container content-page">
      <div className="page-heading">
        <h1>Room utilization</h1>
        <p>{workspace.timeZoneLabel}</p>
      </div>
      <nav className="view-tabs" aria-label="Report period">
        {periods.map((days) => (
          <Link key={days} href={`/admin/reports?period=${days}`} aria-current={period === days ? "page" : undefined}>
            Last {days} days
          </Link>
        ))}
      </nav>
      <p className="report-dates">
        {first.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric" })}–
        {last.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
      </p>
      <dl className="report-summary">
        <div><dt>Utilization</dt><dd>{utilization(summary.reserved, summary.bookable)}</dd></div>
        <div><dt>Reserved</dt><dd>{hours(summary.reserved)}</dd></div>
        <div><dt>Observed use</dt><dd>{hours(summary.used)}</dd></div>
        <div><dt>No-shows</dt><dd>{summary.noShows}</dd></div>
      </dl>
      <section className="paper" aria-labelledby="room-breakdown">
        <div className="panel-title"><h2 id="room-breakdown">By room</h2></div>
        <div className="table-scroll" tabIndex={0} role="region" aria-label="Room utilization breakdown">
          <table className="report-table">
            <thead>
              <tr><th scope="col">Room</th><th scope="col">Bookable</th><th scope="col">Reserved</th>
                <th scope="col">Observed use</th><th scope="col">Check-ins</th><th scope="col">No-shows</th><th scope="col">Utilization</th>
              </tr>
            </thead>
            <tbody>
              {rooms.map((room) => (
                <tr key={room.slug}>
                  <th scope="row">{room.name}</th>
                  <td>{hours(room.bookableMinutes)}</td>
                  <td>{hours(room.reservedMinutes)}</td>
                  <td>{hours(room.usedMinutes)}</td>
                  <td>{room.checkIns}</td>
                  <td>{room.noShows}</td>
                  <td>{utilization(room.reservedMinutes, room.bookableMinutes)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <p className="report-explainer">Utilization is reserved time divided by opening hours after room closures. Observed use starts at check-in and ends at check-out or the scheduled end, whichever comes first.</p>
    </main>
  );
}
