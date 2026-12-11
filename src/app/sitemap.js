import { INDEXABLE_ROUTES, canonical } from '../lib/seo';
import { indexableSymbols, tickerLastModified } from '../lib/ticker-resolve.server.mjs';
import { tickerPath } from '../lib/ticker-symbol.mjs';
import { isAliasSymbol } from '../lib/ticker-alias.mjs';
import { sitemapFundRows, sitemapMemberRows } from '../lib/profile-seo.server.mjs';
import { getInsiderSubpageSymbols } from '../lib/ticker-insiders.server.mjs';

// Next serves this at /sitemap.xml. There was no sitemap before, so nothing told a crawler which
// URLs exist — which matters most for the rooms that are not in the top nav.
//
// NO lastModified FIELD, DELIBERATELY. The brief said not to fabricate freshness, and that is
// exactly what `new Date()` here would be: a timestamp that changes on every build and claims every
// legal page was edited this morning. Google treats an obviously synthetic lastmod as noise and
// discounts it. Real per-route modification times need a source we do not have yet — a content
// timestamp for the legal pages, and a latest-event timestamp for the data rooms. When Phase 3
// server-renders those rooms, the event time becomes a genuine lastmod and can be added then.
//
// The route list itself lives in lib/seo.js next to the canonical helper, so the sitemap and the
// canonical tags cannot disagree about which URLs are indexable.
//
// ── ⚠️ THE TICKER PAGES WERE MISSING, AND THEY ARE MOST OF THE SITE ─────────
//
// /ticker/[symbol] serves a self-canonical and robots index:true for every symbol we can
// demonstrate we hold data for — and none of them were advertised. Twelve static routes were the
// whole file while ~19,000 indexable ticker URLs existed and were reachable only by crawling links.
//
// They come from knownSymbols(), which asks THE SAME six tables isKnownSymbol asks per request. That
// is deliberate: a sitemap that lists URLs we then serve noindex wastes crawl budget and devalues
// the file, and one that omits URLs we do index is the gap this closes. One definition, so the two
// cannot drift.
//
// STILL NO lastModified, for the reason recorded above: a synthetic timestamp is worse than none.

// ⚠️ BUILT ONCE A DAY, NOT ONCE A CRAWL. The symbol set moves on the timescale of a filing, and a
// crawler fetching this file repeatedly must not each time cost six DISTINCTs over the largest
// tables we have. This is the same reasoning as isKnownSymbol's six-hour cache, at the cadence a
// sitemap actually changes.
export const revalidate = 86400;

// The one path suffix this file appends, named so the row builder needs no template literal.
const SLASH_INSIDERS = '/insiders';

export default async function sitemap() {
  const routes = INDEXABLE_ROUTES.map(({ path, priority, changeFrequency }) => ({
    url: canonical(path),
    changeFrequency,
    priority,
  }));

  // A sitemap is advisory. If either read fails, the static routes still ship rather than the whole
  // file failing — both helpers degrade to empty rather than throwing.
  // ⚠️ indexableSymbols, NOT knownSymbols — AND THAT CHANGE REMOVES ~5,000 URLS FROM THIS FILE.
  //
  // knownSymbols unions six sources, two of which (ticker_daily_candles, screener_stocks) hold a row
  // for nearly everything, so "has a name and traded yesterday" was enough to be advertised as worth
  // crawling. Measured over 300 symbols spread evenly through this very file, 25.7% carried ZERO of
  // the five datasets that make a research page — a company name and an exchange, nothing else. A
  // sitemap is a set of claims, and ~5,085 of those claims were not true.
  //
  // The route's robots directive is derived from isIndexableTicker() on the same five datasets, so
  // this file and the page still cannot disagree — which is the property the note above is about.
  // ── ⚠️ THE TWO PROFILE ROUTES WERE MISSING, AND THEY HAD INBOUND LINKS ─────
  //
  // /institutions/[slug] and /politicians/[slug] carried links from our own ticker and institutions
  // pages — this batch added 55 manager links and up to five member links per ticker page — and
  // neither appeared here. A URL that is linked but unadvertised is discovered late and recrawled
  // on no schedule at all.
  //
  // ⚠️ NOT THE 9,887 MANAGERS WITH A FILING. A sitemap is a set of claims about which URLs are
  // worth a crawl, and this site has already measured the cost of thin claims: ~5,085 ticker URLs
  // held none of the five research datasets and were removed from this file for exactly that
  // reason. The curated managers are the editorial statement we can defend, and the member list
  // comes from MIN_MEMBER_TRADES — the SAME constant the route's indexing gate uses, so this file
  // cannot advertise a URL the page then serves noindex.
  //
  // Both readers degrade to [] rather than throwing, like the two above them.
  const [symbols, lastMod, funds, members, insiderPages] = await Promise.all([
    indexableSymbols(), tickerLastModified(), sitemapFundRows(), sitemapMemberRows(),
    getInsiderSubpageSymbols(),
  ]);

  // ⚠️ NO changeFrequency AND NO priority ON THE TICKER ENTRIES, and dropping them is the point.
  // Google ignores both outright. `priority: 0.5` was the protocol's own default, so it stated
  // nothing, and `changeFrequency: 'weekly'` was a guess we had no basis for and could not be held
  // to. On 20,000-plus entries they were pure bytes — removing them took ~18% off the file. The
  // twelve static routes keep theirs: their relative priority is a real editorial statement about
  // twelve rooms, which is the one case where the field carries information.
  //
  // lastModified IS emitted, where a real one exists — see tickerLastModified. A symbol with no
  // filing, disclosure or news on record gets no date rather than a fabricated one.
  /**
   * ⚠️ ONE SPELLING PER SECURITY. BRK.B and BRK-B are the same stock reached two ways, and both
   * were advertised here — two claims about one security, each pointing at a page holding half
   * its research. The exchange lists "BRK.B"; "BRK-B" is an artefact of SEC filing text that no
   * symbol directory recognises, so the dotted form is what gets advertised and the hyphen form
   * is dropped. See ticker-alias.mjs for how each pair was established — CUSIP and the venues'
   * own symbol file, never the shape of the string.
   *
   * ⚠️ DROPPED FROM THE SITEMAP IS NOT noindex AND NOT A REDIRECT. The alias URL keeps working and
   * keeps its self-canonical; it now serves the SAME consolidated research as the canonical one,
   * because the bundle reads under every spelling of the security. We simply stop advertising the
   * spelling the exchanges do not use. Nothing is deindexed here and nothing can 404.
   */
  const tickers = symbols.filter((s) => !isAliasSymbol(s)).map((s) => {
    const d = lastMod.get(s);
    return d ? { url: canonical(tickerPath(s)), lastModified: d } : { url: canonical(tickerPath(s)) };
  });

  // lastModified here is the DISCLOSURE DATE — a real event date from the filing itself, not a
  // build timestamp. A manager who has not filed this quarter keeps the older date, which is the
  // truth about that page.
  const managers = funds.map((f) => ({
    url: canonical(`/institutions/${f.slug}`),
    ...(f.lastModified ? { lastModified: f.lastModified } : {}),
  }));
  const politicians = members.map((m) => ({
    url: canonical(`/politicians/${m.slug}`),
    ...(m.lastModified ? { lastModified: m.lastModified } : {}),
  }));

  /**
   * ⚠️ THE INSIDER SUB-PAGES, AND ONLY THE ONES THAT EXIST.
   *
   * /ticker/[symbol]/insiders renders only where a security clears 15 Form 4 filings from 3
   * distinct insiders; every other symbol is permanently redirected to its canonical ticker page.
   * This list comes from insiderSubpageSymbols(), which applies those two constants in one bulk
   * query rather than restating them, so the file cannot advertise a URL the route then redirects
   * away. That is the same property indexableSymbols() gives the ticker rows above, and
   * verify-ticker-insiders.mjs proves the two agree on a live sample instead of assuming it.
   *
   * lastModified is the newest Form 4 date for that symbol: a real event date, and the date this
   * page actually changes. The canonical page's lastmod would overstate it, since that one also
   * moves on an 8-K, a disclosure or a news item this page does not render.
   *
   * ⚠️ ONE SPELLING PER SECURITY HERE TOO, for the reason the ticker rows record.
   */
  const insiderUrl = (t) => canonical(tickerPath(t) + SLASH_INSIDERS);
  const insiderRows = insiderPages
    .filter((r) => !isAliasSymbol(r.ticker))
    .map((r) => (r.lastFiling
      ? { url: insiderUrl(r.ticker), lastModified: r.lastFiling }
      : { url: insiderUrl(r.ticker) }));

  return [...routes, ...managers, ...politicians, ...tickers, ...insiderRows];
}
