// Why does a security have candle history but no bar on the latest completed session? READ ONLY.
//
// ⚠️ THE FIRST VERSION OF THIS CALLED ANY HISTORICAL 2.01 OR 3.01 A DELISTING, AND THAT IS WRONG.
//
//   item 2.01  "Completion of Acquisition or Disposition of Assets" — filed by the ACQUIRER as well
//              as the target, and by anyone who bought or sold a plant, a subsidiary or a portfolio.
//              A company that buys something is the opposite of a company that stops trading.
//   item 3.01  "Notice of Delisting or Failure to Satisfy a Continued Listing Rule or Transfer of
//              Listing" — three different events in one item code. A bid-price deficiency that is
//              later cured, and a move from NYSE to Nasdaq, both file 3.01 and both keep trading.
//
// So neither item is evidence on its own, and an undated LIKE over the whole filing history is not
// evidence at all. What this now requires is SECURITY-SPECIFIC EVIDENCE OF ACTUAL REMOVAL:
//
//   1. the filing must be dated, and the security's bars must have STOPPED AROUND IT. Bars that
//      continue past a 3.01 are the definition of a cured deficiency or an exchange transfer, and
//      bars that continue past a 2.01 are the definition of an acquirer.
//   2. Form 25 / 25-NSE — the exchange's application to strike the security from listing — is the
//      only self-sufficient signal, and even it is checked against the last bar, because a Form 25
//      for a warrant or preferred class does not delist the common.
//   3. item 2.01 counts ONLY when the same issuer also filed 3.01, 5.01 (change in control) or a
//      Form 25 within the same window. Acquisition + delisting notice + bars stopping is a completed
//      takeover; 2.01 alone is a Tuesday.
//   4. the filer's CIK must still be the CIK behind the ticker. A reassigned ticker inherits the
//      previous issuer's filing history, and that history says nothing about the new security.
//
// Confirmed facts and inferred causes are reported separately, because they are not the same kind of
// claim: "this issuer filed a Form 25 on 2026-12-02" is a fact, and "this looks like an ingestion
// failure" is a residual after the facts run out.
import { neon } from '@neondatabase/serverless';
import { pickSessionDates } from '../src/lib/market/session-quorum.mjs';
import { LICENSED_CANDLE_SOURCES_SQL } from '../src/lib/licensing/providers.mjs';
import { classifyStaleness } from '../src/lib/market/volume-staleness.mjs';

const s = neon(process.env.DATABASE_URL);
const SRC = LICENSED_CANDLE_SOURCES_SQL;
const LIQUID = 100000;
/** Calendar days a security may still print bars after a removal filing before the filing stops
 *  explaining its absence. Form 25 takes effect ten days after filing; twenty is generous. */
const WIND_DOWN_DAYS = 20;

// ⚠️ THE SAME COMPLETED-SESSION TEST AS THE PRODUCTION SCREENER, not max(date). A session that is
// half-ingested has a date and almost no rows, and treating it as "latest" would report the entire
// market as missing a bar.
const counted = (await s.query(`
  select date::text as date, count(*)::int as n from ticker_daily_candles
   where source = any(${SRC}) group by date order by date desc limit 30`))
  .map((r) => ({ date: r.date, n: Number(r.n) }));
const [latest] = pickSessionDates(counted, 1);
if (!latest) { console.log('no licensed sessions'); process.exit(0); }

const rows = await s.query(`
  with sessions as (
    select date, (row_number() over (order by date desc)) - 1 as gap
      from (select date from ticker_daily_candles
             where source = any(${SRC}) and date <= '${latest}'::date
             group by date order by date desc limit 400) d),
  last_bar as (
    select ticker, max(date) d from ticker_daily_candles
     where source = any(${SRC}) group by ticker
    having max(date) < '${latest}'::date),
  -- ⚠️ ONE PASS PER FILING TABLE, JOINED. Correlated EXISTS per stale ticker timed out the HTTP
  -- driver; a monitor's cost must not grow with the number of problems it finds.
  -- The CIK behind the ticker today is the one on its most recent filing.
  cik_now as (
    select distinct on (e.ticker) e.ticker, e.cik
      from eightk_filings e join last_bar l on l.ticker = e.ticker
     order by e.ticker, e.filed_at desc),
  form25 as (
    select e.ticker, min(e.filed_at)::date d, max(e.cik) cik
      from eightk_filings e join last_bar l on l.ticker = e.ticker
     where e.items in ('25', '25-NSE') group by e.ticker),
  i301 as (
    select e.ticker, min(e.filed_at)::date d, max(e.cik) cik
      from eightk_filings e join last_bar l on l.ticker = e.ticker
     where ',' || e.items || ',' like '%,3.01,%' group by e.ticker),
  i201 as (
    select e.ticker, min(e.filed_at)::date d, max(e.cik) cik
      from eightk_filings e join last_bar l on l.ticker = e.ticker
     where ',' || e.items || ',' like '%,2.01,%' group by e.ticker),
  i501 as (
    select e.ticker, min(e.filed_at)::date d
      from eightk_filings e join last_bar l on l.ticker = e.ticker
     where ',' || e.items || ',' like '%,5.01,%' group by e.ticker),
  -- ⚠️ HAS THIS SYMBOL BEEN REPLACED? The same CIK filing under a DIFFERENT ticker after this
  -- ticker's last bar is a symbol change (FULC->SLTE, TGL->TSGB, INDV->SUPN). The guard refuses a
  -- prefix relationship or a shared four-character stem, because one CIK also covers the warrants and
  -- the preferreds (LUCY/LUCYW, DGICA/DGICB) and a warrant's 8-K must not retire the common.
  succ as (
    select distinct cn.ticker from cik_now cn
      join last_bar l on l.ticker = cn.ticker
      join eightk_filings e2 on e2.cik = cn.cik and e2.ticker <> cn.ticker
     where e2.filed_at::date > l.d
       and not (length(cn.ticker) >= 3 and e2.ticker like cn.ticker || '%')
       and not (length(e2.ticker) >= 3 and cn.ticker like e2.ticker || '%')
       and not (length(cn.ticker) >= 4 and length(e2.ticker) >= 4
                and left(cn.ticker, 4) = left(e2.ticker, 4))),
  filing8k as (
    select e.ticker, max(e.filed_at)::date d from eightk_filings e
     join last_bar l on l.ticker = e.ticker
     where e.filed_at > now() - interval '120 days' group by e.ticker),
  filing4 as (
    select i.ticker, max(i.filing_date)::date d from insider_trades i
     join last_bar l on l.ticker = i.ticker
     where i.filing_date > current_date - 120 group by i.ticker)
  select l.ticker, l.d::text as last_bar, coalesce(sg.gap, 999)::int as gap_sessions,
         ss.company, ss.price, ss.avg_vol, ss.asset_type, ss.market_cap,
         f25.d::text as form25_at, i3.d::text as item301_at, i2.d::text as item201_at,
         i5.d::text as item501_at,
         f8.d::text as last_8k, f4.d::text as last_form4,
         cn.cik as cik_now, f25.cik as cik_25, i3.cik as cik_301, i2.cik as cik_201,
         (sc.ticker is not null) as symbol_changed,
         (select string_agg(distinct e2.ticker, ' ') from eightk_filings e2
           where e2.cik = cn.cik and e2.ticker <> l.ticker and e2.filed_at::date > l.d) as successors,
         (cn.ticker is null) as no_8k_history
    from last_bar l
    left join succ sc on sc.ticker = l.ticker
    left join screener_stocks ss on ss.ticker = l.ticker
    left join sessions sg on sg.date = l.d
    left join cik_now cn on cn.ticker = l.ticker
    left join form25 f25 on f25.ticker = l.ticker
    left join i301 i3 on i3.ticker = l.ticker
    left join i201 i2 on i2.ticker = l.ticker
    left join i501 i5 on i5.ticker = l.ticker
    left join filing8k f8 on f8.ticker = l.ticker
    left join filing4 f4 on f4.ticker = l.ticker`);

const days = (a, b) => Math.round((new Date(a) - new Date(b)) / 86400000);
/** Did the security keep printing bars well past this filing? Then the filing did not remove it. */
const barsContinuedPast = (lastBar, filedAt) => filedAt && days(lastBar, filedAt) > WIND_DOWN_DAYS;
const sameIssuer = (a, b) => !a || !b || String(a) === String(b);

// ── Confirmed removal, with the evidence that confirms it ────────────────────────────────────────
function removalEvidence(r) {
  // 1. Form 25 / 25-NSE, for this issuer, with the bars stopping around it.
  if (r.form25_at && sameIssuer(r.cik_now, r.cik_25) && !barsContinuedPast(r.last_bar, r.form25_at)) {
    return { fact: `Form ${r.form25_at === r.item301_at ? '25' : '25'} filed ${r.form25_at}`, kind: 'form_25' };
  }
  // 2. Completed acquisition: 2.01 corroborated by a delisting notice or a change in control.
  const corroborated = r.item201_at && (r.item301_at || r.item501_at || r.form25_at);
  if (corroborated && sameIssuer(r.cik_now, r.cik_201) && !barsContinuedPast(r.last_bar, r.item201_at)) {
    const also = [r.item301_at && '3.01', r.item501_at && '5.01', r.form25_at && 'Form 25'].filter(Boolean);
    return { fact: `item 2.01 ${r.item201_at} with ${also.join(' + ')}`, kind: 'acquisition' };
  }
  // 3. A delisting notice whose security never traded again.
  if (r.item301_at && sameIssuer(r.cik_now, r.cik_301) && !barsContinuedPast(r.last_bar, r.item301_at)) {
    return { fact: `item 3.01 ${r.item301_at}, no bar since ${r.last_bar}`, kind: 'delist_notice' };
  }
  return null;
}

const classed = rows.map((r) => {
  const ev = removalEvidence(r);
  // ⚠️ WHAT THE OLD RULE WOULD HAVE SAID, kept so the correction can be counted rather than asserted.
  const loose = !!(r.form25_at || r.item301_at || r.item201_at);
  const issuerFiling = !!(r.last_8k || r.last_form4);
  const staleness = classifyStaleness({
    hasCurrentBar: false,
    gapSessions: Number(r.gap_sessions),
    delistSignal: !!ev,
    symbolChanged: r.symbol_changed === true,
    issuerFiling,
    baselineComplete: true,
  });
  return { ...r, ev, loose, issuerFiling, staleness,
    liquid: Number(r.avg_vol || 0) >= LIQUID,
    eligible: r.asset_type === 'Stock' && Number(r.price) >= 1 && Number(r.avg_vol || 0) >= LIQUID };
});

const tally = (list, key) => [...list.reduce((m, r) => m.set(r[key], (m.get(r[key]) || 0) + 1), new Map())]
  .sort((a, b) => b[1] - a[1]);

console.log(`\n  latest completed licensed session: ${latest}  (quorum-selected, not max(date))`);
console.log(`  securities with candle history and no bar on it: ${classed.length}\n`);

console.log('  ── CONFIRMED FACTS: removal evidence specific to the security ──');
const confirmed = classed.filter((r) => r.ev);
for (const [kind, n] of tally(confirmed.map((r) => ({ k: r.ev.kind })), 'k')) {
  console.log(`    ${String(n).padStart(4)}  ${kind}`);
}
console.log(`    ${String(confirmed.length).padStart(4)}  confirmed removed from listing`);

console.log('\n  ── CORRECTION vs the undated LIKE rule ──');
const wrongly = classed.filter((r) => r.loose && !r.ev);
console.log(`    ${String(classed.filter((r) => r.loose).length).padStart(4)}  would have been called delisted by "items like 2.01/3.01/25"`);
console.log(`    ${String(confirmed.length).padStart(4)}  survive security-specific, dated evidence`);
console.log(`    ${String(wrongly.length).padStart(4)}  RECLASSIFIED — filing present, removal not established`);
for (const r of wrongly.filter((x) => x.liquid).sort((a, b) => b.avg_vol - a.avg_vol).slice(0, 25)) {
  const why = [
    r.item201_at && !r.item301_at && !r.item501_at && !r.form25_at && `2.01 ${r.item201_at} alone (asset deal or acquirer)`,
    r.item301_at && barsContinuedPast(r.last_bar, r.item301_at) && `3.01 ${r.item301_at} then ${days(r.last_bar, r.item301_at)}d of bars (cured or transferred)`,
    r.form25_at && barsContinuedPast(r.last_bar, r.form25_at) && `Form 25 ${r.form25_at} then ${days(r.last_bar, r.form25_at)}d of bars (other class)`,
    !sameIssuer(r.cik_now, r.cik_25 || r.cik_301 || r.cik_201) && 'filer CIK is not the ticker\'s current CIK (reuse)',
  ].filter(Boolean)[0] || 'no dated evidence of removal';
  console.log(`      ${String(r.ticker).padEnd(7)} gap ${String(r.gap_sessions).padStart(3)}  ${why}`);
}

// ⚠️ A RECLASSIFICATION ONLY MATTERS IF THE PUBLISHED OUTCOME CHANGES. 'delisted', 'inactive' and
// 'suspended' all clear the average; only 'vendor_gap_recent' keeps it. So count the securities whose
// POLICY changed, not the ones whose label changed.
const outcomeChanged = wrongly.filter((r) => r.staleness === 'vendor_gap_recent');
console.log(`    ${String(outcomeChanged.length).padStart(4)}  of those also change published outcome (now keep their average):`
  + ` ${outcomeChanged.map((r) => r.ticker).join(' ') || '—'}`);

console.log('\n  ── INFERRED CAUSES: the residual after the facts run out ──');
for (const [k, n] of tally(classed, 'staleness')) {
  const liq = classed.filter((r) => r.staleness === k && r.liquid).length;
  const elig = classed.filter((r) => r.staleness === k && r.eligible).length;
  console.log(`    ${String(n).padStart(4)}  ${k.padEnd(20)} ${String(liq).padStart(4)} liquid  ${String(elig).padStart(3)} eligible`);
}

const attention = classed.filter((r) => r.eligible && r.staleness !== 'delisted');
console.log(`\n  ── ELIGIBLE FOR MARKET DISCOVERY AND NOT CONFIRMED REMOVED (${attention.length}) ──`);
console.log(`  ${'sym'.padEnd(7)} ${'gap'.padStart(4)} ${'avg_vol'.padStart(12)} ${'last bar'.padEnd(11)} ${'class'.padEnd(18)} evidence`);
for (const r of attention.sort((a, b) => b.avg_vol - a.avg_vol)) {
  const ev = [r.form25_at && `25@${r.form25_at}`, r.item301_at && `3.01@${r.item301_at}`,
    r.item201_at && `2.01@${r.item201_at}`, r.last_form4 && `F4@${r.last_form4}`,
    r.last_8k && `8K@${r.last_8k}`].filter(Boolean).join(' ') || 'none';
  console.log(`  ${String(r.ticker).padEnd(7)} ${String(r.gap_sessions).padStart(4)} ${Number(r.avg_vol).toLocaleString().padStart(12)}`
    + ` ${String(r.last_bar).padEnd(11)} ${r.staleness.padEnd(18)} ${ev}`);
}
// ⚠️ THE NAMED ELEVEN, individually, because "nine are delisted" is a claim about specific securities
// and must be answerable security by security rather than as a count.
const WATCH = (process.env.STALE_WATCH || 'AES,TECH,OGN,PSNL,VAL,HZO,DSGR,IPXG,OMH,FULC,TGL').split(',');
console.log(`\n  ── NAMED SECURITIES, ONE VERDICT EACH ──`);
for (const t of WATCH) {
  const r = classed.find((x) => x.ticker === t);
  if (!r) { console.log(`  ${t.padEnd(7)} has a bar on ${latest} — not stale`); continue; }
  console.log(`  ${t.padEnd(7)} ${r.staleness.padEnd(18)} gap ${String(r.gap_sessions).padStart(3)}`
    + `  ${r.ev ? `CONFIRMED: ${r.ev.fact}`
        : r.symbol_changed ? `CONFIRMED: symbol replaced, now files as ${r.successors}`
        : r.no_8k_history ? 'BLIND: no 8-K history at all — a foreign private issuer files 6-K/20-F,'
          + ' which we do not ingest, so neither the removal tests nor the symbol-change test can see it'
        : 'inferred: no dated removal evidence'}`);
}
console.log();
