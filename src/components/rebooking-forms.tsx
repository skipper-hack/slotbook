"use client";

import { useActionState, useState } from "react";
import {
  answerAlternative, editOccurrence, sendAlternative, submitRecurring,
} from "@/app/rebooking-actions";
import type { Room } from "@/lib/bookings";
import type { RecurringCount } from "@/lib/recurring";
import { durations, hourLabel, type Duration } from "@/lib/schedule";
import styles from "./rebooking.module.css";

type Option = { label: string; value: string };
type AlternativeRoom = { room: string; options: Option[] };

export function AlternativeProposalForm({ id, choices, suggested }: {
  id: string;
  choices: AlternativeRoom[];
  suggested: Option;
}) {
  const [state, action, pending] = useActionState(sendAlternative, {});

  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <label className={styles.field}>
        Room and time
        <select name="choice" required defaultValue="">
          <option value="" disabled>Choose an alternative</option>
          <optgroup label="Closest to the requested time">
            <option value={suggested.value}>{suggested.label}</option>
          </optgroup>
          {choices.map(({ room, options }) => {
            const remaining = options.filter(({ value }) => value !== suggested.value);
            return remaining.length > 0 && (
              <optgroup key={room} label={room}>
                {remaining.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
              </optgroup>
            );
          })}
        </select>
      </label>
      {state.error && <p className={`notice error ${styles.notice}`} role="alert">{state.error}</p>}
      <div className={styles.actions}>
        <button className="button primary" disabled={pending}>{pending ? "Sending…" : "Send alternative"}</button>
      </div>
    </form>
  );
}

export function AlternativeAnswerForm({ id }: { id: string }) {
  const [state, action, pending] = useActionState(answerAlternative, {});

  return (
    <form action={action} className="row-form">
      <input type="hidden" name="id" value={id} />
      <div className="review-buttons">
        <button className="button secondary small" name="decision" value="declined" disabled={pending}>Decline</button>
        <button className="button primary small" name="decision" value="accepted" disabled={pending}>Accept</button>
      </div>
      {pending && <p role="status">Saving response…</p>}
      {state.error && <p className="notice error" role="alert">{state.error}</p>}
    </form>
  );
}

type RecurrencePosition = {
  date: string;
  time: string;
  label: string;
  state: "available" | "requested" | "blocked" | "invalid";
};

const states = {
  available: "Available",
  requested: "You already have a pending request for this time",
  blocked: "Unavailable. Choose another date or start time",
  invalid: "Outside the booking window or opening hours",
};

export function RecurringRequestForm({ room, duration, count, purpose, positions, min, max }: {
  room: string;
  duration: Duration;
  count: RecurringCount;
  purpose: string;
  positions: RecurrencePosition[];
  min: string;
  max: string;
}) {
  const [state, action, pending] = useActionState(submitRecurring, {});
  const [meetingPurpose, setMeetingPurpose] = useState(purpose);
  const [times, setTimes] = useState(positions.map(({ date, time }) => ({ date, time })));

  function updateTime(index: number, patch: { date?: string; time?: string }) {
    setTimes((current) => current.map((slot, position) => position === index ? { ...slot, ...patch } : slot));
  }

  return (
    <form action={action}>
      <input type="hidden" name="room" value={room} />
      <input type="hidden" name="duration" value={duration} />
      <input type="hidden" name="count" value={count} />
      <label className={styles.field}>
        Meeting purpose
        <input name="purpose" value={meetingPurpose} onChange={(event) => setMeetingPurpose(event.target.value)} maxLength={120} required />
      </label>
      {positions.map(({ date, time, label, state }, index) => (
        <fieldset className={styles.occurrence} key={date}>
          <legend>{index + 1}. {label}</legend>
          <div className={styles.fields}>
            <label>
              Date
              <input name={`date-${index}`} type="date" value={times[index].date} min={min} max={max} onChange={(event) => updateTime(index, { date: event.target.value })} required />
            </label>
            <label>
              Start time
              <input name={`time-${index}`} type="time" value={times[index].time} min="09:00" max="17:30" step="1800" onChange={(event) => updateTime(index, { time: event.target.value })} required />
            </label>
          </div>
          {times[index].date === date && times[index].time === time
            ? <p data-state={state}>{states[state]}</p>
            : <p>Availability will be checked when you send the request.</p>}
        </fieldset>
      ))}
      {state.error && <p className={`notice error ${styles.notice}`} role="alert">{state.error}</p>}
      <div className={styles.actions}>
        <button className="button primary" disabled={pending}>{pending ? "Sending requests…" : "Request all occurrences"}</button>
      </div>
    </form>
  );
}

const startTimes = Array.from({ length: 18 }, (_, index) => hourLabel(9 * 60 + index * 30));

export function EditOccurrenceForm({ id, rooms, current, min, max }: {
  id: string;
  rooms: Room[];
  current: { room: string; date: string; time: string; duration: Duration };
  min: string;
  max: string;
}) {
  const [state, action, pending] = useActionState(editOccurrence, {});
  const [time, setTime] = useState(current.time);

  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <div className={styles.fields}>
        <label>
          Room
          <select name="room" defaultValue={current.room} required>
            {rooms.map((room) => <option key={room.slug} value={room.slug}>{room.name}</option>)}
          </select>
        </label>
        <label>Date <input name="date" type="date" defaultValue={current.date} min={min} max={max} required /></label>
        <label>
          Start time
          <select name="time" value={time} onChange={(event) => setTime(event.target.value)} required>
            {startTimes.map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
        </label>
        <label>
          Duration
          <select name="duration" defaultValue={current.duration} required>
            {durations.map((duration) => <option key={duration} value={duration}>{duration} min</option>)}
          </select>
        </label>
      </div>
      {state.error && <p className={`notice error ${styles.notice}`} role="alert">{state.error}</p>}
      <div className={styles.actions}>
        <button className="button primary" disabled={pending}>{pending ? "Saving…" : "Save occurrence"}</button>
      </div>
    </form>
  );
}
