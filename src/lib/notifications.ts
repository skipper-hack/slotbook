import { randomUUID } from "node:crypto";
import { bookingCalendar, type BookingCalendar } from "./calendar-invite";
import { db } from "./database";

const maxAttempts = 6;
const maxPerRun = 20;

type Connection = Pick<typeof db, "query">;

type NotificationMessage = {
  id: string;
  recipient: string;
  kind: string;
  subject: string;
  body: string;
  calendar: BookingCalendar | null;
};

type DeliveryResult =
  | { sent: true; providerId: string }
  | { sent: false; retry: boolean; reason: string };

export type NotificationTransport = (notification: NotificationMessage) => Promise<DeliveryResult>;

type PendingNotification = NotificationMessage & { attempts: number };

export function notificationPage(kind: string) {
  if (kind.startsWith("alternative-")) return "/bookings/alternatives";
  if (kind.startsWith("waitlist-") || kind.startsWith("waitlist:")) return "/bookings/waitlist";
  return "/bookings";
}

export async function notificationFeed(userId: string) {
  const result = await db.query<Omit<NotificationMessage, "recipient" | "calendar"> & {
    bookingId: string | null;
    createdAt: Date;
    hasCalendar: boolean;
  }>(
    `SELECT id, kind, subject, body, booking_id AS "bookingId",
      created_at AS "createdAt", calendar IS NOT NULL AS "hasCalendar"
     FROM booking_notifications
     WHERE user_id = $1
     ORDER BY created_at DESC, id DESC
     LIMIT 50`,
    [userId],
  );
  return result.rows;
}

function resendTransport(): NotificationTransport | null {
  const provider = process.env.SLOTBOOK_EMAIL_PROVIDER ?? "preview";
  if (provider === "preview") return null;
  if (provider !== "resend") throw new Error("SLOTBOOK_EMAIL_PROVIDER must be preview or resend.");
  const key = process.env.RESEND_API_KEY;
  const from = process.env.SLOTBOOK_EMAIL_FROM;
  const baseUrl = process.env.BETTER_AUTH_URL;
  if (!key || !from || !baseUrl) {
    throw new Error("Resend delivery requires RESEND_API_KEY, SLOTBOOK_EMAIL_FROM and BETTER_AUTH_URL.");
  }

  return createResendTransport({ key, from, baseUrl });
}

export function createResendTransport(
  { key, from, baseUrl }: { key: string; from: string; baseUrl: string },
  request: typeof fetch = fetch,
): NotificationTransport {
  return async (message) => {
    const path = notificationPage(message.kind);
    const url = new URL(path, baseUrl);
    const response = await request("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        "Idempotency-Key": `slotbook-notification/${message.id}`,
      },
      body: JSON.stringify({
        from,
        to: [message.recipient],
        subject: message.subject,
        text: `${message.body}\n\nView in Slotbook: ${url}`,
        ...(message.calendar ? {
          attachments: [{
            filename: "room-booking.ics",
            content: Buffer.from(bookingCalendar(message.calendar)).toString("base64"),
          }],
        } : {}),
      }),
      signal: AbortSignal.timeout(10_000),
    });
    const data: { id?: string; name?: string } | null = await response.json().catch(() => null);
    if (response.ok && typeof data?.id === "string" && data.id) return { sent: true, providerId: data.id };

    return {
      sent: false,
      retry: response.ok || response.status === 429 || response.status >= 500
        || data?.name === "concurrent_idempotent_requests",
      reason: response.ok ? "Provider response missing email ID" : `Provider returned HTTP ${response.status}`,
    };
  };
}

async function claim(connection: Connection, leaseToken: string) {
  const result = await connection.query<PendingNotification>(
    `WITH next AS (
       SELECT id FROM booking_notifications
       WHERE sent_at IS NULL AND failed_at IS NULL AND next_attempt_at <= now()
         AND (lease_until IS NULL OR lease_until <= now())
         AND (first_attempt_at IS NULL OR first_attempt_at > now() - interval '23 hours')
         AND attempts < $2
       ORDER BY next_attempt_at, created_at, id
       FOR UPDATE SKIP LOCKED
       LIMIT 1
     )
     UPDATE booking_notifications n
     SET attempts = n.attempts + 1,
       first_attempt_at = COALESCE(n.first_attempt_at, now()),
       lease_token = $1, lease_until = now() + interval '2 minutes'
     FROM next WHERE n.id = next.id
     RETURNING n.id, n.recipient, n.kind, n.subject, n.body, n.calendar, n.attempts`,
    [leaseToken, maxAttempts],
  );
  return result.rows[0];
}

async function settle(
  connection: Connection,
  job: PendingNotification,
  leaseToken: string,
  result: DeliveryResult,
) {
  if (result.sent) {
    await connection.query(
      `UPDATE booking_notifications
       SET sent_at = now(), provider_id = $3, last_error = NULL, lease_token = NULL, lease_until = NULL
       WHERE id = $1 AND lease_token = $2`,
      [job.id, leaseToken, result.providerId],
    );
    return "sent";
  }

  const retry = result.retry && job.attempts < maxAttempts;
  await connection.query(
    `UPDATE booking_notifications
     SET failed_at = CASE WHEN $3 THEN NULL ELSE now() END,
       next_attempt_at = now() + make_interval(mins => $4),
       last_error = $5, lease_token = NULL, lease_until = NULL
     WHERE id = $1 AND lease_token = $2`,
    [job.id, leaseToken, retry, 2 ** (job.attempts - 1), result.reason],
  );
  return retry ? "retried" : "failed";
}

export async function deliverDueNotifications(connection: Connection = db, send = resendTransport()) {
  const result = { mode: send ? "delivery" : "preview", sent: 0, retried: 0, failed: 0 };
  if (!send) return result;

  const expired = await connection.query(
    `UPDATE booking_notifications
     SET failed_at = now(), last_error = 'Delivery retry window expired', lease_token = NULL, lease_until = NULL
     WHERE sent_at IS NULL AND failed_at IS NULL AND (lease_until IS NULL OR lease_until <= now())
       AND (attempts >= $1 OR first_attempt_at <= now() - interval '23 hours')`,
    [maxAttempts],
  );
  result.failed += expired.rowCount ?? 0;

  for (let count = 0; count < maxPerRun; count++) {
    const leaseToken = randomUUID();
    const job = await claim(connection, leaseToken);
    if (!job) break;

    let delivery: DeliveryResult;
    try {
      delivery = await send(job);
    } catch {
      delivery = { sent: false, retry: true, reason: "Provider connection failed" };
    }
    const key = await settle(connection, job, leaseToken, delivery);
    result[key]++;
  }
  return result;
}
