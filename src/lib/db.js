import { drizzle } from 'drizzle-orm/neon-http';
import { neon } from '@neondatabase/serverless';
// ⚠️ THE EXTENSION IS LOAD-BEARING, AND LEAVING IT OFF BROKE 54 SCRIPTS AT ONCE.
//
// Next resolves an extensionless relative import; bare `node` does not, and every operator script
// and verify suite in scripts/ runs under bare node. With './schema' here, importing this module
// from a script threw ERR_MODULE_NOT_FOUND before a single line of that script ran — so
// verify-eod-append.mjs, verify-portfolio-store.mjs, validate-sec-fundamentals.mjs and, worst,
// append-licensed-eod.mjs (the hand-run fallback that WRITES ticker_daily_candles when the cron is
// behind) all failed instantly and identically. The failure names src/lib/schema, not the script,
// so it reads like a missing file rather than a resolver difference.
//
// '.js' costs nothing: webpack, Next and node all resolve it. Do not take it off again.
import * as schema from './schema.js';

const sql = neon(process.env.DATABASE_URL);
export const db = drizzle(sql, { schema });
