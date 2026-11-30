// Ad-hoc read-only query runner over TCP (psql is not installed here).
// usage: node --env-file=.env.local scripts/q.mjs "select 1"
import postgres from 'postgres';
const q = process.argv[2];
const sql = postgres(process.env.DATABASE_URL, { max: 1 });
try {
  const rows = await sql.unsafe(q);
  console.log(JSON.stringify(rows, null, 1));
} catch (e) { console.error('FAILED:', e.message); process.exitCode = 1; }
finally { await sql.end(); }
