import { Pool } from "pg";

const local = globalThis as typeof globalThis & { slotbookPool?: Pool };

export const db =
  local.slotbookPool ??
  new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 5,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 5_000,
  });

db.on("error", (error) => console.error("Idle database connection failed", error.message));

if (process.env.NODE_ENV !== "production") {
  local.slotbookPool = db;
}
