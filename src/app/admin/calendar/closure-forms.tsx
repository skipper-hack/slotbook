"use client";

import { useActionState } from "react";
import { releaseClosure, requestClosure } from "./actions";

export function CloseRoomForm({ rooms, today, lastDay }: {
  rooms: { name: string; slug: string }[];
  today: string;
  lastDay: string;
}) {
  const [state, action, pending] = useActionState(requestClosure, {});

  return (
    <form action={action} className="calendar-closure-form">
      <div className="calendar-fields">
        <label>Room
          <select name="room" required>
            {rooms.map(({ slug, name }) => <option key={slug} value={slug}>{name}</option>)}
          </select>
        </label>
        <label>Date <input name="date" type="date" defaultValue={today} min={today} max={lastDay} required /></label>
        <label>From <input name="start" type="time" min="09:00" max="17:30" step="1800" defaultValue="09:00" required /></label>
        <label>Until <input name="end" type="time" min="09:30" max="18:00" step="1800" defaultValue="18:00" required /></label>
        <label>Reason <input name="reason" maxLength={120} required /></label>
      </div>
      {state.error && <p className="notice error" role="alert">{state.error}</p>}
      {state.notice && <p className="notice success" role="status">{state.notice}</p>}
      <button className="button primary" disabled={pending}>{pending ? "Blocking…" : "Block room"}</button>
    </form>
  );
}

export function ReopenRoomForm({ id, name }: { id: string; name: string }) {
  const [state, action, pending] = useActionState(releaseClosure, {});
  return (
    <form action={action}>
      <input type="hidden" name="closure" value={id} />
      <button className="calendar-reopen" disabled={pending} aria-label={`Reopen ${name}`}>
        {pending ? "Reopening…" : "Reopen"}
      </button>
      {state.error && <p className="notice error" role="alert">{state.error}</p>}
    </form>
  );
}
