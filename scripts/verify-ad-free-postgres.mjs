// Optional isolated integration test. Use a disposable checkout with @electric-sql/pglite and drizzle-orm installed.
import {PGlite} from '@electric-sql/pglite';
import {drizzle} from 'drizzle-orm/pglite';
import * as orm from 'drizzle-orm';
import * as tables from '../src/lib/schema.js';
import * as crypto from 'node:crypto';
import * as customRules from '../src/lib/alerts/custom-alert-rules.mjs';
import * as delivery from '../src/lib/alerts/insider-delivery.mjs';
import * as queue from '../src/lib/alerts/watchlist-queue.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
function fixture(file, names, deps) {
  const source = readFileSync(new URL('../src/' + file, import.meta.url), 'utf8')
    .replace(/^import [^;]+;/gm, '').replace(/^export \{[^}]+\}[^;]*;/gm, '').replace(/^export /gm, '');
  return Function(...Object.keys(deps), source + '\nreturn {' + names + '}')(...Object.values(deps));
}
const pg = new PGlite(),db=drizzle(pg),deps={...orm,...tables,db};
await pg.exec(`
create table pit_notifications (id serial primary key,user_id text,actor_user_id text,actor_name text,type text,excerpt text);
create table screener_stocks (ticker text primary key);
insert into screener_stocks select 'ABC'||n from generate_series(1,201)n;
create table insider_trades (id serial primary key,ticker text,accession text,action text,filing_date date,superseded_by text,inserted_at timestamptz);
insert into insider_trades(ticker,accession,action,filing_date,inserted_at)
 select 'ABC','F'||n,'BUY','2026-01-02','2026-01-02 15:00:00.123456+00' from generate_series(1,801)n;
create table watchlist(user_id text,ticker text);
insert into watchlist values('test','ABC'),('test','ABC');
`);
const scans=fixture('lib/alerts.js','evaluateAlerts,createScanAlert,ensureAlertTables',{...deps,...customRules,ensureNotifTables:async()=>{},buildConds:()=>[]});
await scans.ensureAlertTables();
await pg.exec(`insert into alerts(user_id,type) select 'test','other' from generate_series(1,2000)n`);
await scans.createScanAlert('test',{name:'scan',filters:{}});
assert.deepEqual(await scans.evaluateAlerts(),{checked:2001,fired:0,failed:0});
await pg.exec("insert into screener_stocks values ('XYZ'); alter table pit_notifications rename to missing");
assert.equal((await scans.evaluateAlerts()).failed,1);
await pg.exec("alter table missing rename to pit_notifications");
assert.equal((await scans.evaluateAlerts()).fired,1);
assert.equal((await scans.evaluateAlerts()).fired,0);
const ledger=fixture('lib/evidence-alerts.js','ensureEvidenceAlertTables,alreadySent,channelKey,insiderAccessionKey',deps);
await ledger.ensureEvidenceAlertTables();
let emails=[];
const worker=fixture('app/api/cron/insider-alerts/route.js','load,deliver',{...deps,...ledger,...queue,...delivery,createHash:crypto.createHash,randomUUID:crypto.randomUUID,SITE_URL:'https://example.invalid',
clerkClient:async()=>({users:{getUser:async()=>({primaryEmailAddressId:'m',emailAddresses:[{id:'m',emailAddress:'test@example.invalid'}]})}}),
fetch:async (url,o)=>{emails.push(JSON.parse(o.body).html.split('<li>').length-1);return Response.json({id:'ok'})}});
const now='2026-01-03T00:00:00Z';
const page=await worker.load({at:'2026-01-01T00:00:00Z',id:0},now);
assert.equal(page.rows.length,800);
assert.equal((await worker.load(page.rows.at(-1),now)).rows.length,1);
const jobs=queue.emailJobs(page.rows.slice(0,31),page.watchers).map(x=>JSON.parse(x));
for(let job of [...jobs,...jobs])await worker.deliver(job);
assert.deepEqual(emails,[30,1]);
assert.equal((await pg.query('select * from evidence_alerts_sent')).rows.length,31);
await pg.exec('delete from watchlist');
assert.equal(await worker.deliver({userId:'test',ids:[32]}),false);
console.log('Postgres PASS 2001 rules, 201 scan matches, rollback/retry, microsecond pagination, 31 receipts, replay, unsubscribe');
await pg.close();

