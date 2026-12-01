// WAITS FOR THE 08:30 UTC SCREENER CRON AND REPORTS WHAT IT DID.
//
// The screener outage of 2026-11-30 was fixed and the data was repaired by hand, but the SCHEDULED
// job has not yet proven itself — and the whole point of the start beat added that day is that the
// record can now distinguish the three outcomes. This polls for them rather than asking a person to
// remember at 08:30.
//
//   WROTE        last_success_at moves past the firing, note carries the phase clock → fixed.
//   RAN AND DIED last_polled_at moved to today and last_success_at did not → killed mid-pass.
//   NEVER FIRED  neither clock moved → a platform problem, not ours.
//
//   node --env-file=.env.local scripts/await-screener-cron.mjs [--after=2026-12-01T08:25:00Z] [--until=2026-12-01T09:40:00Z]
import postgres from 'postgres';

const arg = (n, d) => (process.argv.find((a) => a.startsWith(`--${n}=`)) || `--${n}=${d}`).split('=').slice(1).join('=');
const after = new Date(arg('after', '2026-12-01T08:25:00Z'));
const until = new Date(arg('until', '2026-12-01T09:40:00Z'));
const POLL_MS = 15 * 60 * 1000;

const sql = postgres(process.env.DATABASE_URL, { max: 1, connect_timeout: 30, idle_timeout: 20 });
const iso = (d) => new Date(d).toISOString().replace('.000', '');

try {
  const [before] = await sql`
    select last_success_at, last_polled_at, consecutive_failures, note from feed_state where feed_key = 'job:screener'`;
  console.log(`baseline  success ${iso(before.last_success_at)}  polled ${iso(before.last_polled_at)}`);
  console.log(`watching for a firing after ${iso(after)}, giving up at ${iso(until)}`);

  for (;;) {
    const now = new Date();
    const [r] = await sql`
      select last_success_at, last_polled_at, consecutive_failures, note from feed_state where feed_key = 'job:screener'`;
    const success = new Date(r.last_success_at);
    const polled = new Date(r.last_polled_at);

    if (success > after) {
      const [t] = await sql`
        select count(*)::int n, max(updated_at) newest,
               count(distinct date_trunc('minute', updated_at))::int stamps from screener_stocks`;
      console.log(`\nWROTE — the scheduled run succeeded at ${iso(success)}`);
      console.log(`  note   ${r.note}`);
      console.log(`  table  ${t.n} rows, newest ${iso(t.newest)}, ${t.stamps} distinct stamps`);
      console.log(`  failures ${r.consecutive_failures}`);
      // ⚠️ THE THINGS A GREEN HEARTBEAT ALONE WOULD NOT PROVE.
      const problems = [];
      if (!/manual/.test(String(r.note)) === false) problems.push('the note still says "manual rebuild" — this is not the cron');
      if (t.n < 15000) problems.push(`only ${t.n} rows in screener_stocks`);
      if (/WROTE NOTHING/.test(String(r.note))) problems.push('the run wrote nothing');
      if (/undefined/.test(String(r.note))) problems.push('the note contains "undefined"');
      console.log(problems.length ? `  ⚠️  ${problems.join(' · ')}` : '  nothing to flag');
      process.exit(problems.length ? 1 : 0);
    }
    if (polled > after) {
      console.log(`\nRAN AND DIED — polled ${iso(polled)} but never succeeded (last success ${iso(success)})`);
      console.log(`  note   ${r.note}`);
      console.log('  this is the start beat doing its job: the pass executed and was killed before it returned.');
      process.exit(1);
    }
    if (now > until) {
      console.log(`\nNEVER FIRED — neither clock moved past ${iso(after)} by ${iso(now)}`);
      console.log(`  success ${iso(success)}  polled ${iso(polled)}`);
      console.log('  the route body did not execute: a platform-side missed invocation, not a timeout.');
      process.exit(1);
    }
    await new Promise((r2) => setTimeout(r2, POLL_MS));
  }
} finally { await sql.end(); }
