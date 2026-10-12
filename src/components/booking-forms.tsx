"use client";

import { ArrowRight, Check } from "lucide-react";
import { useActionState } from "react";
import { reviewRequest, submitRequest, withdrawRequest } from "@/app/actions";

export function RequestForm({ room, date, time, duration }: {
  room: string;
  date: string;
  time: string;
  duration: number;
}) {
  const [state, action, pending] = useActionState(submitRequest, {});

  return (
    <form action={action} className="stack-form request-form">
      <input type="hidden" name="room" value={room} />
      <input type="hidden" name="date" value={date} />
      <input type="hidden" name="time" value={time} />
      <input type="hidden" name="duration" value={duration} />
      <label>
        What is the room for?
        <input name="purpose" placeholder="e.g. Weekly project check-in" maxLength={120} required />
      </label>
      {state.error && <p className="notice error" role="alert">{state.error}</p>}
      <button className="button primary" disabled={pending}>
        {pending ? "Sending request…" : "Send booking request"} <ArrowRight size={17} aria-hidden="true" />
      </button>
    </form>
  );
}

export function CancelForm({ id, status }: { id: string; status: "pending" | "approved" }) {
  const [state, action, pending] = useActionState(withdrawRequest, {});

  return (
    <form action={action} className="row-form">
      <input type="hidden" name="id" value={id} />
      <button className="button secondary small" disabled={pending}>
        {pending ? "Cancelling…" : status === "pending" ? "Withdraw request" : "Cancel booking"}
      </button>
      {state.error && <p className="notice error" role="alert">{state.error}</p>}
    </form>
  );
}

export function ReviewForm({ id, conflict }: { id: string; conflict: boolean }) {
  const [state, action, pending] = useActionState(reviewRequest, {});
  const conflictLabel = `conflict-${id}`;

  return (
    <form action={action} className="row-form">
      <input type="hidden" name="id" value={id} />
      {conflict && <p className="review-conflict" id={conflictLabel}>Overlaps a booking or room closure</p>}
      <div className="review-buttons">
        <button className="button secondary small" name="decision" value="declined" disabled={pending}>
          Decline
        </button>
        <button
          className="button primary small"
          name="decision"
          value="approved"
          disabled={pending || conflict}
          aria-describedby={conflict ? conflictLabel : undefined}
        >
          <Check size={16} aria-hidden="true" /> Approve
        </button>
      </div>
      {pending && <p role="status">Saving decision…</p>}
      {state.error && <p className="notice error" role="alert">{state.error}</p>}
    </form>
  );
}
