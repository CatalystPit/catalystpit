// THE LOGGED-OUT ROW CAP, AND NOTHING ELSE IN THIS FILE.
//
// ⚠️ SPLIT OUT SO IT CAN BE IMPORTED WITHOUT A DATABASE. institutions-queries.mjs owns the funnel
// and still exports this constant, so no caller changed — but it imports ./db, which means the one
// number describing what an anonymous visitor may see could not be read by any module that runs
// outside the Next runtime. profile-reads.mjs is import-light on purpose (the verify suite runs it
// under plain Node against the real database), and a second hand-typed `10` in that file is exactly
// how a funnel comes to have two different widths.
//
// Logged-out sees at most this many records of any array; signed-in Free sees the full history at
// the end-of-day cutoff. The gate is HAVING AN ACCOUNT, which is deliberately not the same as
// paying. /api/congress-trades states the same number as FREE_PREVIEW_ROWS for its own rows, and
// verify-profile-seo.mjs asserts the two have not drifted.
export const PUBLIC_ROWS = 10;
