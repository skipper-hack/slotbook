# Slotbook

A room-booking app for Furnir Coworking, a fictional workspace in Bucharest. Members can compare available times and request a room. Workspace coordinators handle approvals and review past decisions. Built with Next.js, TypeScript, PostgreSQL and Better Auth.

![Room list and availability calendar](docs/room-finder.webp)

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

## Booking rules

The workspace is open weekdays from 09:00 to 18:00 in `Europe/Bucharest`. Members can request 30, 60 or 90 minutes up to 30 days ahead. Pending requests leave the time available.

[PostgreSQL](db/migrations/002_booking_requests.sql) enforces one approved booking per room and time using a partial GiST exclusion constraint. If two reviewers approve overlapping requests at the same time, one approval succeeds and the other request stays pending. Half-open intervals allow back-to-back bookings.

Server actions validate submissions and check roles. Members can read and cancel only their own bookings. The demo models one workspace and uses email and password sign-in.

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

The PostgreSQL test covers concurrent approvals and booking ownership. The Chromium suite exercises the member and reviewer workflow, cancellation and keyboard navigation on mobile. [GitHub Actions](.github/workflows/ci.yml) runs both suites with a local PostgreSQL service.
