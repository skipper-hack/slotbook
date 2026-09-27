import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { AlternativeProposalForm } from "@/components/rebooking-forms";
import styles from "@/components/rebooking.module.css";
import { requireAdmin } from "@/lib/member";
import { equivalentRooms, rebookingSource } from "@/lib/rebooking";
import { bookingDate, bookingHours, dayBounds, durations, openingSlots, parseDate, withinBookingWindow, workspaceDate } from "@/lib/schedule";
import { workspace } from "@/lib/workspace";

export const metadata: Metadata = { title: "Suggest alternative" };

export default async function SuggestAlternative({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ date?: string }>;
}) {
  const [, { id }, query] = await Promise.all([requireAdmin(), params, searchParams]);
  if (!z.uuid().safeParse(id).success) notFound();

  const source = await rebookingSource(id);
  if (!source) notFound();

  const now = new Date();
  const today = workspaceDate(now);
  const originalDay = workspaceDate(source.start);
  const selected = typeof query.date === "string" ? parseDate(query.date) : null;
  const day = selected && withinBookingWindow(selected, now) ? selected : originalDay;
  const duration = durations.find((value) => source.end.getTime() - source.start.getTime() === value * 60_000);
  if (!duration) notFound();

  const sourceTime = bookingHours(source.start, source.end).split("–", 1)[0];
  function minutes(time: string) {
    const [hour, minute] = time.split(":").map(Number);
    return hour * 60 + minute;
  }

  const requestedMinutes = minutes(sourceTime);
  const rooms = await equivalentRooms(source, dayBounds(day));
  const options = rooms.map((room) => ({
    room: room.name,
    options: openingSlots(room.slug, day, duration, room.occupied, now)
      .filter(({ time, available }) => available && (day.toString() !== originalDay.toString() || room.slug !== source.roomSlug || time !== sourceTime))
      .map(({ time }) => ({
        label: `${time} · ${room.name}`,
        value: `${room.slug}|${day.toString()}|${time}`,
        distance: Math.abs(minutes(time) - requestedMinutes),
      })),
  })).filter((room) => room.options.length > 0);
  const [suggested] = options.flatMap((room) => room.options).sort((a, b) => a.distance - b.distance);

  return (
    <main id="main" className="container content-page">
      <div className="page-heading">
        <div><h1>Suggest alternative</h1><p>{workspace.timeZoneLabel}</p></div>
        <Link href="/admin" className="button secondary">Review requests</Link>
      </div>
      <section className={`paper ${styles.formPanel}`} aria-labelledby="original-booking">
        <h2 id="original-booking">{source.purpose}</h2>
        <p className="booking-member">{source.member} requested {source.room} · {bookingDate(source.start)} · {bookingHours(source.start, source.end)}</p>
        <p className="booking-member">Rooms must match the requested capacity, equipment and duration.</p>
        <form action={`/admin/alternatives/${id}`} className={styles.fields}>
          <label>
            Find a different date
            <input name="date" type="date" min={today.toString()} max={today.add({ days: 29 }).toString()} defaultValue={day.toString()} required />
          </label>
          <div><button className="button secondary">Show available times</button></div>
        </form>
      </section>
      <section className={`paper ${styles.formPanel}`} aria-labelledby="available-alternatives">
        <h2 id="available-alternatives">Alternatives for {day.toLocaleString("en-GB", { weekday: "long", day: "numeric", month: "long" })}</h2>
        {suggested
          ? <AlternativeProposalForm id={id} choices={options} suggested={suggested} />
          : <p className="booking-member">No equivalent room is available that day. Try another date.</p>}
      </section>
    </main>
  );
}
