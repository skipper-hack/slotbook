# Slotbook

A full-stack coworking room scheduler built with Next.js, TypeScript, PostgreSQL and Better Auth. Members request a room, an administrator reviews the request, and the member sees the decision in their account.

![Slotbook room finder with coworking rooms and a weekly availability calendar](docs/room-finder.webp)

## Try the workflow

1. **Member:** Create an account, choose a room, date and duration, then send a booking request with a short purpose.
2. **Administrator:** Sign in through a separate browser profile, open **Review requests**, and approve or decline it.
3. **Member:** Refresh **My bookings** to see the decision. Cancel an approved reservation before it starts and check that the room becomes available again.

![Administrator review queue with a pending room request and approval controls](docs/admin-review.webp)

## Run locally

Requires Node.js 22.18 or newer, npm and Docker Compose.

```sh
npm ci
cp .env.example .env.local
openssl rand -hex 32
```

Set `BETTER_AUTH_SECRET` in `.env.local` to the generated value. The database and app URLs in the example match the local configuration.

```sh
docker compose up -d --wait
npm run db:migrate
npm run dev
```

Open [Slotbook locally](http://localhost:3000). Create two accounts, then grant the reviewer access and refresh their session.

```sh
npm run db:grant-admin -- reviewer@example.com
```

Replace the example address with the reviewer's registered email. The CLI writes the role to PostgreSQL, and public signup always creates a regular member. `docker compose down` stops the local database while retaining its data.

## Booking rules

- The demo workspace operates Monday to Friday, 09:00–18:00 in `Europe/Bucharest`. Members can request 30, 60 or 90 minutes up to 30 days ahead.
- Pending requests enter the review queue. Only approved bookings block availability. A member can withdraw a pending request or cancel their approved booking before it starts.
- An administrator can approve or decline a future pending request. If another administrator has already approved an overlapping request, the member's request stays pending for review.
- Times are computed in the workspace timezone and stored as PostgreSQL timestamps with time zone.

## How concurrent approvals work

The calendar reads approved intervals for the chosen room. That read can become stale, so the final decision is enforced in PostgreSQL. A partial GiST exclusion constraint applies to **approved** rows and rejects overlapping intervals for the same room, even when two administrators approve them in separate transactions. Half-open ranges `[start, end)` allow adjacent reservations. The administrator sees a conflict message when their approval loses the race.

Next.js Server Components read directly from the database, and Server Actions validate submissions and verify the caller's role. Member reads and cancellations are scoped to the signed-in member's ID. Browser-side code handles authentication forms, action feedback and navigation state.

## Verify

```sh
npm run lint
npm run typecheck
npm test
npm run test:db
npx playwright install chromium
npm run test:e2e
npm run build
```

The PostgreSQL test checks simultaneous overlapping approvals, retry deduplication and ownership. Playwright checks separate member and administrator sessions, the confirmed decision, cancellation, availability and mobile keyboard navigation. Tests use disposable records in the configured local database. GitHub Actions runs the checks with a PostgreSQL service.

Slotbook models a single demo workspace. Email verification, password recovery and notifications are outside this version. Set deployment-specific database credentials, authentication secret and origin when hosting it. The [photo credit](docs/image-credit.md) documents the illustrative workspace image.
