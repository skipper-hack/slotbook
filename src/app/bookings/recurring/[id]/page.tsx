import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { EditOccurrenceForm } from "@/components/rebooking-forms";
import styles from "@/components/rebooking.module.css";
import { listRooms } from "@/lib/bookings";
import { requireBookingMember } from "@/lib/member";
import { memberOccurrence } from "@/lib/recurring";
import { bookingHours, durations, workspaceDate } from "@/lib/schedule";
import { workspace } from "@/lib/workspace";

export const metadata: Metadata = { title: "Edit occurrence" };

export default async function EditOccurrence({ params }: { params: Promise<{ id: string }> }) {
  const [member, { id }] = await Promise.all([requireBookingMember("/bookings/recurring"), params]);
  if (!z.uuid().safeParse(id).success) notFound();

  const [occurrence, rooms] = await Promise.all([memberOccurrence(id, member.id), listRooms()]);
  if (!occurrence) notFound();

  const duration = durations.find((value) => occurrence.end.getTime() - occurrence.start.getTime() === value * 60_000);
  if (!duration) notFound();
  const today = workspaceDate();

  return (
    <main id="main" className="container content-page">
      <div className="page-heading">
        <div><h1>Edit occurrence</h1><p>{workspace.timeZoneLabel}</p></div>
        <Link href="/bookings/recurring" className="button secondary">Recurring requests</Link>
      </div>
      <section className={`paper ${styles.formPanel}`} aria-labelledby="occurrence-purpose">
        <h2 id="occurrence-purpose">{occurrence.purpose}</h2>
        <p className="booking-member">Changes apply to this occurrence in the series.</p>
        <EditOccurrenceForm
          id={id}
          rooms={rooms}
          current={{
            room: occurrence.roomSlug,
            date: workspaceDate(occurrence.start).toString(),
            time: bookingHours(occurrence.start, occurrence.end).split("–", 1)[0],
            duration,
          }}
          min={today.toString()}
          max={today.add({ days: 29 }).toString()}
        />
      </section>
    </main>
  );
}
