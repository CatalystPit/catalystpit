import { llmsFullTxt } from '../../lib/llms-directory.mjs';
import { indexableSymbols } from '../../lib/ticker-resolve.server.mjs';
import { isAliasSymbol } from '../../lib/ticker-alias.mjs';
import { sitemapFundRows, sitemapMemberRows } from '../../lib/profile-seo.server.mjs';
import { getInsiderSubpageSymbols } from '../../lib/ticker-insiders.server.mjs';

// Next serves this at /llms-full.txt — the long form of /llms.txt, which adds the per-entity URL
// patterns and a count beside each one.
//
// ── ⚠️ THE COUNTS COME FROM THE SITEMAP'S OWN READERS, NOT FROM NEW QUERIES ─
//
// All four helpers below are the ones app/sitemap.js already calls, applying the same thresholds in
// the same place. A second query would be a second definition of "which pages exist", and the two
// would disagree the first time a threshold moved — this file would then advertise a population the
// sitemap does not list. The ticker count also drops alias spellings (BRK-B beside BRK.B) exactly as
// the sitemap does, because they are one security reached two ways and counting both overstates the
// site by thousands.
//
// ⚠️ AND A ZERO IS NEVER PRINTED AS A FACT. Every one of these readers degrades to an empty array
// rather than throwing, so an outage returns 0 and not an error — the failure mode this codebase has
// already shipped once, when a heartbeat reported green over a table holding zero rows. llmsFullTxt
// omits the clause for any count that is absent or zero, so a failed read produces a file that
// describes the pattern and says nothing about how many, which is the truth in that moment.
export const revalidate = 86400;

export async function GET() {
  // Promise.allSettled, not Promise.all: one slow or failed reader must not cost the whole file.
  // The directory is useful without a tally and useless if it 500s.
  const [symbols, funds, members, insiderPages] = (await Promise.allSettled([
    indexableSymbols(), sitemapFundRows(), sitemapMemberRows(), getInsiderSubpageSymbols(),
  ])).map((r) => (r.status === 'fulfilled' && Array.isArray(r.value) ? r.value : []));

  const counts = {
    ticker: symbols.filter((s) => !isAliasSymbol(s)).length,
    'ticker-insiders': insiderPages.filter((r) => !isAliasSymbol(r?.ticker)).length,
    politician: members.length,
    institution: funds.length,
    // ⚠️ NO KEY FOR /insiders/daily/<DAY>/<TYPE>, BECAUSE THE DIRECTORY DOES NOT LIST IT AT ALL.
    // That route asks Google not to index it (googleBot: { index: false }, so that a blanket
    // noindex does not suppress X's link card), and a directory agents read beside robots.txt must
    // not advertise what our own directives withhold. See ENTITY_PATTERNS in lib/llms-directory.mjs.
  };

  const body = llmsFullTxt({
    counts,
    // Date only. An ISO instant would imply the data behind these pages is that fresh, which is the
    // claim the preamble spends six bullet points refusing to make.
    generatedAt: new Date().toISOString().slice(0, 10),
  });

  return new Response(body, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=86400, s-maxage=86400',
    },
  });
}
