// SEC XBRL FUNDAMENTALS INGESTION.
//
//   node --import ./scripts/lib/server-stub-hook.mjs --env-file=.env.local scripts/ingest-sec-fundamentals.mjs [--limit=N] [--dry] [--filers=N]
//
// ⚠️ THE ORDER IS BUILD → VALIDATE → LIMITED BATCH → INSPECT → EXPAND, and --limit/--dry exist to make
// that order possible rather than aspirational. A mass write followed by an inspection is an inspection of
// damage; this session has already watched an unvalidated backfill write 1,090 market caps that had to be
// nulled again, one of which said TSM was worth $11.8 trillion.
//
// ⚠️ AND A FAILED SEC REQUEST MUST NOT ERASE A VERIFIED FACT. Every write is an upsert on its own key, and
// a concept that returns nothing this run leaves the previous run's row untouched. A throttle therefore
// costs freshness, never data — which is the opposite of a DELETE-then-INSERT rebuild.
import { runSecFundamentalsIngest } from '../src/lib/sec/run-fundamentals-ingest.mjs';

import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
const args = process.argv.slice(2);
const archive = args.find(a=>a.startsWith('--archive='))?.slice(10);
async function* archiveDocs(ciks) {
  const child=spawn('python3',[fileURLToPath(new URL('./read-companyfacts-archive.py',import.meta.url)),archive],
    {stdio:['pipe','pipe','inherit']});
  const exit=new Promise((resolve,reject)=>{
    child.once('error',reject);
    child.once('close',code=>code===0?resolve():reject(new Error('companyfacts archive reader failed: '+code)));
  });
  // Avoid an unhandled rejection while consuming stdout; still await it below.
  exit.catch(()=>{});
  child.stdin.end(JSON.stringify([...ciks])+'\n');
  try {
    for await (const line of createInterface({input:child.stdout,crlfDelay:Infinity})) yield JSON.parse(line);
    await exit;
  } finally { if (child.exitCode===null) child.kill(); }
}

const res = await runSecFundamentalsIngest({
  limit: Number((args.find((a) => a.startsWith('--limit=')) || '').split('=')[1]) || 0,
  filers: Number((args.find((a) => a.startsWith('--filers=')) || '').split('=')[1]) || 0,
  dry: args.includes('--dry'),
  companyFactsArchive: archive ? archiveDocs : null,
  log: (s) => console.error(s),
});
console.log(JSON.stringify(res));
process.exitCode=res.ok ? 0 : 1;

