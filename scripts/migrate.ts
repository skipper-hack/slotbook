import { readdir, readFile } from "node:fs/promises";
import { getMigrations } from "better-auth/db/migration";
import { db } from "../src/lib/database";
import { auth } from "../src/lib/auth";

async function migrate() {
  const directory = new URL("../db/migrations/", import.meta.url);
  const files = (await readdir(directory)).filter((file) => file.endsWith(".sql")).sort();
  const client = await db.connect();

  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(79042136)");
    await client.query(`
      CREATE TABLE IF NOT EXISTS slotbook_migrations (
        filename text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    const applied = await client.query<{ filename: string }>("SELECT filename FROM slotbook_migrations");
    const filenames = new Set(applied.rows.map(({ filename }) => filename));

    if (!filenames.has("better-auth")) {
      const authMigrations = await getMigrations(auth.options);
      await authMigrations.runMigrations();
      await client.query("INSERT INTO slotbook_migrations (filename) VALUES ($1)", ["better-auth"]);
    }

    for (const file of files) {
      if (filenames.has(file)) continue;

      await client.query(await readFile(new URL(file, directory), "utf8"));
      await client.query("INSERT INTO slotbook_migrations (filename) VALUES ($1)", [file]);
      console.log(`Applied ${file}`);
    }

    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

migrate()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.end());
