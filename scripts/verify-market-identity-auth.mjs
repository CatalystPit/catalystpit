import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { catalystIdentitySymbols, resolveCatalystIdentity, enrichCatalystIdentities } from '../src/lib/markets/catalyst-identities.mjs';
import { catalystMoves } from '../src/lib/markets/catalyst-moves.mjs';
import { safeAuthReturn, liveAuthHref, previewUsesLiveAuth } from '../src/lib/auth-return.mjs';

const base = catalystMoves({catalysts:[{sym:'AAPL'},{sym:'AEIS'},{sym:'MFM'},{sym:'ALB'}]},
  {AAPL:{company:'Apple Inc.',sector:'Technology',pct:0}});
assert.deepEqual(catalystIdentitySymbols(base.rows), ['AEIS','ALB','MFM']);
const aeis = resolveCatalystIdentity({ticker:'AEIS',master_name:'ADVANCED ENERGY INDUSTRIES INC',
  master_source:'sec_ticker',stock_sector:'Technology'});
const alb = resolveCatalystIdentity({ticker:'ALB',meta_name:'ALBEMARLE CORP',meta_sector:'Basic Materials',
  meta_source:'sec+tiingo'});
const mfm = resolveCatalystIdentity({ticker:'MFM',master_name:'MFS MUNICIPAL INCOME TRUST',master_source:'sec_ticker',
  meta_sector:'Financial Services',meta_source:null});
assert.equal(aeis.company,'ADVANCED ENERGY INDUSTRIES INC');
assert.equal(aeis.sector,'Technology');
assert.equal(alb.company,'ALBEMARLE CORP');
assert.equal(alb.sector,'Basic Materials');
assert.equal(mfm.sector,null);
assert.equal(resolveCatalystIdentity({ticker:'AEIS',meta_name:'Legacy',meta_sector:'Technology',meta_source:'polygon'}).company,null);
const merged = enrichCatalystIdentities(base,[aeis,alb,mfm,{ticker:'AAPL',company:'Wrong',sector:'Energy'}]);
assert.deepEqual({...merged,rows:[]},{...base,rows:[]});
assert.deepEqual(merged.rows.map(({company,sector,...r})=>r),base.rows.map(({company,sector,...r})=>r));
assert.equal(merged.rows.find(r=>r.ticker==='AAPL').company,'Apple Inc.');
assert.equal(merged.rows.find(r=>r.ticker==='ALB').company,'ALBEMARLE CORP');
assert.equal(merged.rows.find(r=>r.ticker==='MFM').sector,null);
assert.deepEqual(enrichCatalystIdentities(base,[]),base);
assert.equal(catalystIdentitySymbols(Array.from({length:24},(_,i)=>({ticker:'A'+String.fromCharCode(65+i)}))).length,14);

for (const invalid of ['//evil.test','/\\evil.test','https://evil.test','/a/..//evil.test','/%2fevil.test','/%5cevil.test','/\nev.il',null,[]])
  assert.equal(safeAuthReturn(invalid),'/');
for (const path of ['/watchlist','/portfolio','/account?upgraded=1','/ticker/AAPL?tab=financials'])
  assert.equal(safeAuthReturn(path),path);
assert(previewUsesLiveAuth('catalystpit-example.vercel.app','pk_live_example'));
assert(!previewUsesLiveAuth('www.catalystpit.com','pk_live_example'));
assert(!previewUsesLiveAuth('catalystpit-example.vercel.app','pk_test_example'));
assert(!previewUsesLiveAuth('catalystpit-example.vercel.app.evil.test','pk_live_example'));
assert.equal(liveAuthHref('sign-in','/portfolio'),'https://www.catalystpit.com/sign-in?redirect_url=%2Fportfolio');
assert.equal(liveAuthHref('sign-up','/watchlist'),'https://www.catalystpit.com/sign-up?redirect_url=%2Fwatchlist');

const read = p => readFileSync(new URL('../'+p,import.meta.url),'utf8');
const page = read('src/app/markets/page.jsx'), rooms = read('src/lib/rooms-server.mjs');
assert.match(page,/enrichCatalystIdentities\(baseJoin, await readMarketsCatalystIdentities\(baseJoin.rows\)\)/);
assert.match(rooms,/cachedCatalystIdentities = unstable_cache/);
assert.match(rooms,/left join security_identity i on i.ticker = t.ticker/);
for (const mode of ['sign-in','sign-up']) {
  const src=read('src/app/'+mode+'/[[...'+mode+']]/page.jsx');
  assert.match(src,/previewLocked \? <PreviewAuthNotice/);
  assert.match(src,/safeAuthReturn\(sp.redirect_url\)/);
}
const nav=read('src/lib/cp-shared.jsx').split('export function TopNav')[1].split('// ─── TICKER TAPE')[0];
assert.match(nav,/!isSignedIn && <TickerAuthLink className="cp-nav-quick-login"/);
assert.match(nav,/MENU_ONLY = \[.*"Watchlist", "Portfolio"\]/);
assert.match(nav,/<SignedIn>/);
assert.match(read('src/middleware.ts'),/const \{ userId \} = await auth\(\)/);
console.log('PASS: exact catalyst reference joins, bounded batch, source exclusions, unchanged returns/counts, safe redirect and mobile/desktop navigation contracts.');
