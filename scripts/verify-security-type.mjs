// ═══════════════════════════════════════════════════════════════════════════
//  VERIFY — WHAT A TICKER IS, READ FROM A LISTING VENUE RATHER THAN GUESSED
// ═══════════════════════════════════════════════════════════════════════════
//
//   node scripts/verify-security-type.mjs [--mutate=<mode>]
//
// ⚠️ WHAT THIS GUARDS. screener_meta.asset_type had fallen to 297 populated rows out of 18,056,
// because the nightly meta fetcher returns `assetType: null` and its upsert wrote that null over the
// stored label. The classification was not stale, it was being consumed — and the Asset Type filter
// went with it, offered and matching 1.6% of the board.
//
// The replacement reads the listing venues' own symbol directory. Two things have to stay true:
//
//   HONESTY   a type is asserted only where evidence names the instrument. A ticker is NOT a stock
//             because nothing says otherwise, and the issuer's filing behaviour is a fact about the
//             ISSUER, not about which of its securities this symbol is.
//   ORDER     the rules are order-sensitive in ways that are invisible until measured: a SPAC unit's
//             name contains "warrant", an ADR's name contains "Depositary Shares", an ETF's legal
//             name contains "Units", and "United Airlines" contains "unit".
//
// ⚠️ EVERY FIXTURE BELOW IS A REAL ROW from nasdaqtraded.txt or a real security_identity name.
import {
  parseSymbolDirectory, classifyListedSecurity, classifyFromName, corroborateCommon,
  SECURITY_TYPES, EQUITY_TYPES,
} from '../src/lib/market/security-type.mjs';
import fs from 'node:fs';

let pass = 0, fail = 0;
const ok = (n, c, d = '') => { if (c) { pass++; console.log('  ok   ' + n); } else { fail++; console.error(`  FAIL ${n}${d ? ' — ' + d : ''}`); } };
const L = (s) => console.log(`\n=== ${s} ===`);
const MUT = (process.argv.find((a) => a.startsWith('--mutate=')) || '').split('=')[1] || '';

const listed = (name, etf = 'N', test = 'N') => classifyListedSecurity({ name, etf, test }).type;

// ───────────────────────────────────────────────────────────────────────────
L('1. THE VENUE FLAG OUTRANKS THE NAME');
{
  ok('a plain ETF is an ETF', listed('Alternative Access First Priority CLO Bond ETF', 'Y') === 'ETF');

  // ⚠️ THE MUTATION THAT MATTERS: reading the name before the flag. Exchange-traded products carry
  // "Units", "Rights" and "Trust" in their legal names, and name-first misfiled 117 of them.
  const etfWithUnits = MUT === 'nameoverflag'
    ? (/\bunits?\b/i.test('iShares Trust Units of Beneficial Interest') ? 'UNIT' : 'ETF')
    : listed('iShares Trust Units of Beneficial Interest', 'Y');
  ok('⚠️ an ETF whose legal name says "Units" is still an ETF', etfWithUnits === 'ETF', etfWithUnits);

  // An ETN is the one split worth making inside the flag: it is unsecured debt, not a fund.
  ok('⚠️ an ETN flagged as an exchange-traded product is an ETN, not an ETF',
    listed('MicroSectors -3x Short Taiwan ETNs', 'Y') === 'ETN');
  ok('a test issue is refused outright', listed('TXSE Test Stk 5 Common Stock', 'N', 'Y') === null);
  ok('a row with no security name is refused', listed('') === null);
}

// ───────────────────────────────────────────────────────────────────────────
L('2. THE ORDER OF THE NAME RULES, EACH ONE MEASURED');
{
  // ⚠️ A SPAC UNIT CONTAINS A WARRANT AND IS NOT ONE.
  const unit = MUT === 'warrantfirst'
    ? (/\bwarrants?\b/i.test('New America Acquisition I Corp. Units, each consisting of one share of Class A common stock and one-half of one redeemable warrant') ? 'WARRANT' : 'UNIT')
    : listed('New America Acquisition I Corp. Units, each consisting of one share of Class A common stock and one-half of one redeemable warrant');
  ok('⚠️ "Units, each consisting of … one warrant" is a UNIT', unit === 'UNIT', unit);
  ok('…while a plain warrant line is a WARRANT', listed('Cheche Group Inc. Warrant') === 'WARRANT');

  // ⚠️ "American Depositary Shares" CONTAINS "Depositary Shares", which is how a PREFERRED depositary
  // share is named too. Preferred-first filed ADRs as preferred.
  const adr = MUT === 'pfdfirst'
    ? (/\bdepositary shares?\b/i.test('Ascentage Pharma Group International American Depositary Shares') ? 'PFD' : 'ADRC')
    : listed('Ascentage Pharma Group International American Depositary Shares');
  ok('⚠️ American Depositary Shares are an ADR, not a preferred', adr === 'ADRC', adr);
  ok('…while a preferred depositary share is a preferred',
    listed('Imperial Petroleum Inc. - 8.75% Series A Cumulative Redeemable Perpetual Preferred Shares') === 'PFD');

  ok('a rights line is a RIGHT', listed('Blueport Acquisition Ltd Rights') === 'RIGHT');
  ok('a listed baby bond is a NOTE, not equity',
    listed('American Financial Group, Inc. 5.875% Subordinated Debentures due 2059') === 'NOTE');
  ok('a closed-end fund that says so is a CEF',
    listed('Rand Capital Corporation - Closed End Fund') === 'CEF');

  // ⚠️ "Trust" IS A NAME AS OFTEN AS IT IS AN INSTRUMENT, so it is returned WEAK and must lose to
  // the issuer's own filings. Mortgage REITs are almost all called "… Property Trust"; Starwood was
  // classified a closed-end fund, and so were a trust-preferred and a utility's mortgage bonds.
  const trustish = classifyListedSecurity({ name: 'STARWOOD PROPERTY TRUST, INC. Starwood Property Trust Inc.', etf: 'N' });
  ok('⚠️ a bare "Trust" yields CEF only as a WEAK signal', trustish.type === 'CEF' && trustish.weak === true);
  ok('…while an explicit "Fund" is not weak',
    classifyListedSecurity({ name: 'Ellsworth Growth and Income Fund Ltd.', etf: 'N' }).weak !== true);

  // ⚠️ "Bonds" ALONE IS NOT A DEBT MARKER. "BlackRock Core Bond Trust" is a fund that HOLDS bonds,
  // and 26 closed-end funds are named that way; only phrases that cannot occur in a fund's name are
  // treated as debt.
  ok('⚠️ a bond FUND is still a fund', listed('BlackRock Core Bond Trust') === 'CEF');
  ok('…while collateral trust mortgage bonds are debt',
    listed('Entergy Louisiana, Inc. Collateral Trust Mortgage Bonds') === 'NOTE');
  ok('an ordinary common line is a Stock', listed('Agilent Technologies, Inc. Common Stock') === 'Stock');
  ok('…as are ordinary shares of a foreign filer', listed('ADC Therapeutics SA Common Shares') === 'Stock');
}

// ───────────────────────────────────────────────────────────────────────────
L('3. WORD BOUNDARIES, BECAUSE SUBSTRINGS ARE WRONG');
{
  // ⚠️ THE MUTATION THAT MATTERS AND THE BUG IT REPRODUCES. includes('unit') matches "United" and
  // includes('right') matches "Wright". The first version of this classified United Airlines as a UNIT.
  const ual = MUT === 'substring'
    ? ('United Airlines Holdings, Inc. Common Stock'.toLowerCase().includes('unit') ? 'UNIT' : 'Stock')
    : listed('United Airlines Holdings, Inc. Common Stock');
  ok('⚠️ "United Airlines" is a Stock, not a UNIT', ual === 'Stock', ual);
  ok('⚠️ "Wright" is not a RIGHT', listed('Wright Investors Service Holdings, Inc. Common Stock') === 'Stock');
  ok('a floating-RATE bond fund is not a subscription right',
    classifyFromName('ISHARES $ FLT RT BD UCIT').type !== 'RIGHT');
}

// ───────────────────────────────────────────────────────────────────────────
L('4. A TICKER IS NOT A STOCK BECAUSE NOTHING SAYS OTHERWISE');
{
  ok('a bare company name yields no type on its own',
    listed('Advance Auto Parts Inc.') === null);

  // ⚠️ THE WORST ERROR THE HELD-OUT CHECK FOUND, AND THE RULE THAT PREVENTS IT. The filer type is a
  // fact about the ISSUER: a warrant's issuer files 10-Ks exactly as its common stock does. Applied
  // off-exchange, where no directory names the instrument, it called GWHWW ("ESS Tech, Inc.") a
  // Stock — and 25 more warrants, 12 units and 8 rights with it.
  const offExchange = corroborateCommon({ filerType: 'domestic', listed: MUT === 'corroborateotc' ? true : false });
  ok('⚠️ an OFF-EXCHANGE symbol gets no type from its issuer filing 10-Ks',
    offExchange.type === null, String(offExchange.type));

  ok('…while a LISTED symbol the directory did not name does, because a warrant would have been named',
    corroborateCommon({ filerType: 'domestic', listed: true }).type === 'Stock');
  ok('a foreign private issuer resolves to an ADR',
    corroborateCommon({ filerType: 'foreign', listed: true }).type === 'ADRC');
  ok('an unknown filer type resolves to nothing',
    corroborateCommon({ filerType: 'unknown', listed: true }).type === null);
  ok('⚠️ the OTC classifier never returns Stock from a bare company name',
    classifyFromName('Aadi Bioscience, Inc.').type === null);
}

// ───────────────────────────────────────────────────────────────────────────
L('5. THE DIRECTORY PARSER');
{
  const sample = [
    'Nasdaq Traded|Symbol|Security Name|Listing Exchange|Market Category|ETF|Round Lot Size|Test Issue|Financial Status|CQS Symbol|NASDAQ Symbol|NextShares',
    'Y|A|Agilent Technologies, Inc. Common Stock|N| |N|100|N||A|A|N',
    'Y|AAA|Alternative Access First Priority CLO Bond ETF|P| |Y|100|N||AAA|AAA|N',
    'File Creation Time: 1127202621:34|||||',
  ].join('\n');
  const m = parseSymbolDirectory(sample);
  ok('two symbols parse', m.size === 2, String(m.size));
  // ⚠️ THE TRAILING LINE IS NOT A SYMBOL. "File Creation Time: …|||||" splits into a record whose
  // fields are blank, and it would be stored as a security by anything that did not drop it.
  ok('⚠️ the File Creation Time footer is not stored as a security',
    !m.has('') && ![...m.keys()].some((k) => /File Creation/.test(k)));
  ok('the ETF flag is carried through', m.get('AAA').etf === 'Y' && m.get('A').etf === 'N');
  ok('the listing venue is carried through', m.get('A').exchange === 'N');
  ok('an empty file yields nothing rather than throwing', parseSymbolDirectory('').size === 0);
}

// ───────────────────────────────────────────────────────────────────────────
L('6. THE VOCABULARY IS CLOSED, AND THE FILTER OFFERS IT');
{
  const names = ['Agilent Technologies, Inc. Common Stock', 'Cheche Group Inc. Warrant',
    'Blueport Acquisition Ltd Rights', 'Rand Capital Corporation - Closed End Fund',
    'MicroSectors -3x Short Taiwan ETNs', 'Ascentage Pharma Group American Depositary Shares'];
  const produced = names.map((n) => listed(n, /ETNs/.test(n) ? 'Y' : 'N')).filter(Boolean);
  ok('⚠️ every type the classifier produces is in the declared vocabulary',
    produced.every((t) => SECURITY_TYPES.includes(t)), produced.join(','));

  const filters = fs.readFileSync(new URL('../src/lib/screener-filters.js', import.meta.url), 'utf8');
  const opts = /assetType:\s+e\('Asset Type',\s*'Descriptive',\s*'assetType',\s*\[([^\]]*)\]/s.exec(filters);
  ok('the Asset Type filter was found in the registry', !!opts);
  if (opts) {
    const offered = opts[1].split(',').map((s) => s.trim().replace(/['"]/g, '')).filter(Boolean);
    // ⚠️ IT OFFERED ONLY Stock AND ETF, which left no way to exclude the warrants, units and rights
    // that make up most of the clutter on a small-cap screen — nor to find them on purpose.
    ok('⚠️ the filter offers more than Stock and ETF', offered.length >= 8, offered.join(','));
    ok('…and every option it offers is a type the classifier can produce',
      offered.every((o) => SECURITY_TYPES.includes(o)),
      offered.filter((o) => !SECURITY_TYPES.includes(o)).join(','));
  }
  ok('equity types are the ones a stock screen is about',
    EQUITY_TYPES.has('Stock') && EQUITY_TYPES.has('ADRC')
      && !EQUITY_TYPES.has('ETF') && !EQUITY_TYPES.has('WARRANT'));
}

// ───────────────────────────────────────────────────────────────────────────
L('7. THE CLASSIFICATION CANNOT BE DESTROYED BY A METADATA REFRESH');
{
  const sd = fs.readFileSync(new URL('../src/lib/screener-data.js', import.meta.url), 'utf8');
  const ingest = fs.readFileSync(new URL('../src/lib/market/security-type-ingest.mjs', import.meta.url), 'utf8');

  // ⚠️ THE STRUCTURAL FIX, NOT THE PATCH. Guarding the meta upsert with coalesce stops THAT writer
  // from erasing the label; putting the fact in its own table stops the next one too.
  ok('⚠️ the classification lives in its own table', /security_asset_type/.test(ingest));
  ok('…which the screener rebuild reads', /loadSecurityTypes\(\)/.test(sd));
  ok('⚠️ …and there is no fallback to the retired provider\'s label',
    !/assetType: typeByT\.get\(t\) \?\? m\?\.assetType/.test(sd));
  ok('the meta upsert still cannot erase what it cannot supply',
    /coalesce\(excluded\.asset_type, screener_meta\.asset_type\)/.test(sd));
  ok('⚠️ every stored row names its source, and the database enforces it',
    /ck_security_asset_type_source/.test(ingest) && /source\s+text NOT NULL/.test(ingest));
  ok('…and an unrecognised type cannot be stored either',
    /ck_security_asset_type_value/.test(ingest));
  ok('the directory is fetched through the licensing gate',
    /licensedFetch/.test(ingest) && /nasdaqtrader\.com/.test(ingest));
  // ⚠️ A TRUNCATED FILE IS A FAILED FETCH. An error page parses into a handful of rows, and writing
  // those would leave every other ticker unclassifiable.
  ok('⚠️ a short directory is refused rather than written',
    /master\.size < 8000/.test(ingest));
  // ⚠️ THE WEAK SIGNAL HAS TO LOSE SOMEWHERE, AND THE INGEST IS WHERE. classifyListedSecurity only
  // marks the answer weak; if the ingest took it anyway the flag would be decoration.
  ok('⚠️ the ingest lets the issuer\'s filings override a weak classification',
    /r\.weak \|\| !r\.type/.test(ingest));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
