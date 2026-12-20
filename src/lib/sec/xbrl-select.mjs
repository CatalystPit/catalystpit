// Pure, shared frame/companyfacts selection. Actual dates, not calendar labels, establish periods.
import { QUARTERLY_KEYS } from './xbrl-concepts.mjs';
import { resolveChain, validateDuration, validateInstant, deriveFourthQuarter, fiscalLabel, detectFiscalYearEndMonth } from './xbrl-facts.mjs';
const FACT_SOURCE = 'sec:xbrl-frames';
/**
 * Turn fetched frames into validated per-ticker facts.
 *
 * `cikToTickers` maps a CIK to the ticker(s) we publish for it — a CIK can carry several share classes,
 * and each gets its own row because each has its own price.
 */
export function selectFacts({ frames, cikToTickers, keepAnnual = false }) {
  // candidates[cik][concept][periodEnd] = [{ tag, chainIndex, fact }]
  const byCik = new Map();
  const add = (cik, concept, kind, unit, taxonomy, tag, chainIndex, frame, row, want) => {
    const v = Number(row?.val);
    if (row?.val == null || row.val === '' || !Number.isFinite(v)) return;
    const fact = { start: row.start ?? null, end: row.end, val: v, accn: row.accn ?? null, loc: row.loc ?? null };
    // ⚠️ VALIDATED BEFORE IT IS EVEN A CANDIDATE. A YTD fact must not reach chain resolution, where it
    // could win on recency and be stored as a quarter.
    const check = kind === 'instant' ? validateInstant(fact) : validateDuration(fact, want);
    if (!check.ok) return;
    if (!byCik.has(cik)) byCik.set(cik, new Map());
    const concepts = byCik.get(cik);
    if (!concepts.has(concept)) concepts.set(concept, new Map());
    const periods = concepts.get(concept);
    if (!periods.has(row.end)) periods.set(row.end, []);
    periods.get(row.end).push({ tag, chainIndex, taxonomy, unit, kind, frame, fact });
  };

  for (const f of frames.quarterly) {
    for (const row of f.rows) add(row.cik, f.concept, 'duration', f.unit, f.taxonomy, f.tag, f.chainIndex, f.frame, row, 'quarter');
  }
  for (const f of frames.instant) {
    for (const row of f.rows) add(row.cik, f.concept, 'instant', f.unit, f.taxonomy, f.tag, f.chainIndex, f.frame, row, 'instant');
  }
  for (const f of frames.annual) {
    for (const row of f.rows) add(row.cik, f.concept, 'duration', f.unit, f.taxonomy, f.tag, f.chainIndex, f.frame, row, 'annual');
  }
  // ⚠️ ANNUAL FACTS FOR QUARTERLY CONCEPTS GO IN A SEPARATE MAP, NEVER ALONGSIDE THE QUARTERS. If an
  // annual revenue fact were stored under the same (concept, period_end) key as a quarter it would win on
  // recency and be served as "this quarter's revenue" — a 12-month number labelled as three months, which
  // is the exact failure mode this module exists to prevent. They are only ever an INPUT to the Q4
  // derivation.
  const annualForQ = new Map();   // cik -> concept -> [{tag, chainIndex, fact}]
  for (const f of frames.annualForQuarterly || []) {
    for (const row of f.rows) {
      const v = Number(row?.val);
      if (row?.val == null || row.val === '' || !Number.isFinite(v) || !row.start || !row.end) continue;
      const fact = { start: row.start, end: row.end, val: v, accn: row.accn ?? null };
      if (!validateDuration(fact, 'annual').ok) continue;
      if (!annualForQ.has(row.cik)) annualForQ.set(row.cik, new Map());
      const m = annualForQ.get(row.cik);
      if (!m.has(f.concept)) m.set(f.concept, []);
      m.get(f.concept).push({ tag: f.tag, chainIndex: f.chainIndex, taxonomy: f.taxonomy, unit: f.unit, frame: f.frame, fact });
    }
  }

  if (keepAnnual) for (const cik of annualForQ.keys()) if (!byCik.has(cik)) byCik.set(cik,new Map());
  const out = [];
  for (const [cik, concepts] of byCik) {
    const tickers = cikToTickers.get(Number(cik)) || [];
    if (!tickers.length) continue;

    // ⚠️ THE FISCAL-YEAR-END MONTH COMES FROM ANNUAL PERIOD ENDS ONLY. The first version mixed in
    // quarterly ends, which cluster on all four quarter-end months, and the mode of that mixture is
    // meaningless — it reported Apple's FYE as June and Microsoft's as March, both off by a quarter. An
    // annual fact's end IS the fiscal year end, so only those are evidence.
    const annualEnds = [];
    for (const [concept, list] of (annualForQ.get(Number(cik)) || new Map())) {
      for (const c of list) annualEnds.push(c.fact.end);
    }
    for (const k of ['operatingCashFlow', 'capex']) {
      if (concepts.has(k)) for (const end of concepts.get(k).keys()) annualEnds.push(String(end));
    }
    const fyeMonth = detectFiscalYearEndMonth(annualEnds);

    // ⚠️ DERIVE THE FOURTH QUARTER BEFORE EMITTING. Without this every TTM in the product is refused.
    if (keepAnnual) {
      for (const [concept, annuals] of (annualForQ.get(Number(cik)) || new Map())) {
        for (const end of [...new Set(annuals.map(a=>a.fact.end))]) {
          const a = resolveChain(annuals.filter(a=>a.fact.end===end));
          if (!a) continue;
          const annualKey = "annual:"+concept;
          if (!concepts.has(annualKey)) concepts.set(annualKey,new Map());
          concepts.get(annualKey).set(end,[{...a,kind:"duration"}]);
        }
      }
    }
    for (const key of keepAnnual ? [] : QUARTERLY_KEYS) {
      const periods = concepts.get(key);
      const annuals = (annualForQ.get(Number(cik)) || new Map()).get(key) || [];
      if (!periods || !annuals.length) continue;
      const quarters = [...periods.entries()].map(([end, cands]) => {
        const w = resolveChain(cands);
        return w ? { start: w.fact.start, end, val: w.fact.val, accn: w.fact.accn, tag: w.tag } : null;
      }).filter(Boolean);
      // One derivation per fiscal year the annual facts cover.
      for (const end of [...new Set(annuals.map(a => a.fact.end))].sort()) {
        const a = resolveChain(annuals.filter(a => a.fact.end === end));
        if (!a) continue;
        if (periods.has(a.fact.end)) continue;            // a real Q4 exists; never overwrite it
        const d = deriveFourthQuarter({
          annual: { ...a.fact, tag: a.tag },
          quarters,
        });
        if (!d) continue;
        periods.set(d.end, [{
          tag: a.tag, chainIndex: a.chainIndex, taxonomy: a.taxonomy, unit: a.unit, kind: 'duration',
          frame: a.frame, fact: { start: d.start, end: d.end, val: d.val, accn: d.accn }, derived: true,
        }]);
      }
    }

    for (const [concept, periods] of concepts) {
      for (const [periodEnd, cands] of periods) {
        const winner = resolveChain(cands.map((c) => ({ ...c, fact: c.fact })));
        if (!winner) continue;
        for (const ticker of tickers) {
          out.push({
            ticker,
            cik: Number(cik),
            concept,
            taxonomy: winner.taxonomy,
            tag: winner.tag,
            unit: winner.unit,
            kind: winner.kind,
            periodStart: winner.fact.start,
            periodEnd,
            fiscalLabel: winner.kind === 'instant' ? null : fiscalLabel(periodEnd, fyeMonth),
            val: winner.fact.val,
            accn: winner.fact.accn,
            frame: winner.frame,
            // ⚠️ A DERIVED QUARTER SAYS SO IN ITS OWN PROVENANCE. The accession is the 10-K the annual
            // figure came from, which is correct and is not the whole story; 'sec:xbrl-derived-q4' is.
            source: winner.derived ? 'sec:xbrl-derived-q4' : FACT_SOURCE,
            fyeMonth,
          });
        }
      }
    }
  }
  return out;
}

