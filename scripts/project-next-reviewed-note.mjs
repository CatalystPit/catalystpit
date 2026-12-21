// Read-only projection of next note batch against the exact live filing anchor.
// Reuse the release candidate's strict source corroboration; do not add new
// runtime evidence or write to the database until a new production review.
import {readFileSync} from 'node:fs';
import {neon} from '@neondatabase/serverless';
import {reviewedRecovery} from '../src/lib/sec/fiscal-recovery.mjs';
import {QUALITY_INPUTS,deriveFiscalQuality,fiscalEvEbitda,operatingCompany} from '../src/lib/sec/fiscal-quality.mjs';
import {currentFiscalYearEnd} from '../src/lib/sec/screener-annual-valuation.mjs';
import {lastCompletedSession} from '../src/lib/market/market-session.mjs';
import {CAP_REFERENCE_TICKERS} from '../src/lib/market/market-cap-reference.mjs';
if(!process.env.DATABASE_URL_READONLY||!process.argv[2])throw Error('read-only evidence required');
const q=neon(process.env.DATABASE_URL_READONLY),asOf=lastCompletedSession(),packets=JSON.parse(readFileSync(process.argv[2],'utf8'));
let recovered=0;
for(const raw of packets){
  const p={...raw,kind:'debt',sources:raw.provenance,facts:raw.exactStandardFacts,preferredClaim:false,preferredEvidence:raw.review.note};
  try{
    const [s]=await q.query('select s.ticker,s.asset_type,s.sic_code,s.market_cap,s.price,s.ev_ebitda,s.roic,f.source from screener_stocks s join screener_fundamentals f using(ticker) where s.ticker=$1',[p.ticker]);
    if(!s||s.asset_type!=='Stock'||s.source!=='sec'||!operatingCompany(s.sic_code)||CAP_REFERENCE_TICKERS.has(s.ticker))throw Error('security/source policy failed');
    const rows=await q.query("select ticker,cik,concept,taxonomy,tag,unit,kind,period_start::text,period_end::text,val,accn,source from sec_xbrl_facts where ticker=$1 and (concept like 'fiscal:quality:%' or concept in ('annual:revenue','annual:operatingIncome','annual:epsDiluted','fiscal:revenue'))",[p.ticker]);
    const n=rows.map(f=>({...f,start:f.period_start,end:f.period_end})),a=n.filter(f=>f.concept==='fiscal:quality:operatingIncome').sort((a,b)=>b.end.localeCompare(a.end))[0];
    if(!a||!currentFiscalYearEnd(p.end,asOf)||n.some(f=>['annual:revenue','annual:operatingIncome','annual:epsDiluted','fiscal:revenue'].includes(f.concept)&&f.end>p.end))throw Error('stale annual anchor');
    const old=deriveFiscalQuality(rows,asOf);
    if(s.ev_ebitda!==null||s.roic!==null||old.ebitda!==null||old.roic!==null)throw Error('not a strictly additive both-metric recovery');
    const r=reviewedRecovery(n,a,QUALITY_INPUTS,null,null,[p]);
    if(!r||r.roic==null)throw Error('exact filing, balance, carrying-debt or source-row gate failed');
    const ev=fiscalEvEbitda({marketCap:s.market_cap,price:s.price,assetType:s.asset_type,source:s.source,ebitda:r.ebitda,adjustment:r.adjustment,fiscalYearEnd:p.end,asOf});
    if(ev==null)throw Error('market cap/price or EV gate failed');
    console.log('NEXT_NOTE_PROJECTED '+JSON.stringify({ticker:p.ticker,accn:p.accn,ev,roic:r.roic,closingDebt:p.review.closing.total,openingDebt:p.review.opening.total}));recovered++;
  }catch(e){console.log('NEXT_NOTE_WITHHELD '+JSON.stringify({ticker:p.ticker,reason:e.message}));}
}
console.log('NEXT_NOTE_TOTAL '+JSON.stringify({sourceVerified:packets.length,recovered,published:0}));
