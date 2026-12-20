// Node 22+. No production credentials, network or database.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHmac } from 'node:crypto';
import * as plans from '../src/lib/billing/plan.mjs';
import { priceIsCorrect } from '../src/lib/billing/verify-price.mjs';
import { proBenefits, PRO_PRICE_USD } from '../src/lib/pro-benefits.mjs';
import { portfolioLimitFor } from '../src/lib/portfolio/portfolio-math.mjs';
import { chartIntervalAllowed, marketDataAccess, eodCutoffIso, WATCHLIST_LIMIT } from '../src/lib/entitlement-rules.mjs';
import { runAdsGate } from '../src/lib/adsense.mjs';
import { stagePage, drainQueue, cursorOf } from '../src/lib/alerts/watchlist-queue.mjs';

assert.deepEqual(proBenefits().map(b => b.id), ['ad-free']);
assert.equal(PRO_PRICE_USD, 9.99);
for (const tier of ['free', 'pro']) {
  assert.equal(portfolioLimitFor(tier), 10);
  assert.equal(chartIntervalAllowed(tier, '5m'), true);
  assert.equal(WATCHLIST_LIMIT[tier], 250);
}

// ⚠️ THIS SUITE AND verify-delayed-market-data ASSERTED OPPOSITE THINGS ABOUT PRO. Line 39 there says
// "pro is realtime"; this said pro is delayed. They cannot both be right, and the approved entitlement
// is ad-free PLUS the fastest available licensed prices — so the rule was wrong (it read
// `tier === 'elite'`, a tier the product no longer sells) and this assertion was pinning it.
assert.equal(marketDataAccess('free'), 'delayed');
assert.equal(marketDataAccess('pro'), 'realtime');

// ⚠️ AND "realtime" HERE MEANS ELIGIBLE, NOT DELIVERED, which is the whole reason widening it is safe.
// What a caller receives is decided by callerRealtimeAccess() in entitlements.js, which applies the
// beta flag, the market:tiingo:realtime_stop licensing order and the provider's own fail-closed
// refusal — none of which consults the tier. The licence can withdraw live prices from every tier at
// once and this function would still answer 'realtime'.
assert.equal(marketDataAccess('elite'), 'realtime');
assert.equal(marketDataAccess('member'), 'delayed');

// ⚠️ proBenefits() STILL LISTS ONLY ad-free, DELIBERATELY AND WORTH A DECISION. The customer-facing
// benefit list does not promise live prices, because the licensing stop order can withdraw them from
// everyone without notice and a promise we cannot always keep is worse than a benefit we quietly
// exceed. Changing that copy is the owner's call, not a correctness fix.
assert.deepEqual(proBenefits().map((b) => b.id), ['ad-free']);
assert.equal(eodCutoffIso('member'), null);
assert.ok(eodCutoffIso('guest'));

// Run route bodies with injected service adapters. No Next runtime or real SDK.
function fixture(file, names, deps) {
  const source = readFileSync(new URL('../src/' + file, import.meta.url), 'utf8')
    .replace(/^import [^;]+;/gm, '').replace(/^export \{[^}]+\}[^;]*;/gm, '').replace(/^export /gm, '');
  return Function(...Object.keys(deps), source + '\nreturn {' + names + '}')(...Object.values(deps));
}
const user = { id: 'test', emailAddresses: [], publicMetadata: {}, privateMetadata: {} };
let readFails = true, writeFails = false, lookupFails = false, status = 'active', observed = 0;
const clerkClient = async () => ({ users: {
  getUser: async () => { if (readFails) throw Error('offline'); return user; },
  updateUserMetadata: async (id, meta) => {
    assert.equal(id, user.id);
    if (writeFails) throw Error('write failed');
    Object.assign(user, meta);
  },
} });
const auth = async () => ({ userId: user.id });
const access = fixture('lib/entitlements.js', 'resolveUserAccess, accessFromClerkUser', { auth, clerkClient });
const plan = fixture('app/api/me/plan/route.js', 'GET', access);
let inserts = 0;
async function ads() {
  const doc = { querySelector: () => null, createElement: () => ({}), head: { appendChild: () => inserts++ } };
  return runAdsGate({ isLoaded: true, isSignedIn: true, doc, fetchImpl: plan.GET }).decision;
}
assert.equal((await plan.GET()).status, 503);
assert.equal(await ads(), 'deny');
readFails = false;
assert.equal(await ads(), 'allow');
const secret = 'local-only';
process.env.STRIPE_SECRET_KEY = secret;
process.env.STRIPE_WEBHOOK_SECRET = secret;
process.env.STRIPE_ADFREE_MONTHLY_PRICE_ID = 'monthly';
let checkoutCount = 0, cents = 999;
globalThis.fetch = async (url, options) => {
  if (url.includes('/prices/')) return Response.json({ active: true, unit_amount: cents, currency: 'usd', recurring: {interval:'month',interval_count:1} });
  if (url.endsWith('/customers/test')) return Response.json({ id:'test', metadata:{userId:'test'} }, {status:lookupFails ? 503 : 200});
  if (url.includes('/subscriptions?')) return Response.json({ data: [{status}] });
  if (url.includes('/sessions?')) return Response.json({data:[]});
  if (url.endsWith('/sessions')) {
    assert.ok(options.headers['Idempotency-Key']);
    checkoutCount++;
    return Response.json({url:'https://example.invalid'});
  }
  throw Error('unexpected request ' + url);
};
const hook = fixture('app/api/stripe/webhook/route.js','POST', {
  ...plans, clerkClient, recordJobRun: async () => {}, recordBillingEvent: async () => observed++,
});
async function event(type = 'checkout.session.completed') {
  const payload = JSON.stringify({ type, data:{object:{mode:'subscription',customer:'test',client_reference_id:'test'}} });
  const t = Math.floor(Date.now()/1000);
  const sig = createHmac('sha256',secret).update(t + '.' + payload).digest('hex');
  return hook.POST(new Request('https://example.invalid',{method:'POST',body:payload,headers:{'stripe-signature':'t='+t+',v1='+sig}}));
}
writeFails = true;
assert.equal((await event()).status,503);
writeFails = false;
lookupFails = true;
assert.equal((await event('invoice.paid')).status,503);
assert.equal(observed,0);
lookupFails = false;
assert.equal((await event()).status,200);
assert.equal(await ads(),'deny');
assert.equal(inserts,1);
await event('customer.subscription.deleted');
assert.equal(user.publicMetadata.plan,'pro'); // old event, active subscription
const checkout = fixture('app/api/stripe/checkout/route.js','POST',{...plans,...access,auth,clerkClient,priceIsCorrect});
const buy = () => checkout.POST({json:async()=>({interval:'monthly'})});
assert.equal((await buy()).status,409);
status = 'canceled';
await event('customer.subscription.deleted');
assert.equal(await ads(),'allow');
cents = 1999;
assert.equal((await buy()).status,503);
assert.equal(checkoutCount,0);
cents = 999;
assert.equal((await buy()).status,200);
assert.equal(checkoutCount,1);

let raw = '2026-01-01T00:00:00.000Z';
const queue = new Set();
const redis = async (cmd,k,...args) => {
  if(cmd==='GET') return raw;
  if(cmd==='SET') { raw=args[0]; return 'OK'; }
  if(cmd==='ZADD') for(let i=2;i<args.length;i+=2) { queue.delete(args[i]); queue.add(args[i]); }
  if(cmd==='ZRANGE') return [...queue].slice(0,args[1]+1);
  if(cmd==='ZREM') queue.delete(args[0]);
  if(cmd==='ZCARD') return queue.size;
};
const rows = Array.from({length:801},(_,i)=>({id:i+1,accession:'A'+i,ticker:'ABC',at:'2026-01-02 15:30:00.123456+00'}));
const options = {redis,queue:'test',cursorKey:'cursor',now:new Date().toISOString(),timeLeft:()=>true,limit:300};
const watchers = Array.from({length:301},(_,i)=>({userId:String(i),ticker:'ABC'}));
const load = async c => ({rows:rows.filter(r=>r.at>c.at||r.at===c.at&&r.id>c.id).slice(0,800),watchers:watchers.slice(0,1)});
const original = raw;
await assert.rejects(stagePage({...options, load, redis: async cmd=>{ if(cmd==='GET')return raw; throw Error('storage offline'); }}));
assert.equal(raw,original);
assert.equal((await stagePage({...options,load})).rows,800);
assert.equal(cursorOf(raw).id,800);
assert.equal((await stagePage({...options,load})).rows,1);
const delivered = [];
await drainQueue({...options,deliver:async j=>{assert.ok(j.ids.length<=30);delivered.push(...j.ids);return true;}});
assert.deepEqual(delivered,rows.map(r=>r.id));
await stagePage({...options,load:async()=>({rows:rows.slice(0,31),watchers})});
assert.equal(queue.size,602);
let failedOnce = false;
const deliver = async () => { if(!failedOnce){failedOnce=true;throw Error('offline');}return true; };
assert.equal((await drainQueue({...options,deliver})).pending,303);
assert.equal((await drainQueue({...options,deliver})).pending,3);
assert.equal((await drainQueue({...options,deliver})).pending,0);
console.log('PASS ad parity, plan outage, signed webhook retry, checkout, replay, queue caps and recovery');
