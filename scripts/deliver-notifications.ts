import { db } from "../src/lib/database";
import { deliverDueNotifications } from "../src/lib/notifications";

deliverDueNotifications()
  .then((result) => console.log(result))
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : "Notification delivery failed.");
    process.exitCode = 1;
  })
  .finally(() => db.end());
