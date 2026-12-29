// Deterministic market-wide and alert recovery tests. No real mail, network,
// database writes or vendor credentials.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { confirmResend, deliveryError, deliveryFailure, deliveryStage } from '../src/lib/alerts/insider-delivery.mjs';
import { drainQueue, stagePage, emailJobs } from '../src/lib/alerts/watchlist-queue.mjs';
import { applyCorporateActionsToSymbolList, corporateActionFor } from '../src/lib/corporate-actions.mjs';
import { buildStaleCandlesQuery, missingReviewedSuccessors } from '../src/lib/market/stale-candles.mjs';
import { summariseStaleness } from '../src/lib/market/volume-staleness.mjs';
const failure = async (status, name, code, stop) => {
  await assert.rejects(confirmResend(Response.json({ name, message: 'private@example.invalid secret' }, { status })), e => {
    assert.deepEqual(deliveryFailure(e), { code, stop });
    assert.equal(e.message, code);
    return true;
  });
};
await confirmResend(Response.json({ id: 'provider123' }));
await failure(401, 'invalid_api_key', 'provider_auth', true);
await failure(403, 'validation_error', 'provider_sender', true);
await failure(429, 'daily_quota_exceeded', 'provider_quota', true);
await failure(429, 'rate_limit_exceeded', 'provider_rate_limit', true);
await failure(503, 'internal_server_error', 'provider_unavailable', true);
await failure(422, 'invalid_to_address', 'recipient_rejected', false);
await failure(200, 'invalid_response', 'provider_unconfirmed', true);
await assert.rejects(deliveryStage('receipt_write', async () => { throw Error('private'); }), /receipt_write/);

// All symbols, recipients, all actions use the same queue. Test a 18,480-symbol
// synthetic watchlist universe (multiple accounts; no external messages).
const tickers = Array.from({ length: 18480 }, (_, i) => {
  let n=i, t=''; for(let j=0;j<4;j++){t=String.fromCharCode(65+n%26)+t;n=Math.floor(n/26);} return t;
});
const rows = tickers.map((ticker,i) => ({ ticker, id:i+1, accession:'F'+i }));
const watchers = tickers.map((ticker,i) => ({ ticker, userId:'u'+Math.floor(i/100) }));
const jobs = emailJobs(rows,watchers);
assert.equal(jobs.flatMap(s=>JSON.parse(s).ids).length,18480);
assert.equal(new Set(jobs.flatMap(s=>JSON.parse(s).ids)).size,18480);
assert.ok(jobs.every(s=>JSON.parse(s).ids.length<=30));
let queue = new Set(jobs.slice(0,8));
const redis = async (cmd,k,...args) => {
  if(cmd==='ZRANGE') return [...queue].slice(0,args[1]+1);
  if(cmd==='ZADD') { queue.delete(args[2]); queue.add(args[2]); return 1; }
  if(cmd==='ZREM') { queue.delete(args[0]); return 1; }
  if(cmd==='ZCARD') return queue.size;
  throw Error(cmd);
};
let calls=0;
const opts={redis,queue:'q',limit:300,timeLeft:()=>true};
const failed = await drainQueue({...opts,deliver:async()=>{calls++;throw deliveryError('provider_sender');}});
assert.equal(calls,1);
assert.equal(failed.pending,8);
assert.equal(failed.ok,false);
assert.deepEqual(failed.failureCodes,{provider_sender:1});
const accepted = new Set();
const result=await drainQueue({...opts,deliver:async j=>{for (const id of j.ids) {assert.ok(!accepted.has(id));accepted.add(id);}return true;}});
assert.equal(result.sent,8);
assert.equal(result.pending,0);
assert.equal(result.ok,true);
queue=new Set(jobs.slice(0,8));
let once=false;
const partial=await drainQueue({...opts,deliver:async()=>{if(!once){once=true;throw deliveryError('recipient_email_missing');}return true;}});
assert.equal(partial.sent,7);
assert.equal(partial.pending,1);
assert.equal(partial.ok,false);

// Exercise the actual route's deliver function with repository-compatible
// service adapters, not a copy of its implementation.
const route = readFileSync(new URL('../src/app/api/cron/insider-alerts/route.js',import.meta.url),'utf8')
  .replace(/^import [^;]+;/gm,'').replace(/^export /gm,'');
let receipts = new Set(), requests=0, status=429, responseName='rate_limit_exceeded', keys=[];
const identity = {primaryEmailAddressId:'m',emailAddresses:[{id:'m',emailAddress:'test@example.invalid'}]};
const filing = {id:1,ticker:'OMSW',accession:'F1',date:'2026-12-08',action:'BUY'};
const query = {from(){return this},innerJoin(){return this},where(){return this},orderBy(){return [filing]}};
const sql=()=>({});sql.join=()=>({});
const deps={createHash,deliveryError,deliveryFailure,deliveryStage,confirmResend,stagePage,drainQueue,
  db:{selectDistinct:()=>query,execute:async()=>{receipts.add('F1');}},
  insiderTrades:{},watchlist:{},and:()=>{},inArray:()=>{},asc:()=>{},sql,
  clerkClient:async()=>({users:{getUser:async()=>identity}}),alreadySent:async()=>receipts,
  insiderAccessionKey:k=>k,channelKey:(_,k)=>k,SITE_URL:'https://example.invalid',
  fetch:async (url,o)=>{requests++;keys.push(o.headers['Idempotency-Key']);assert.deepEqual(JSON.parse(o.body).to,['test@example.invalid']);
    return Response.json(status===200?{id:'accepted'}:{name:responseName},{status});}};
const worker=Function(...Object.keys(deps),route+'\nreturn {deliver}')(...Object.values(deps));
await assert.rejects(worker.deliver({userId:'u',ids:[1]}),/provider_rate_limit/);
assert.equal(receipts.size,0); status=200;
assert.equal(await worker.deliver({userId:'u',ids:[1]}),true);
assert.equal(await worker.deliver({userId:'u',ids:[1]}),false);
assert.equal(requests,2);assert.equal(keys[0],keys[1]);assert.equal(receipts.size,1);

assert.equal(corporateActionFor('OMH').successorTicker,'OMSW');
assert.deepEqual(applyCorporateActionsToSymbolList([{ticker:'OMH',name:'Old'}]),[{ticker:'OMSW',name:'Ohmyswift Limited'}]);
assert.deepEqual(missingReviewedSuccessors('2026-12-07',new Set()),[]);
assert.deepEqual(missingReviewedSuccessors('2026-12-24',new Set(['AOMC']), [], new Set(['OMH','OMEX'])),['OMSW']);
assert.deepEqual(missingReviewedSuccessors('2026-12-24',new Set(), [], new Set(['AAA'])),[]);
assert.deepEqual(missingReviewedSuccessors('2026-12-24',new Set(['AOMC','OMSW'])),['ENGY']);
assert.deepEqual(missingReviewedSuccessors('2027-04-01',new Set(['AOMC'])),['OMSW','ENGY']);
assert.deepEqual(missingReviewedSuccessors('2026-12-24',new Set(['AOMC','OMSW','ENGY'])),[]);
assert.equal(summariseStaleness([], {missingSuccessors:['OMSW']}).ok,false);
assert.match(summariseStaleness([], {missingSuccessors:['OMSW']}).note,/OMSW/);
assert.equal(summariseStaleness([{ticker:'LIVE',eligible:true,liquid:true,staleness:'suspended'}],{missingSuccessors:[]}).ok,false);
assert.match(buildStaleCandlesQuery({sessionDate:'2026-12-24',candidates:['OMH']}),/\('OMH','OMSW','2026-12-08'::date\)/);
for(const p of ['../src/lib/screener-data.js','monitor-stale-securities.mjs'])
  assert.match(readFileSync(new URL(p,import.meta.url),'utf8'),/missingReviewedSuccessors\(/);
console.log('PASS: 18,480 synthetic tickers, 8 pending alert recovery, safe diagnostics, real route receipts and replay, successor coverage and genuine stale alarm');
