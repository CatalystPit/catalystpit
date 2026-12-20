// The db module the app sees while the disposable-db hook is active.
//
// ⚠️ IT MUST EXPORT THE SAME SHAPE src/lib/db.js DOES, because every app module imports `{ db }` from
// it and some also call `db.execute(sql.raw(...))`. drizzle's postgres-js driver returns rows as an
// array where neon-http returns `{ rows }`; the app already handles both with `res.rows ?? res`, which
// is why that pattern exists throughout screener-data.js and why this substitution works at all.
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from '../../src/lib/schema.js';

// One connection: the harness is sequential and a pool only makes a failure harder to read.
export const client = postgres(process.env.TEST_DATABASE_URL, { max: 1, onnotice: () => {} });
export const db = drizzle(client, { schema });
