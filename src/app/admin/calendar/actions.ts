"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/member";
import { closeRoom, reopenRoom } from "@/lib/operations";
import { closureInterval, parseDate } from "@/lib/schedule";

export type ClosureState = { error?: string; notice?: string };

const closure = z.object({
  room: z.string().regex(/^[a-z0-9-]{1,60}$/),
  date: z.string(),
  start: z.string(),
  end: z.string(),
  reason: z.string().trim().min(1).max(120),
});

function refreshSchedule() {
  revalidatePath("/");
  revalidatePath("/admin");
  revalidatePath("/admin/calendar");
  revalidatePath("/admin/activity");
}

export async function requestClosure(_state: ClosureState, data: FormData): Promise<ClosureState> {
  const admin = await requireAdmin();
  const values = closure.safeParse({
    room: data.get("room"), date: data.get("date"), start: data.get("start"),
    end: data.get("end"), reason: data.get("reason"),
  });
  if (!values.success) return { error: "Select a room and date, choose start and end times, and enter a reason." };

  const day = parseDate(values.data.date);
  const interval = day && closureInterval(day, values.data.start, values.data.end);
  if (!interval) return { error: "Choose a future weekday within 30 days and a half-hour block between 09:00 and 18:00." };

  const status = await closeRoom({ ...interval, room: values.data.room, reason: values.data.reason, admin: admin.id });
  if (status === "overlap") return { error: "An approved booking or another closure overlaps that period." };
  if (status === "unavailable") return { error: "That room or time is unavailable." };

  refreshSchedule();
  return { notice: "Room blocked." };
}

export async function releaseClosure(_state: ClosureState, data: FormData): Promise<ClosureState> {
  const admin = await requireAdmin();
  const id = z.uuid().safeParse(data.get("closure"));
  if (!id.success || !(await reopenRoom(id.data, admin.id))) {
    return { error: "This period can no longer be reopened." };
  }

  refreshSchedule();
  return { notice: "Room reopened." };
}
