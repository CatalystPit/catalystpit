// Rebuild the security master (ticker -> canonical display name) against the live database.
//
// The nightly screener cron already does this before every rebuild; this is the manual door, for
// after a migration or when a name needs to appear without waiting for the cron.
//
//   node --env-file=.env.local scripts/build-security-identity.mjs
//
// Read-mostly and idempotent: it upserts one row per ticker and never blanks a name it cannot
// currently resolve. Safe to re-run at any time.
import { register } from 'node:module';
register('./real-db-loader.mjs', import.meta.url);

const { refreshSecurityIdentity } = await import('../src/lib/security-identity.js');
const res = await refreshSecurityIdentity();
console.log(JSON.stringify(res, null, 2));

// ⚠️ THE MANUAL DOOR HAS TO CLOSE BEHIND ITSELF, OR IT REOPENS THE DEFECT.
//
// refreshSecurityIdentity resolves from Form 4 → registrant → sec_ticker → provider, and all four read
// EDGAR's CONFORMED registrant name — which stays on the pre-merger name for weeks after a merger
// closes. A verified override is stored with source = 'corporate_action', which sourceRank does not
// know, so it ranks as +Infinity and ANY automated candidate replaces it. Inside the nightly rebuild
// that is harmless because applyCorporateActions runs afterwards and re-asserts the list; run from
// here it was permanent, and the AOMC page would have gone back to reading "Odyssey Marine Exploration
// Inc." with nothing to say why.
//
// Fixing it by promoting 'corporate_action' to the top of IDENTITY_SOURCES would be the tidier answer
// and is deliberately NOT done here: that array is the documented precedence the whole master is tested
// against, and widening it is a separate, reviewable change rather than a side effect of a data repair.
const { applyCorporateActions } = await import('../src/lib/corporate-actions.mjs');
const { db } = await import('../src/lib/db.js');
const { sql } = await import('drizzle-orm');
const applied = await applyCorporateActions(db, sql);
console.log(`corporate actions re-asserted: ${applied.length ? JSON.stringify(applied) : 'no change'}`);

process.exit(res.ok ? 0 : 1);
