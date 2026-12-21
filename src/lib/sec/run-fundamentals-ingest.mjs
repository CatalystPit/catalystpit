// ═══════════════════════════════════════════════════════════════════════════
//  THE SEC FUNDAMENTALS INGEST, AS A FUNCTION
// ═══════════════════════════════════════════════════════════════════════════
//
// ⚠️ EXTRACTED SO IT CAN BE SCHEDULED. This flow existed only as the top-level body of
// scripts/ingest-sec-fundamentals.mjs — a command somebody had to type. Nothing ran it: the nightly
// /api/cron/screener-fundamentals called backfillFundamentals(), which has returned
// {disabled:true, saved:0} on every run since the retired provider was removed. Measured on
// production, the whole fundamental surface had been written ONCE, on 2026-10-01, and the newest
// period end on the site was 2026-08-14 — 59 days stale, with every Q3 10-K and 10-Q unread.
//
// ⚠️ AND THE CALLER DECIDES WHAT "ALL OF IT" MEANS. A full run measured 3m26s end to end, inside the
// 300s ceiling a Vercel cron gets but not by a wide margin, so limit/filers stay as parameters rather
// than being fixed here.
import { db } from '../db.js';
import { sql } from 'drizzle-orm';
import {
  fetchAllFrames, selectFacts, storeFacts, deriveFundamentals, ensureFactTables, FUNDAMENTALS_SOURCE,
} from './fundamentals-ingest.mjs';
import { COMPANYFACTS_SOURCE, COMPANYFACTS_Q4_SOURCE, selectCompanyFacts, mergeSupplementalFacts, supplementalQueue, fetchCompanyFacts } from './xbrl-companyfacts.mjs';
import { secTickerIndex } from '../market/sec-classification.mjs';
import { loadFilerTypes, resolveFilerType, ensureFilerTypeTable } from './sec-filer-type.mjs';
import { ensureScreenerTables } from '../screener-data.js';
import { loadSecurityTypes } from '../market/security-type-ingest.mjs';
import { singleCommonListings, singleSecurityCap, CAP_REFERENCE_TICKERS } from '../market/market-cap-authority.mjs';
import { LICENSED_CANDLE_SOURCES_SQL } from '../licensing/providers.mjs';
import { lastCompletedSession } from '../market/market-session.mjs';
import { operatingCompany, fiscalEvEbitda, fiscalTickerBatches } from './fiscal-quality.mjs';

/**
 * Fetch SEC XBRL frames, select and store facts, derive fundamentals, write them.
 *
 * @param {{limit?:number, filers?:number, dry?:boolean, log?:(s:string)=>void}} opts
 * @returns a summary of what was fetched, derived and written
 */
export async function runSecFundamentalsIngest({ limit = 0, filers = 0, dry = false, companyFactsArchive = null, log = () => {} } = {}) {
  const startedAt=Date.now();
  const LIMIT = limit, FILERS = filers, DRY = dry;
  if (!DRY) {
  const schema=await db.execute(sql`select count(*)::int n from information_schema.columns
    where table_schema='public' and ((table_name='screener_stocks' and column_name in ('capital_fiscal_year_end','eps_fiscal_year_end'))
      or (table_name='screener_fundamentals' and column_name in ('fiscal_ev_adjustment','capital_fiscal_year_end','eps_fiscal_year_end')))`);
  if(Number((schema.rows??schema)[0]?.n)!==5)return {ok:false,reason:'explicit-fiscal-quality-migration-required'};
  await ensureFactTables();
  await ensureFilerTypeTable();
  await ensureScreenerTables();
  // The provenance columns this pipeline writes, on the tables it writes them to.
  await db.execute(sql`ALTER TABLE screener_fundamentals ADD COLUMN IF NOT EXISTS source TEXT`);
  await db.execute(sql`ALTER TABLE screener_fundamentals ADD COLUMN IF NOT EXISTS ttm_end_date DATE`);
  await db.execute(sql`ALTER TABLE screener_fundamentals ADD COLUMN IF NOT EXISTS revenue_ttm_sec DOUBLE PRECISION`);
  await db.execute(sql`ALTER TABLE screener_fundamentals ADD COLUMN IF NOT EXISTS net_income_ttm DOUBLE PRECISION`);
  await db.execute(sql`ALTER TABLE screener_fundamentals ADD COLUMN IF NOT EXISTS eps_diluted_ttm DOUBLE PRECISION`);
  await db.execute(sql`ALTER TABLE screener_fundamentals ADD COLUMN IF NOT EXISTS eps_basic_ttm DOUBLE PRECISION`);
  await db.execute(sql`ALTER TABLE screener_fundamentals ADD COLUMN IF NOT EXISTS operating_cash_flow DOUBLE PRECISION`);
  await db.execute(sql`ALTER TABLE screener_fundamentals ADD COLUMN IF NOT EXISTS capex DOUBLE PRECISION`);
  await db.execute(sql`ALTER TABLE screener_fundamentals ADD COLUMN IF NOT EXISTS free_cash_flow DOUBLE PRECISION`);
  await db.execute(sql`ALTER TABLE screener_fundamentals ADD COLUMN IF NOT EXISTS pe_basis TEXT`);
  // Balance-sheet totals and the basis columns the derived surface needs to be read honestly.
  await db.execute(sql`ALTER TABLE screener_fundamentals ADD COLUMN IF NOT EXISTS assets DOUBLE PRECISION`);
  await db.execute(sql`ALTER TABLE screener_fundamentals ADD COLUMN IF NOT EXISTS liabilities DOUBLE PRECISION`);
  await db.execute(sql`ALTER TABLE screener_fundamentals ADD COLUMN IF NOT EXISTS assets_current DOUBLE PRECISION`);
  await db.execute(sql`ALTER TABLE screener_fundamentals ADD COLUMN IF NOT EXISTS liabilities_current DOUBLE PRECISION`);
  await db.execute(sql`ALTER TABLE screener_fundamentals ADD COLUMN IF NOT EXISTS inventory DOUBLE PRECISION`);
  await db.execute(sql`ALTER TABLE screener_fundamentals ADD COLUMN IF NOT EXISTS gross_profit_ttm DOUBLE PRECISION`);
  await db.execute(sql`ALTER TABLE screener_fundamentals ADD COLUMN IF NOT EXISTS gross_profit_basis TEXT`);
  await db.execute(sql`ALTER TABLE screener_fundamentals ADD COLUMN IF NOT EXISTS total_debt_basis TEXT`);
  // ⚠️ THE SAME DATABASE-LEVEL REFUSAL THE OTHER TABLES GOT. A row this pipeline writes must name its
  // source; Postgres is what makes that true rather than a convention.
  await db.execute(sql`DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_screener_fundamentals_source') THEN
      ALTER TABLE screener_fundamentals ADD CONSTRAINT ck_screener_fundamentals_source
        CHECK (source IS NULL OR source = 'sec');
    END IF;
  END $$`);

  }

  // ── 1. Our universe, and SEC's own ticker→CIK index ─────────────────────────
  const uni = await db.execute(sql`select ticker,asset_type,market_cap,sic_code,price from screener_stocks order by ticker`);
  const universe = uni.rows ?? uni;
  const tickers = universe.map(r => r.ticker);
  const universeByTicker=new Map(universe.map(r=>[r.ticker,r]));
  const stockCaps = new Map(universe.filter(r=>r.asset_type==='Stock').map(r=>[r.ticker,Number(r.market_cap)||0]));
  const supplementEligible = new Set(universe.filter(r=>r.asset_type==='Stock'||r.asset_type==='ADRC').map(r=>r.ticker));
  const index = await secTickerIndex();
  if (!index) { log('SEC ticker index unavailable — nothing written'); return { ok: false, reason: 'no-sec-ticker-index' }; }

  const cikToTickers = new Map();
  let matched = 0;
  for (const t of tickers) {
    // SEC spells share classes with a dash; our canonical symbol may use a dot. Both are tried, and the
    // row is stored under OUR symbol because every join in the product keys on that.
    const cik = index.get(t) || index.get(t.replace(/\./g, '-')) || index.get(t.replace(/-/g, '.'));
    if (!cik) continue;
    matched++;
    const k = Number(cik);
    if (!cikToTickers.has(k)) cikToTickers.set(k, []);
    cikToTickers.get(k).push(t);
  }
  log(`universe ${tickers.length} · resolved to a CIK ${matched} · distinct CIKs ${cikToTickers.size}`);

  const supplementalMapping = new Map([...cikToTickers].map(([c,t])=>[c,t.filter(x=>supplementEligible.has(x))]).filter(([,t])=>t.length));
  const perShareTickers = new Set(stockCaps.keys());
  const types = await loadSecurityTypes();
  const singles = singleCommonListings(index,types);
  const qualityPerShareTickers=new Set([...perShareTickers].filter(t=>singles.has(t)&&!CAP_REFERENCE_TICKERS.has(t)));

  // ── 2. The frames ──────────────────────────────────────────────────────────
  log('fetching frames…');
  const frames = await fetchAllFrames({});
  log(`frames: quarterly ${frames.quarterly.length} · instant ${frames.instant.length} · annual ${frames.annual.length} · annual-for-quarterly ${(frames.annualForQuarterly || []).length}${frames.throttled ? ' · THROTTLED' : ''}`);

  // ── 3. Selection ───────────────────────────────────────────────────────────
  if (frames.incomplete) {
    log('SEC frames incomplete; preserving all previously published fundamentals');
    return { ok: false, reason: 'incomplete-sec-frames', misses: frames.misses.slice(0, 10) };
  }
  const frameFacts = selectFacts({ frames, cikToTickers });
  if (!frameFacts.length) return { ok: false, reason: 'empty-sec-frames' };
  // Bulk supplement is read once, then stored as selected-period facts. The nightly
  // frames path reads only recent supplemental rows and cannot erase them.
  const supplementalTickers=[...supplementalMapping.values()].flat();
  const storedFacts=[];
  for(const batch of fiscalTickerBatches(supplementalTickers)) {
    const stored = await db.execute(sql`select ticker,cik,concept,taxonomy,tag,unit,kind,
    period_start::text as "periodStart",period_end::text as "periodEnd",
    fiscal_label as "fiscalLabel",val,accn,frame,source
    from sec_xbrl_facts where ticker in (${sql.join(batch.map(t=>sql`${t}`),sql`,`)})
    and source in (${COMPANYFACTS_SOURCE},${COMPANYFACTS_Q4_SOURCE})
    and (period_end >= current_date - interval '1140 days' or ((concept='fiscal:revenue' or concept like 'fiscal:eps:%' or concept like 'fiscal:quality:%') and period_end >= current_date - interval '2400 days'))
    and (kind <> 'instant' or concept like 'fiscal:quality:%' or period_end >= current_date - interval '200 days')
    and (concept not in ('operatingCashFlow','capex','fiscal:operatingCashFlow','fiscal:capex') or period_end >= current_date - interval '550 days')`);
  storedFacts.push(...(stored.rows??stored));
  }
  let supplements = storedFacts;
  const fresh = [];
  const refreshedCiks = new Set();
  if (companyFactsArchive) {
    let documents = 0;
    const seenCiks = new Set();
    for await (const doc of companyFactsArchive(new Set(supplementalMapping.keys()))) {
      documents++;
      seenCiks.add(Number(doc.cik));
      refreshedCiks.add(Number(doc.cik));
      for (const fact of selectCompanyFacts(doc, supplementalMapping, new Date(), perShareTickers, qualityPerShareTickers)) fresh.push(fact);
    }
    const frameCiks = new Set(frameFacts.filter(f=>supplementalMapping.has(Number(f.cik))).map(f=>f.cik));
    const represented=[...frameCiks].filter(c=>seenCiks.has(Number(c))).length;
    if (!documents || !fresh.length || represented < frameCiks.size * 0.8)
      return {ok:false,reason:'incomplete-companyfacts-archive',documents,represented,frameCiks:frameCiks.size};
    log('archive coverage of frame issuers '+represented+'/'+frameCiks.size);
    log('companyfacts mapped documents '+documents+' · selected facts '+fresh.length);
  } else if (!DRY && !LIMIT) {
    const preliminary = mergeSupplementalFacts(frameFacts,supplements,supplementalMapping);
    const queue = supplementalQueue(preliminary,supplementalMapping,stockCaps);
    let fetched=0;
    for (const cik of queue) {
      // Reserve at least 100 seconds for the existing database and filer-type writes.
      if (Date.now()-startedAt >= 195000) break;
      const r=await fetchCompanyFacts(cik);
      if (r.ok) {
        fetched++;
        refreshedCiks.add(Number(cik));
        fresh.push(...selectCompanyFacts(r.doc,supplementalMapping,new Date(),perShareTickers,qualityPerShareTickers));
      } else if (r.stop) { log('companyfacts refresh stopped: '+r.reason); break; }
      await new Promise(resolve=>setTimeout(resolve,350));
    }
    log('bounded companyfacts refresh '+fetched+'/'+queue.length);
  }
  // Fresh issuer facts win over an older supplemental fact on the same key.
  const factKey = f => [f.ticker,f.concept,f.periodEnd].join('|');
  const freshKeys = new Set(fresh.map(factKey));
  // A newly ambiguous/restated fiscal fact cannot silently survive in last
  // night's selected cache. Only successful issuer documents invalidate it,
  // and only the new derived fiscal namespace is affected.
  const retractedFiscal = supplements.filter(f=>f.concept.startsWith('fiscal:') &&
    refreshedCiks.has(Number(f.cik)) && !freshKeys.has(factKey(f)));
  const retractedKeys = new Set(retractedFiscal.map(factKey));
  supplements = [...fresh, ...supplements.filter(f=>!freshKeys.has(factKey(f)) && !retractedKeys.has(factKey(f)))];
  const facts = mergeSupplementalFacts(frameFacts,supplements,supplementalMapping);
  log('frame facts '+frameFacts.length+' · supplemented facts '+facts.filter(f=>f.source.startsWith(COMPANYFACTS_SOURCE)).length);

  const factTickers = [...new Set(facts.map((f) => f.ticker))];
  log(`facts selected ${facts.length} across ${factTickers.length} tickers`);

  const chosen = LIMIT ? factTickers.slice(0, LIMIT) : factTickers;
  const chosenSet = new Set(chosen);
  const factsToStore = LIMIT ? facts.filter((f) => chosenSet.has(f.ticker)) : facts;
  if (LIMIT) log(`LIMITED to the first ${chosen.length} tickers`);

  // ── 4. Filer types, for the market-cap guard ────────────────────────────────
  const known = await loadFilerTypes({ensure:!DRY});
  const needType = [...new Set(factsToStore.map((f) => f.cik))].filter((c) => !known.has(c));
  const typeBudget = DRY || companyFactsArchive ? 0 : (FILERS || needType.length);
  log(`filer types known ${known.size} · needed ${needType.length} · resolving up to ${typeBudget}`);
  let resolved = 0, throttledOut = false;
  for (const cik of needType.slice(0, typeBudget)) {
    const r = await resolveFilerType(cik);
    if (r.ok) { known.set(cik, { filerType: r.filerType, forms: r.forms }); resolved++; continue; }
    if (r.throttled) { log('⚠️ SEC throttled — stopping filer-type resolution and keeping what we have'); throttledOut = true; break; }
  }
  log(`filer types resolved ${resolved}${throttledOut ? ' (stopped early)' : ''}`);

  // ── 5. Licensed prices, from our own store ─────────────────────────────────
  const px = await db.execute(sql`
    select s.ticker, c.close as price, c.date::text as price_date
      from screener_stocks s cross join lateral (
        select close,date from ticker_daily_candles where ticker=s.ticker
          and source=any(${sql.raw(LICENSED_CANDLE_SOURCES_SQL)}) and date<=${lastCompletedSession()}::date
        order by date desc limit 1
      ) c where s.price is not null`);
  const priceBy = new Map((px.rows ?? px).map((r) => [r.ticker, { price: Number(r.price), priceDate: r.price_date }]));
  log(`licensed prices available for ${priceBy.size} tickers`);

  // ── 6. Derive and write ────────────────────────────────────────────────────
  // ⚠️ DERIVED FROM THE FACTS IN MEMORY, NOT RE-READ FROM THE DATABASE. The first version queried
  // sec_xbrl_facts back with a `ticker = any(ARRAY[...])` literal over several thousand symbols — a
  // statement tens of kilobytes long — and in --dry mode it read an empty table and reported "derived for
  // 0 tickers", which made the dry run useless for exactly the inspection it exists to support. The facts
  // are already in hand; reading them back only added a way for the two to differ.
  const byTicker = new Map();
  const cikByTicker = new Map();
  for (const f of factsToStore) {
    cikByTicker.set(f.ticker,f.cik);
    if (!byTicker.has(f.ticker)) byTicker.set(f.ticker, []);
    byTicker.get(f.ticker).push({
      ticker: f.ticker, concept: f.concept, kind: f.kind, tag: f.tag, taxonomy: f.taxonomy, unit: f.unit,
      period_start: f.periodStart, period_end: f.periodEnd, val: f.val, accn: f.accn, fiscal_label: f.fiscalLabel, source: f.source,
    });
  }

  const counts = { rows: 0, revenue: 0, eps: 0, pe: 0, mcap: 0, shares: 0, fcf: 0 };
  // The derived surface, counted so a run reports coverage rather than only failures.
  const DERIVED = ['grossMargin', 'operMargin', 'netMargin', 'roe', 'roa', 'currentRatio', 'quickRatio',
    'totalDebt', 'debtEquity', 'ltDebtEquity', 'revGrowthTtm', 'epsGrowthTtm', 'assets', 'liabilities', 'salesGrowth3y', 'salesGrowth5y', 'fcfFiscalYearEnd','ebitda','roic','epsGrowth3y','epsGrowth5y'];
  const derivedCounts = Object.fromEntries(DERIVED.map((k) => [k, 0]));
  const reasonTally = new Map();
  const writes = [];
  for (const [ticker, rows] of byTicker) {
    const cik = Number(cikByTicker.get(ticker) ?? 0);
    const p = priceBy.get(ticker) || {};
    const d = deriveFundamentals(rows, {
      price: p.price ?? null, priceDate: p.priceDate ?? null,
      filerType: known.get(cik)?.filerType ?? null,
    });
    // Use the same security/unit/date authority as the metadata writer. Reviewed class caps
    // belong exclusively to the completed-session rebuild, not the undimensioned SEC frames.
    const u=universeByTicker.get(ticker);
    // Only common shares: the undimensioned issuer report does not establish
    // ADR economics or the basis of a particular class. Exclude financial/
    // real-estate vehicles from operating capital metrics.
    if(u?.asset_type!=='Stock'||!operatingCompany(u?.sic_code)) {
      d.ebitda=null;d.fiscalEvAdjustment=null;d.roic=null;d.capitalFiscalYearEnd=null;
    }
    if(u?.asset_type!=='Stock'||!qualityPerShareTickers.has(ticker)) {d.epsGrowth3y=null;d.epsGrowth5y=null;d.epsFiscalYearEnd=null;}
    d.projectedEvEbitda=fiscalEvEbitda({marketCap:CAP_REFERENCE_TICKERS.has(ticker)?null:Number(u?.market_cap),
      price:Number(u?.price),assetType:u?.asset_type,source:'sec',ebitda:d.ebitda,adjustment:d.fiscalEvAdjustment,
      fiscalYearEnd:d.capitalFiscalYearEnd,asOf:lastCompletedSession()});
    d.marketCap = CAP_REFERENCE_TICKERS.has(ticker) ? null : singleSecurityCap({
      price:p.price,priceDate:p.priceDate,shares:d.sharesOutstanding,sharesAsOf:d.sharesAsOf,
      filesDomestic:known.get(cik)?.filerType==='domestic',filesForeign:known.get(cik)?.filerType==='foreign',
      assetType:types.get(ticker),singleCommon:singles.has(ticker),
    });
    for (const [k, v] of Object.entries(d.reasons || {})) reasonTally.set(`${k}:${v}`, (reasonTally.get(`${k}:${v}`) || 0) + 1);
    if (d.revenueTtm != null) counts.revenue++;
    if (d.epsDilutedTtm != null) counts.eps++;
    if (d.pe != null) counts.pe++;
    if (d.marketCap != null) counts.mcap++;
    if (d.sharesOutstanding != null) counts.shares++;
    if (d.freeCashFlow != null) counts.fcf++;
    for (const k of DERIVED) if (d[k] != null) derivedCounts[k]++;
    counts.rows++;
    writes.push({ ticker, cik, d });
  }

  log(`\nderived for ${counts.rows} tickers:`);
  log(`  revenue TTM ${counts.revenue} · EPS diluted TTM ${counts.eps} · P/E ${counts.pe} · market cap ${counts.mcap} · shares ${counts.shares} · FCF ${counts.fcf}`);
  log('derived surface:');
  for (const k of DERIVED) log(`  ${k.padEnd(14)} ${String(derivedCounts[k]).padStart(5)}`);
  log('\ntop reasons a field is unavailable:');
  for (const [k, v] of [...reasonTally.entries()].sort((a, b) => b[1] - a[1]).slice(0, 14)) log(`  ${String(v).padStart(6)}  ${k}`);

  // Whole-universe before/after counts distinguish recovered and lost values.
  // Read this only for the one-off archive/dry report, not every scheduled run.
  if (DRY || companyFactsArchive) {
    const old = await db.execute(sql`select f.ticker, f.revenue_ttm, f.net_income_ttm, f.eps_ttm,
      f.free_cash_flow, f.sales_growth_3y, f.sales_growth_5y, f.roic, f.eps_growth_3y, f.eps_growth_5y, s.ev_ebitda, s.capital_fiscal_year_end::text as published_capital_date, f.ttm_end_date::text as ttm_end_date from screener_fundamentals f
      join screener_stocks s on s.ticker=f.ticker where f.source='sec'`);
    const before=new Map((old.rows??old).map(r=>[r.ticker,r]));
    const projected=new Map(writes.map(w=>[w.ticker,w.d]));
    // The prior source tag, not a ticker allowlist or a net coverage count,
    // distinguishes an unsupported prior EV/EBITDA from a valid value lost.
    const oldDa=new Map(storedFacts.filter(f=>f.concept==='fiscal:quality:da'&&f.source===COMPANYFACTS_SOURCE)
      .map(f=>[f.ticker+'|'+f.periodEnd,f.tag]));
    const invalidEvLost=[];
    const validEvLost=[];
    const coverage={};
    const kindByTicker=new Map(universe.map(r=>[r.ticker,r.asset_type]));
    for (const ticker of tickers) {
      const kind=kindByTicker.get(ticker)||'unclassified';
      if (!coverage[kind]) coverage[kind]={universe:0,fields:{}};
      const c=coverage[kind]; c.universe++;
      const a=before.get(ticker)||{}, b=projected.get(ticker)||{};
      for (const [oldKey,newKey] of [['revenue_ttm','revenueTtm'],['net_income_ttm','netIncomeTtm'],['eps_ttm','epsDilutedTtm'],['free_cash_flow','freeCashFlow'],['sales_growth_3y','salesGrowth3y'],['sales_growth_5y','salesGrowth5y'],['ev_ebitda','projectedEvEbitda'],['roic','roic'],['eps_growth_3y','epsGrowth3y'],['eps_growth_5y','epsGrowth5y']]) {
        if (!c.fields[newKey]) c.fields[newKey]={before:0,after:0,recovered:0,lost:0};
        const f=c.fields[newKey], was=a[oldKey]!=null, will=b[newKey]!=null;
        if(was)f.before++; if(will)f.after++; if(!was&&will)f.recovered++; if(was&&!will) {
          f.lost++;
          if(kind==='Stock'&&newKey==='projectedEvEbitda') {
            const invalid=oldDa.get(ticker+'|'+a.published_capital_date)==='DepreciationAndAmortization';
            (invalid?invalidEvLost:validEvLost).push(ticker);
          }
        }
      }
    }
    log('COVERAGE '+JSON.stringify(coverage));
    for (const ticker of ['MSFT','AAPL','AVGO','AMZN','NVDA','JPM','WMT']) {
      const a=before.get(ticker), b=projected.get(ticker);
      log('ISSUER '+ticker+' '+JSON.stringify({before:a,after:b?{revenue:b.revenueTtm,eps:b.epsDilutedTtm,netIncome:b.netIncomeTtm,ttm:b.ttmEndDate,fcf:b.freeCashFlow,fcfFiscalYearEnd:b.fcfFiscalYearEnd,salesGrowth3y:b.salesGrowth3y,salesGrowth5y:b.salesGrowth5y,revenueFiscalYearEnd:b.revenueFiscalYearEnd,evEbitda:b.projectedEvEbitda,ebitda:b.ebitda,fiscalEvAdjustment:b.fiscalEvAdjustment,roic:b.roic,epsGrowth3y:b.epsGrowth3y,epsGrowth5y:b.epsGrowth5y,capitalFiscalYearEnd:b.capitalFiscalYearEnd,epsFiscalYearEnd:b.epsFiscalYearEnd}:null}));
    }
    log('EV_SOURCE_RETIREMENTS '+JSON.stringify({unsupportedPreviouslyPublished:invalidEvLost,validSourceLost:validEvLost}));
    if (DRY && (!companyFactsArchive || LIMIT)) {
      log('[DRY] limited or non-archive diagnostic only; no release acceptance; nothing written');
      return {ok:true,written:0,derived:counts.rows,...counts,derivedCounts,coverage,validEvLost,invalidEvLost};
    }
    // Production apply must recompute the coverage projection from this exact
    // archive and current production snapshot BEFORE the first fact/metric write.
    const stockCoverage = coverage.Stock?.fields || coverage.common?.fields;
    // This report uses the same actual asset_type that governs the repair.
    if (!stockCoverage || ['revenueTtm','netIncomeTtm','epsDilutedTtm','freeCashFlow','salesGrowth3y','salesGrowth5y'].some(key =>
      !stockCoverage[key] || stockCoverage[key].after < stockCoverage[key].before)) {
      return {ok:false,reason:'stock-core-coverage-regression',coverage};
    }
    if(['roic','epsGrowth3y','epsGrowth5y'].some(key=>!stockCoverage[key]||stockCoverage[key].after<1||stockCoverage[key].after<stockCoverage[key].before) ||
      !stockCoverage.projectedEvEbitda || stockCoverage.projectedEvEbitda.after<1 ||
      validEvLost.length || stockCoverage.projectedEvEbitda.after<stockCoverage.projectedEvEbitda.before-invalidEvLost.length)
      return {ok:false,reason:'fiscal-quality-coverage-regression',coverage,validEvLost,invalidEvLost};
    if (DRY) { log('\n[DRY] nothing written'); return {ok:true, written:0, derived:counts.rows, ...counts, derivedCounts,coverage,validEvLost,invalidEvLost}; }
  }

  const n = await storeFacts(factsToStore.filter(f => f.source !== COMPANYFACTS_SOURCE || freshKeys.has([f.ticker,f.concept,f.periodEnd].join('|'))));
  log('facts stored '+n);
  for (let i=0;i<retractedFiscal.length;i+=300) {
    const batch=retractedFiscal.slice(i,i+300).map(f=>sql`(${f.ticker},${f.concept},${f.periodEnd}::date)`);
    await db.execute(sql`delete from sec_xbrl_facts where source=${COMPANYFACTS_SOURCE}
      and (ticker,concept,period_end) in (${sql.join(batch,sql`, `)})`);
  }
  log('retracted obsolete selected fiscal facts '+retractedFiscal.length);

  // ⚠️ CAPTURED BEFORE THE FIRST WRITE, NOT AFTER THE LAST. The sweep below deletes the values on every
  // 'sec' row older than this mark, and the write loop takes minutes — so a mark taken at the END would
  // sit after the early batches' own now() and sweep the rows this run had just written.
  const RUN_START = new Date();
  let wrote = 0;
  for (let i = 0; i < writes.length; i += 300) {
    const batch = writes.slice(i, i + 300);
    // ⚠️ revenue_ttm IS WRITTEN FROM THE SEC TTM AS WELL AS revenue_ttm_sec, and the duplication is
    // deliberate. The Screener computes P/S and EV/Sales from `revenue_ttm` — the column the retired
    // provider filled — so leaving it alone while stamping the row `source='sec'` published a Polygon
    // revenue under SEC provenance. One of the two columns has to be the published one; this makes both
    // the same SEC figure rather than leaving a second, older answer sitting behind the first.
    const values = batch.map(({ ticker, d }) => sql`(${ticker}, ${d.revenueTtm}, ${d.revenueTtm}, ${d.netIncomeTtm},
      ${d.epsDilutedTtm}, ${d.epsBasicTtm}, ${d.epsDilutedTtm}, ${d.equity}, ${d.cash},
      ${d.assets}, ${d.liabilities}, ${d.assetsCurrent}, ${d.liabilitiesCurrent}, ${d.inventory},
      ${d.grossProfitTtm}, ${d.grossProfitBasis}, ${d.totalDebt}, ${d.totalDebtBasis},
      ${d.grossMargin}, ${d.operMargin}, ${d.netMargin}, ${d.roe}, ${d.roa},
      ${d.currentRatio}, ${d.quickRatio}, ${d.debtEquity}, ${d.ltDebtEquity},
      ${d.revGrowthTtm}, ${d.epsGrowthTtm}, ${d.salesGrowthQoq}, ${d.epsGrowthQoq},
      ${d.salesGrowth3y}, ${d.salesGrowth5y}, ${d.revenueFiscalYearEnd}::date, ${d.fcfFiscalYearEnd}::date,
      ${d.ebitda}, ${d.fiscalEvAdjustment}, ${d.roic}, ${d.epsGrowth3y}, ${d.epsGrowth5y}, ${d.capitalFiscalYearEnd}::date, ${d.epsFiscalYearEnd}::date,
      ${d.operatingCashFlow}, ${d.capex}, ${d.freeCashFlow}, ${d.peBasis}, ${d.ttmEndDate}::date,
      ${FUNDAMENTALS_SOURCE}, now())`);
    await db.execute(sql`
      insert into screener_fundamentals
        (ticker, revenue_ttm_sec, revenue_ttm, net_income_ttm, eps_diluted_ttm, eps_basic_ttm, eps_ttm,
         equity, cash, assets, liabilities, assets_current, liabilities_current, inventory,
         gross_profit_ttm, gross_profit_basis, total_debt, total_debt_basis,
         gross_margin, oper_margin, net_margin, roe, roa,
         current_ratio, quick_ratio, debt_equity, lt_debt_equity,
         rev_growth_ttm, eps_growth_ttm, sales_growth_qoq, eps_growth_qoq,
         sales_growth_3y, sales_growth_5y, revenue_fiscal_year_end, fcf_fiscal_year_end,
         ebitda, fiscal_ev_adjustment, roic, eps_growth_3y, eps_growth_5y, capital_fiscal_year_end, eps_fiscal_year_end,
         operating_cash_flow, capex, free_cash_flow, pe_basis, ttm_end_date, source, updated_at)
      values ${sql.join(values, sql`, `)}
      on conflict (ticker) do update set
        revenue_ttm_sec = excluded.revenue_ttm_sec, revenue_ttm = excluded.revenue_ttm,
        net_income_ttm = excluded.net_income_ttm,
        eps_diluted_ttm = excluded.eps_diluted_ttm, eps_basic_ttm = excluded.eps_basic_ttm,
        eps_ttm = excluded.eps_ttm, equity = excluded.equity, cash = excluded.cash,
        assets = excluded.assets, liabilities = excluded.liabilities,
        assets_current = excluded.assets_current, liabilities_current = excluded.liabilities_current,
        inventory = excluded.inventory,
        gross_profit_ttm = excluded.gross_profit_ttm, gross_profit_basis = excluded.gross_profit_basis,
        total_debt = excluded.total_debt, total_debt_basis = excluded.total_debt_basis,
        gross_margin = excluded.gross_margin, oper_margin = excluded.oper_margin,
        net_margin = excluded.net_margin, roe = excluded.roe, roa = excluded.roa,
        current_ratio = excluded.current_ratio, quick_ratio = excluded.quick_ratio,
        debt_equity = excluded.debt_equity, lt_debt_equity = excluded.lt_debt_equity,
        rev_growth_ttm = excluded.rev_growth_ttm, eps_growth_ttm = excluded.eps_growth_ttm,
      sales_growth_qoq = excluded.sales_growth_qoq, eps_growth_qoq = excluded.eps_growth_qoq,
        operating_cash_flow = excluded.operating_cash_flow, capex = excluded.capex,
        free_cash_flow = excluded.free_cash_flow, pe_basis = excluded.pe_basis,
        ttm_end_date = excluded.ttm_end_date, source = excluded.source, updated_at = now(),
        -- ⚠️ THE COLUMNS THIS PIPELINE CANNOT COMPUTE ARE CLEARED, NOT LEFT ALONE.
        --
        -- This is the defect that made the change necessary. The upsert set source='sec' on a row that
        -- still held the retired provider's values in every column the SEC derivation did not write, and
        -- the Screener's read gate — which trusts that column and nothing else — then served them as SEC
        -- figures. Measured before this change: 4,104 of 6,422 'sec' rows carried at least one such
        -- value, across margins, ROE/ROA, both liquidity ratios, both leverage ratios and every growth
        -- field. Writing a row now means owning ALL of it; a metric we cannot derive reads "—".
        ebitda = excluded.ebitda, fiscal_ev_adjustment = excluded.fiscal_ev_adjustment, roic = excluded.roic,
        eps_growth_3y = excluded.eps_growth_3y, sales_growth_3y = excluded.sales_growth_3y,
        eps_growth_5y = excluded.eps_growth_5y, sales_growth_5y = excluded.sales_growth_5y,
        capital_fiscal_year_end = excluded.capital_fiscal_year_end, eps_fiscal_year_end = excluded.eps_fiscal_year_end,
        revenue_fiscal_year_end = excluded.revenue_fiscal_year_end,
        fcf_fiscal_year_end = excluded.fcf_fiscal_year_end,
        eps_growth_this_yr = NULL`);
    wrote += batch.length;
  }
  log(`\nscreener_fundamentals rows written ${wrote} with source '${FUNDAMENTALS_SOURCE}'`);

  // ── A ROW THIS RUN DID NOT WRITE MUST NOT KEEP SERVING WHAT AN EARLIER ONE LEFT THERE ──────────
  //
  // ⚠️ MEASURED, NOT ANTICIPATED. After the first full run of the extended pipeline, 6,556 rows were
  // written but 6,747 carried source='sec' — 191 rows from an earlier run that no longer resolve to a
  // CIK or no longer have facts. The read gate trusts the source column alone, so each of those was
  // still publishing the retired provider's margins, ROE, ratios and growth under SEC provenance: the
  // exact defect this change exists to end, surviving in the rows nobody wrote.
  //
  // `updated_at < RUN_START` is what distinguishes them, because every row written above set now().
  const swept = LIMIT ? {rowCount:0} : await db.execute(sql`
    update screener_fundamentals set
      revenue_ttm = NULL, revenue_ttm_sec = NULL, net_income_ttm = NULL,
      eps_ttm = NULL, eps_diluted_ttm = NULL, eps_basic_ttm = NULL,
      equity = NULL, cash = NULL, assets = NULL, liabilities = NULL,
      assets_current = NULL, liabilities_current = NULL, inventory = NULL,
      gross_profit_ttm = NULL, gross_profit_basis = NULL,
      total_debt = NULL, total_debt_basis = NULL, ebitda = NULL,
      gross_margin = NULL, oper_margin = NULL, net_margin = NULL, roe = NULL, roa = NULL, roic = NULL,
      current_ratio = NULL, quick_ratio = NULL, debt_equity = NULL, lt_debt_equity = NULL,
      rev_growth_ttm = NULL, eps_growth_ttm = NULL,
      eps_growth_qoq = NULL, sales_growth_qoq = NULL,
      eps_growth_3y = NULL, sales_growth_3y = NULL, eps_growth_5y = NULL, sales_growth_5y = NULL,
      eps_growth_this_yr = NULL,
      operating_cash_flow = NULL, capex = NULL, free_cash_flow = NULL,
      revenue_fiscal_year_end = NULL, fcf_fiscal_year_end = NULL,
      capital_fiscal_year_end = NULL, eps_fiscal_year_end = NULL, fiscal_ev_adjustment = NULL,
      pe_basis = NULL, ttm_end_date = NULL, updated_at = now()
    where source = ${FUNDAMENTALS_SOURCE} and updated_at < ${RUN_START.toISOString()}::timestamptz`);
  log(`stale 'sec' rows cleared (not written by this run): ${swept.rowCount ?? swept.rows?.length ?? 0}`);

  // ⚠️ SHARES AND MARKET CAP GO TO screener_meta, which is where the Screener and the ticker page already
  // read them from, and only for rows whose provenance is already approved — a market cap written onto an
  // unknown-provenance row would be served by nothing and confuse the next audit.
  let metaWrote = 0;
  const withCap = companyFactsArchive ? [] : writes.filter((w) => w.d.sharesOutstanding != null && !CAP_REFERENCE_TICKERS.has(w.ticker));
  for (let i = 0; i < withCap.length; i += 300) {
    const batch = withCap.slice(i, i + 300);
    const values = batch.map(({ ticker, d }) => sql`(${ticker}, ${d.sharesOutstanding}, ${d.marketCap}, 'sec+tiingo', now())`);
    await db.execute(sql`
      insert into screener_meta (ticker, shares_out, market_cap, source, updated_at)
      values ${sql.join(values, sql`, `)}
      on conflict (ticker) do update set
        shares_out = excluded.shares_out, market_cap = excluded.market_cap,
        source = excluded.source, updated_at = now()
      where screener_meta.source = excluded.source`);
    metaWrote += batch.length;
  }
  log(`screener_meta rows updated with SEC shares/market cap ${metaWrote}`);

  return { ok: true, derived: counts.rows, written: wrote, swept: swept.rowCount ?? 0,
    metaWritten: metaWrote, ...counts, derivedCounts };
}

