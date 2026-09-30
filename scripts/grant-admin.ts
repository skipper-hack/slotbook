import { db } from "../src/lib/database";

async function grantAdmin() {
  const email = process.argv[2]?.trim().toLowerCase();

  if (!email) {
    throw new Error("Usage: npm run db:grant-admin -- member@example.com");
  }

  const account = await db.query<{ id: string }>(
    'SELECT id FROM "user" WHERE email = $1',
    [email],
  );

  if (!account.rows[0]) {
    throw new Error("Create the account before granting workspace administrator access.");
  }

  await db.query(
    "INSERT INTO workspace_admins (user_id) VALUES ($1) ON CONFLICT DO NOTHING",
    [account.rows[0].id],
  );

  console.log(`Workspace administrator access granted for ${email}`);
}

grantAdmin()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => db.end());
