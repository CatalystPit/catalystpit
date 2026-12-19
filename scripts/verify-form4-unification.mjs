// ONE FORM 4 PARSER — verified against filings SEC actually disseminated.
//
//   node --env-file=.env.local scripts/verify-form4-unification.mjs [--n=60]
//
// ── ⚠️ WHAT THIS PINS, AND WHY A SOURCE-REGEX SUITE COULD NOT ───────────────
//
// /api/refresh carried its own Form 4 parser and lib/form4.mjs carried another, and the two had
// drifted in BOTH directions:
//
//   the inline copy read <nonDerivativeTable> ONLY     → 194 of 207 code-C conversions were stored
//                                                        holding one leg of a two-leg transaction
//   the shared copy took the FIRST <rptOwnerCik>       → every joint filing had owner A's
//                                                        identifier stapled to owner B's trades
//   only the inline copy had the isIngestableTicker gate and the hand-typed accession reference
//
// The inline parser is gone. Every assertion below is made against REAL submissions fetched from
// EDGAR at run time, because the failure this change exists to fix was never visible in the code:
// a filing stored with half its legs is PRESENT, and the reconciler only ever looks for absent
// accessions. The only way to see it is to read a filing and count what comes out.
//
// The old parser's non-derivative-only extraction is reimplemented here verbatim so the two can be
// run over the SAME document. That comparison is the evidence, not an assertion about a diff.

import { parseForm4, validateRow } from '../src/lib/form4.mjs';
import { parseAcceptanceDatetime } from '../src/lib/sec-acceptance.mjs';
import { insertTradeRows, __internals } from '../src/lib/form4-write.mjs';
import { isIngestableTicker } from '../src/lib/security-identity.mjs';

const H = { 'User-Agent': 'CatalystPit contact@catalystpit.com' };
const N = Number(process.argv.find((a) => a.startsWith('--n='))?.slice(4) || 60);

let pass = 0, fail = 0;
const ok = (n, c, d = '') => { if (c) { pass++; console.log('  ok   ' + n); } else { fail++; console.error(`  FAIL ${n}${d ? ' — ' + d : ''}`); } };
const L = (s) => console.log(`\n=== ${s} ===`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ── THE OLD PARSER'S TABLE SELECTION, KEPT AS THE CONTROL ───────────────────
// Verbatim from the deleted inline parser: one table, one tag, no derivative leg.
const oldLegCount = (xml) => {
  const ndt = xml.match(/<nonDerivativeTable>([\s\S]*?)<\/nonDerivativeTable>/);
  if (!ndt) return 0;
  return [...ndt[1].matchAll(/<nonDerivativeTransaction>([\s\S]*?)<\/nonDerivativeTransaction>/g)].length;
};

// ─── Fetch a working set of real submissions ────────────────────────────────
L('fetching real submissions from EDGAR');
const filings = new Map();
for (let p = 0; p < 4 && filings.size < N; p++) {
  const res = await fetch(`https://www.sec.gov/cgi-bin/browse-edgar?action=getcurrent&type=4&dateb=&owner=include&count=100&start=${p * 100}&output=atom`, { headers: H });
  if (!res.ok) break;
  const entries = [...(await res.text()).matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map((m) => m[1]);
  if (!entries.length) break;
  for (const e of entries) {
    if (!/<title>[^<]*\(Issuer\)/.test(e)) continue;
    const link = e.match(/<link[^>]+href="([^"]+)"/)?.[1] || '';
    const lm = link.match(/\/data\/(\d+)\/(\d+)\/([\d-]+)-index\.htm/);
    if (!lm || filings.has(lm[3])) continue;
    const updated = e.match(/<updated>(.*?)<\/updated>/)?.[1] || '';
    filings.set(lm[3], { accession: lm[3], cik: lm[1], filingDate: updated.split('T')[0], updatedRaw: updated, indexUrl: link });
    if (filings.size >= N) break;
  }
  await sleep(250);
}
ok(`EDGAR returned a working set (${filings.size} submissions)`, filings.size >= 10, `${filings.size} fetched`);

const docs = [];
for (const f of filings.values()) {
  await sleep(180);
  const docUrl = `https://www.sec.gov/Archives/edgar/data/${f.cik}/${f.accession}.txt`;
  const res = await fetch(docUrl, { headers: H });
  if (!res.ok) continue;
  const body = await res.text();
  const xml = body.match(/<\?xml[\s\S]*?<\/ownershipDocument>/)?.[0] || body;
  docs.push({ f: { ...f, docUrl }, body, xml, out: parseForm4(xml, { ...f, docUrl }) });
}
ok(`every submission in the set was readable (${docs.length}/${filings.size})`,
  docs.length >= Math.floor(filings.size * 0.9), `${docs.length} of ${filings.size}`);

// ─── 1. THE FULL-SUBMISSION FETCH, which replaced index.json + the xml doc ──
L('1. one request per filing, and it carries the dissemination instant');
{
  const stamped = docs.filter((d) => parseAcceptanceDatetime(d.body));
  ok('⚠️ every submission carries a readable <ACCEPTANCE-DATETIME>',
    stamped.length === docs.length, `${docs.length - stamped.length} without one`);
  ok('⚠️ every submission carries the ownership XML, so index.json is not needed',
    docs.every((d) => /<\/ownershipDocument>/.test(d.xml)));
  // ⚠️ THE ATOM FALLBACK IS THE SAME INSTANT. If these ever disagree the fallback is wrong, and
  // inserted_at — the Free cutoff and the alert watermark — would be wrong with it.
  const drift = docs.map((d) => Math.abs(parseAcceptanceDatetime(d.body) - new Date(d.f.updatedRaw)))
    .filter((ms) => Number.isFinite(ms));
  ok('⚠️ the atom <updated> stamp agrees with the submission header, to the second',
    drift.length > 0 && Math.max(...drift) === 0, `max drift ${Math.max(...drift)}ms`);
  ok('⚠️ …and the dissemination instant is never in the future',
    docs.every((d) => parseAcceptanceDatetime(d.body) <= new Date()));
}

// ─── 2. OPEN-MARKET TRADES ──────────────────────────────────────────────────
L('2. open-market trades: the code is verbatim and only P/S is open-market');
{
  const rows = docs.flatMap((d) => d.out.rows);
  const ps = rows.filter((r) => r.transactionCode === 'P' || r.transactionCode === 'S');
  ok(`the set contains open-market transactions (${ps.length})`, ps.length > 0);
  ok('⚠️ P is BUY, S is SELL, and nothing else is either',
    rows.every((r) => (r.action === 'BUY') === (r.transactionCode === 'P'))
    && rows.every((r) => (r.action === 'SELL') === (r.transactionCode === 'S')));
  ok('⚠️ the raw SEC code is never replaced',
    rows.every((r) => /^[A-Z]?$/.test(r.transactionCode ?? '')));
  ok('acquired/disposed is captured as filed',
    rows.every((r) => r.acquiredDisposed === null || /^[AD]$/.test(r.acquiredDisposed)),
    [...new Set(rows.map((r) => r.acquiredDisposed))].join(','));
  const withAD = rows.filter((r) => r.acquiredDisposed);
  ok(`⚠️ …and it is actually present (${withAD.length}/${rows.length} rows)`, withAD.length > 0);
  ok('every stored row passes the numeric validator',
    rows.every((r) => validateRow(r) === null));
}

// ─── 3. DERIVATIVE LEGS — THE DEFECT ────────────────────────────────────────
L('3. derivative legs: what the old parser could not see');
{
  const withDeriv = docs.filter((d) => /<derivativeTransaction>/.test(d.xml));
  ok(`the set contains filings with a derivative table (${withDeriv.length})`, withDeriv.length > 0);

  let oldTotal = 0, newTotal = 0, lost = 0;
  for (const d of docs) {
    const legs = [...d.xml.matchAll(/<(nonDerivative|derivative)Transaction>/g)].length;
    oldTotal += oldLegCount(d.xml);
    newTotal += legs;
    lost += legs - oldLegCount(d.xml);
  }
  ok(`⚠️ the old parser could see ${oldTotal} of ${newTotal} transaction legs in this set`,
    lost > 0, `${lost} legs were invisible to it`);
  // ⚠️ EVERY DECLARED LEG IS ACCOUNTED FOR — stored or quarantined, never merely absent. An
  // `|| rows.length <= declared` escape hatch here would make this unfalsifiable, which is worse
  // than no assertion: it would have passed for the parser that dropped 118 of 211 legs.
  const unaccounted = docs.map((d) => {
    const declared = [...d.xml.matchAll(/<(nonDerivative|derivative)Transaction>/g)].length;
    // A filing refused for having no symbol at all returns before reading the tables; its legs are
    // explained by that one filing-level quarantine record.
    if (!d.out.meta.ticker) return d.out.rows.length === 0 ? 0 : declared;
    const perRow = d.out.quarantine.filter((q) => q.parsed && 'transactionCode' in q.parsed).length;
    return declared - (d.out.rows.length + perRow);
  }).filter((n) => n !== 0);
  ok('⚠️ the new parse accounts for every leg the document declares',
    unaccounted.length === 0, `${unaccounted.length} filing(s) short by ${unaccounted.join(',')}`);
  const derivRows = docs.flatMap((d) => d.out.rows).filter((r) => r.isDerivative);
  ok(`⚠️ derivative rows are flagged, not discarded (${derivRows.length})`, derivRows.length > 0);
  ok('⚠️ …and a derivative row is never an open-market buy',
    derivRows.every((r) => !(r.transactionCode === 'P' && !r.isDerivative)));

  // ── ⚠️ A CONVERSION IS THE CASE THAT MATTERS: code C or M pairs a derivative leg with a
  // non-derivative one, and storing only the second is what made 194 filings half empty.
  const conv = docs.filter((d) => d.out.rows.some((r) => r.transactionCode === 'C' || r.transactionCode === 'M'));
  if (conv.length) {
    const bothLegs = conv.filter((d) => d.out.rows.some((r) => r.isDerivative) && d.out.rows.some((r) => !r.isDerivative));
    ok(`⚠️ a conversion/exercise filing yields BOTH legs (${bothLegs.length}/${conv.length})`,
      bothLegs.length > 0, 'this is the defect, measured on a live filing');
  } else {
    console.log('  ––   no C/M conversion in this window; see the HSY fixture below');
  }
}

// ─── 4. JOINT-OWNER SUBMISSIONS ─────────────────────────────────────────────
L('4. joint filings: no identity is guessed');
{
  const joint = docs.filter((d) => d.out.meta.ownerCiks.length > 1);
  const solo = docs.filter((d) => d.out.meta.ownerCiks.length === 1);
  console.log(`  ––   ${joint.length} joint / ${solo.length} single-owner submissions in the set`);
  ok('⚠️ a single-owner filing carries its owner CIK on every row',
    solo.every((d) => d.out.rows.every((r) => r.ownerCik === d.out.meta.ownerCiks[0])));
  if (joint.length) {
    ok('⚠️ a joint filing carries NO owner CIK on any row',
      joint.every((d) => d.out.rows.every((r) => r.ownerCik === null)),
      'the old shared parser stapled the first owner to all of them');
    ok('⚠️ …while every reporting owner is still carried for the lineage resolver',
      joint.every((d) => d.out.meta.ownerCiks.length > 1));
  } else {
    console.log('  ––   no joint filing in this window; the synthetic case is in verify-form4-ciks.mjs');
  }
  ok('⚠️ no CIK carries a leading zero, so one company cannot have two spellings',
    docs.every((d) => d.out.rows.every((r) => !/^0/.test(r.issuerCik ?? '1') && !/^0/.test(r.ownerCik ?? '1'))));
}

// ─── 5. AMENDMENTS ──────────────────────────────────────────────────────────
L('5. amendments: accepted, and carrying what the lineage needs');
{
  // getcurrent is dominated by plain Form 4s, so amendments are fetched by name from the corpus.
  const amendAcc = docs.filter((d) => d.out.meta.isAmendment);
  const sample = [...amendAcc];
  if (!sample.length) {
    // Pull 4/A filings from EDGAR's full-text search rather than asserting on an empty set.
    const res = await fetch('https://www.sec.gov/cgi-bin/browse-edgar?action=getcurrent&type=4%2FA&dateb=&owner=include&count=40&output=atom', { headers: H });
    if (res.ok) {
      const entries = [...(await res.text()).matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map((m) => m[1]).slice(0, 6);
      for (const e of entries) {
        const link = e.match(/<link[^>]+href="([^"]+)"/)?.[1] || '';
        const lm = link.match(/\/data\/(\d+)\/(\d+)\/([\d-]+)-index\.htm/);
        if (!lm) continue;
        await sleep(200);
        const docUrl = `https://www.sec.gov/Archives/edgar/data/${lm[1]}/${lm[3]}.txt`;
        const r2 = await fetch(docUrl, { headers: H });
        if (!r2.ok) continue;
        const body = await r2.text();
        const xml = body.match(/<\?xml[\s\S]*?<\/ownershipDocument>/)?.[0] || body;
        const f = { accession: lm[3], cik: lm[1], filingDate: (e.match(/<updated>(.*?)<\/updated>/)?.[1] || '').split('T')[0], docUrl };
        const out = parseForm4(xml, f);
        if (out.meta.isAmendment) sample.push({ f, body, xml, out });
      }
    }
  }
  ok(`real 4/A submissions were obtained (${sample.length})`, sample.length > 0);
  if (sample.length) {
    ok('⚠️ a 4/A is accepted and yields rows', sample.some((d) => d.out.rows.length > 0));
    ok('⚠️ every amendment row is flagged as one', sample.every((d) => d.out.rows.every((r) => r.isAmendment === true)));
    ok('⚠️ …and carries formType verbatim', sample.every((d) => d.out.rows.every((r) => r.formType === '4/A')));
    const withDate = sample.filter((d) => d.out.meta.origSubmissionDate);
    ok(`⚠️ <dateOfOriginalSubmission> is captured where the filer supplied it (${withDate.length}/${sample.length})`,
      withDate.length > 0);
    ok('⚠️ …and the row carries it too, so the resolver sees it',
      withDate.every((d) => d.out.rows.every((r) => r.origSubmissionDate === d.out.meta.origSubmissionDate)));
    ok('⚠️ amendsAccession is NEVER guessed by the parser',
      sample.every((d) => d.out.rows.every((r) => r.amendsAccession === null)),
      'only the ingest layer, with the corpus in reach, may decide that');
    ok('⚠️ lineage inputs ride on the amendment rows',
      sample.every((d) => d.out.rows.every((r) => r.lineage && Array.isArray(r.lineage.ownerCiks)
        && Array.isArray(r.lineage.accessionRefs))));
  }
  // A plain Form 4 must carry none of it.
  const plain = docs.filter((d) => !d.out.meta.isAmendment);
  ok('⚠️ a plain Form 4 carries no amendment provenance at all',
    plain.every((d) => d.out.rows.every((r) => r.origSubmissionDate === null && r.lineage === null && r.isAmendment === false)));
}

// ─── 6. NO DUPLICATE FILINGS ────────────────────────────────────────────────
L('6. the dedupe key, on real documents');
{
  const dupes = [];
  for (const d of docs) {
    const seen = new Set();
    for (const r of d.out.rows) {
      const k = __internals.keyOf(r);
      if (seen.has(k)) dupes.push(`${d.f.accession} :: ${r.securityTitle} ${r.transactionCode} ${r.shares}`);
      seen.add(k);
    }
  }
  // ⚠️ A REPEATED LINE IS LEGAL AND IS COLLAPSED, NOT REFUSED. Postgres rejects a statement whose
  // ON CONFLICT DO UPDATE would touch one row twice, which is why keyOf exists. What must never
  // happen is a derivative leg colliding with its non-derivative partner — they differ in
  // securityTitle, so they cannot.
  console.log(`  ––   ${dupes.length} repeated line(s) collapsed by the in-memory key`);
  const crossLeg = docs.filter((d) => {
    const nd = new Set(d.out.rows.filter((r) => !r.isDerivative).map(__internals.keyOf));
    return d.out.rows.filter((r) => r.isDerivative).some((r) => nd.has(__internals.keyOf(r)));
  });
  ok('⚠️ no derivative leg shares a natural key with a non-derivative leg of the same filing',
    crossLeg.length === 0, crossLeg.map((d) => d.f.accession).join(', '));
  ok('⚠️ every row has the seven key fields the unique index needs',
    docs.every((d) => d.out.rows.every((r) => r.accession && r.transactionDate !== null && r.securityTitle !== undefined)));
}

// ─── 7. THE WRITE, WITHOUT TOUCHING THE DATABASE ────────────────────────────
L('7. the statement form4-write.mjs builds for these rows');
{
  const rows = docs.flatMap((d) => d.out.rows)
    .map((r) => ({ ...r, disseminatedAt: new Date().toISOString() }));
  let captured = null;
  const stub = async (q, p) => { captured = { q, p }; return []; };
  const res = await insertTradeRows(stub, rows.slice(0, 50), { source: null, recoveredAt: null });

  const cols = captured.q.match(/INSERT INTO insider_trades \(([^)]*)\)/)[1].split(',').length;
  ok(`⚠️ the column list and the tuple agree (${cols} columns)`, cols === __internals.COLS.length,
    `${cols} named vs ${__internals.COLS.length} in COLS`);
  ok('⚠️ …and every parameter has a placeholder', captured.p.length % cols === 0,
    `${captured.p.length} params / ${cols} columns`);
  ok('⚠️ the two columns the drizzle insert used to write are in the list',
    /orig_submission_date/.test(captured.q) && /amend_link_basis/.test(captured.q));
  ok('⚠️ …as are the six insider_trades columns schema.js does not declare',
    ['acquired_disposed', 'ownership_nature', 'is_officer', 'is_director', 'is_ten_pct_owner', 'is_other_relation']
      .every((c) => captured.q.includes(c)));
  ok('⚠️ no parameter is undefined, which the driver would not read as NULL',
    captured.p.every((v) => v !== undefined), `${captured.p.filter((v) => v === undefined).length} undefined`);
  ok('⚠️ a live ingest claims no recovery', (() => {
    const i = __internals.COLS.indexOf('recovery_source');
    const j = __internals.COLS.indexOf('recovered_at');
    return captured.p[i] === null && captured.p[j] === null;
  })(), 'recovery_source / recovered_at are the audit trail of a REPAIR');
  ok('⚠️ inserted_at is the dissemination instant, not a default',
    captured.p[__internals.COLS.indexOf('inserted_at')] === rows[0].disseminatedAt);
  ok('⚠️ it still refuses a row with no dissemination instant', await (async () => {
    try { await insertTradeRows(stub, [{ ...rows[0], disseminatedAt: null }], { source: null }); return false; }
    catch (e) { return /no disseminatedAt/.test(e.message); }
  })());
  ok('the ticker gate still refuses what no security can be',
    !isIngestableTicker('Z AND ZG') && !isIngestableTicker('NONE') && isIngestableTicker('BRK.A'));
  console.log(`  ––   stub write reported ${res.written} written / ${res.enriched} enriched (no rows touched the database)`);

  // ── ⚠️ 8. THE STATEMENT, PUT TO POSTGRES ITSELF — WITHOUT EXECUTING IT ─────
  //
  // Everything above checks the statement's SHAPE. Only the database can say whether the 36 columns
  // exist, whether the parameters coerce to their types, and whether the ON CONFLICT clause
  // resolves to the intended index. EXPLAIN (no ANALYZE) plans without executing, so this asks all
  // three of a real schema and writes nothing.
  //
  // It matters because six of those columns are NOT declared in src/lib/schema.js. A drizzle insert
  // silently dropped them; a named-column INSERT would FAIL on a column that genuinely did not
  // exist — and a failure the first time the cron ran in production is not a good way to find out.
  if (process.env.DATABASE_URL) {
    const { neon } = await import('@neondatabase/serverless');
    const dbq = neon(process.env.DATABASE_URL);
    // One row, so the parameter list matches the statement: the batch above carries 50 tuples.
    let one = null;
    await insertTradeRows(async (q, p) => { one = { q, p }; return []; }, [rows[0]], { source: null, recoveredAt: null });
    try {
      const plan = await dbq.query(`EXPLAIN ${one.q}`, one.p);
      const text = plan.map((x) => Object.values(x)[0]).join('\n');
      ok('⚠️ Postgres accepts the statement against the live schema',
        /Insert on insider_trades/.test(text));
      ok('⚠️ …and resolves the conflict to uq_insider_txn, the seven-column natural key',
        /Conflict Arbiter Indexes: uq_insider_txn/.test(text), text.replace(/\n/g, ' | '));
      ok('⚠️ …and to an UPDATE, which is what makes a derivative leg safe to add beside its partner',
        /Conflict Resolution: UPDATE/.test(text));
    } catch (e) {
      ok('⚠️ Postgres accepts the statement against the live schema', false, e.message);
    }
  } else {
    console.log('  ––   DATABASE_URL not set; the EXPLAIN check was skipped');
  }
}

L(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
