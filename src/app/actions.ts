"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { cancelRequest, createRequest, decideRequest } from "@/lib/bookings";
import { requireAdmin, requireBookingMember } from "@/lib/member";
import { durations, parseDate, requestInterval } from "@/lib/schedule";

export type FormState = { error?: string };

const requestData = z.object({
  room: z.string().regex(/^[a-z0-9-]{1,60}$/),
  date: z.string(),
  time: z.string(),
  duration: z.literal(durations),
  purpose: z.string().trim().min(1).max(120),
});

function refreshBookingPages() {
  revalidatePath("/");
  revalidatePath("/bookings");
  revalidatePath("/admin");
  revalidatePath("/admin/calendar");
  revalidatePath("/admin/activity");
}

export async function submitRequest(_previous: FormState, data: FormData): Promise<FormState> {
  const member = await requireBookingMember("/");
  const parsed = requestData.safeParse({
    room: data.get("room"),
    date: data.get("date"),
    time: data.get("time"),
    duration: Number(data.get("duration")),
    purpose: data.get("purpose"),
  });

  if (!parsed.success) {
    return { error: "Choose a room and time, and enter a purpose of 1–120 characters." };
  }

  const { room, date, time, duration, purpose } = parsed.data;
  const day = parseDate(date);
  const interval = day && requestInterval(room, day, time, duration);
  if (!interval) return { error: "This time is no longer available. Choose another slot." };

  const id = await createRequest({ user: member.id, room, purpose, ...interval });
  if (!id) return { error: "This time is unavailable or you already requested it. Check My bookings or choose another time." };

  refreshBookingPages();
  redirect("/bookings?notice=requested");
}

export async function withdrawRequest(_previous: FormState, data: FormData): Promise<FormState> {
  const member = await requireBookingMember("/bookings");
  const id = z.uuid().safeParse(data.get("id"));
  if (!id.success || !(await cancelRequest(id.data, member.id))) {
    return { error: "This booking can no longer be cancelled." };
  }

  refreshBookingPages();
  redirect("/bookings?notice=cancelled");
}

export async function reviewRequest(_previous: FormState, data: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const id = z.uuid().safeParse(data.get("id"));
  const decision = z.enum(["approved", "declined"]).safeParse(data.get("decision"));
  if (!id.success || !decision.success) return { error: "Choose a valid decision." };

  const result = await decideRequest(id.data, admin.id, decision.data);
  if (result === "overlap") {
    return { error: "This time overlaps a booking or room closure. Suggest another time or decline the request." };
  }
  if (result === "unavailable") return { error: "This request is no longer awaiting a decision." };

  refreshBookingPages();
  redirect(`/admin?notice=${decision.data}`);
}
