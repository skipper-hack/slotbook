import { setTimeout } from "node:timers/promises";
import { runAttendanceJobs } from "../src/lib/attendance-worker";
import { db } from "../src/lib/database";
import { deliverDueNotifications } from "../src/lib/notifications";

const watch = process.argv.includes("--watch");
const controller = new AbortController();
process.once("SIGINT", () => controller.abort());
process.once("SIGTERM", () => controller.abort());

async function run() {
  const attendance = await runAttendanceJobs();
  const notifications = await deliverDueNotifications();
  if (!watch || attendance.released || attendance.expired || attendance.offered || "sent" in notifications && notifications.sent) {
    console.log(JSON.stringify({ attendance, notifications }));
  }
}

async function start() {
  do {
    try {
      await run();
    } catch (error) {
      console.error(error instanceof Error ? error.message : "The job run failed.");
      if (!watch) {
        process.exitCode = 1;
        break;
      }
    }

    if (watch && !controller.signal.aborted) {
      await setTimeout(60_000, undefined, { signal: controller.signal }).catch((error: unknown) => {
        if (!controller.signal.aborted) throw error;
      });
    }
  } while (watch && !controller.signal.aborted);
}

start()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : "Background jobs stopped.");
    process.exitCode = 1;
  })
  .finally(() => db.end());
