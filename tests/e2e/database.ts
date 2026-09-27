import { Pool } from "pg";

export function createTestPool() {
  return new Pool({ connectionString: process.env.DATABASE_URL });
}
