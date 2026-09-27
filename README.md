# Slotbook

A room-booking app for shared workspaces. Members can compare available times and request a room. Workspace coordinators handle approvals and review past decisions. Built with Next.js, TypeScript, PostgreSQL and Better Auth.

### Room finder

The Boardroom has a full schedule on Tuesday and a shorter booking window on Monday. Members can narrow the room list by minimum capacity without losing the selected date or duration.

![Boardroom calendar on Tuesday showing 09:00 to 18:00 opening hours and a selected booking time](docs/room-finder.webp)

![Open minimum capacity dropdown beside the Boardroom's shorter Monday schedule](docs/capacity-filter.webp)

### Administrator panel

![Administrator approval queue with pending requests and a scheduling conflict](docs/admin-review.webp)

## Run locally

Requires Node.js 22.18+ and Docker Compose.

```sh
npm ci
cp .env.example .env.local
openssl rand -hex 32
```

Set `BETTER_AUTH_SECRET` in `.env.local` to the generated value.

```sh
docker compose up -d --wait
npm run db:migrate
npm run dev
```

Open [localhost:3000](http://localhost:3000) and create two accounts. Grant one account access to the [review queue](docs/admin-review.webp) with its registered email.

```sh
npm run db:grant-admin -- reviewer@example.com
```

Use separate browser profiles to request a room as a member and approve it as the reviewer. Reviewers see pending requests and conflicts under **Pending**, with previous decisions under **Reviewed**. Members see decisions under **My bookings**. Cancelling an approved booking before it starts frees the time.

## What to try

| Member | Workspace coordinator |
| --- | --- |
| Filter rooms by capacity, compare their weekday hours and request a time. Preview conflicts before submitting a weekly series, and edit each pending occurrence. | Use the weekly calendar to filter by room, capacity and state. Block rooms for maintenance, and review or reopen blocks. |
| Accept or decline an alternative room or time. A proposal only becomes a booking when the member accepts it and the new interval is still free. | Suggest an equivalent room or another time from the approval queue. Review earlier decisions and the activity log. |
| Check in to an approved booking, record departure, or join the waitlist for a booked time. | Open **Reports** for reserved hours, observed usage and no-shows. The denominator excludes closures. |
| Open **Notifications** and download an iCalendar invitation for a confirmed booking. | The job runner releases no-shows, makes expiring waitlist offers and delivers queued notifications when email is configured. |

A good demo is to submit two overlapping requests, approve one, and send an alternative to the other member. Accept it in a separate member session, then find both reservations in the calendar and their decisions in **Activity**.

## Job runner

Run the following alongside the development server for automatic check-in deadlines, waitlist offers and notification processing:

```sh
npm run jobs:watch
```

On a hosted deployment, schedule `npm run jobs:run` once a minute. Check-in opens 10 minutes before a booking starts and closes 10 minutes after. A missed check-in releases the room. A waitlist offer expires after up to 10 minutes or when its proposed time starts, whichever comes first. The database checks availability again on acceptance.

Notifications default to `SLOTBOOK_EMAIL_PROVIDER=preview` and appear in the member inbox. For optional email delivery, set the provider to `resend` with `RESEND_API_KEY`, a verified `SLOTBOOK_EMAIL_FROM`, and the deployment's `BETTER_AUTH_URL`. Use a production database with the intended recipients: enabling email also enables delivery for eligible queued messages in that database.

## Booking rules

Each room has its own weekday hours in `Europe/Bucharest`. Members can request 30, 60 or 90 minutes within those hours, up to 30 days ahead. Pending requests leave the time available.

[PostgreSQL](db/migrations/004_workspace_operations.sql) uses a shared occupancy constraint for approved bookings and closures. Half-open intervals allow back-to-back bookings. When two writes compete for the same interval, at most one occupies the room. Server actions validate submissions and check roles. Member actions and calendar downloads are scoped to the signed-in member.

Reports count time from check-in or the scheduled start, whichever is later, until check-out or the scheduled end. A booking with recorded check-in but no check-out uses the scheduled end as an estimate.

## Checks

```sh
npm run lint
npm run typecheck
npm test
npm run test:db
npx playwright install chromium
npm run test:e2e
npm run build
```

The PostgreSQL tests cover concurrent approvals and closures, alternatives, recurrence, attendance, waitlists, notification retries and utilization. The Chromium suite exercises the member and reviewer workflow, iCalendar authorization and mobile navigation. [GitHub Actions](.github/workflows/ci.yml) runs both suites with a local PostgreSQL service.
