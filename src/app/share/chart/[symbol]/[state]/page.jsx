import { notFound } from 'next/navigation';
import { SITE_URL } from '../../../../../lib/seo';
import { chartShareFacts } from '../../../../../lib/chart/chart-share-data.server.mjs';
import {
  decodeChartState, isShareSymbol, chartSharePath, chartResearchPath,
  chartOgTitle, chartOgDescription,
} from '../../../../../lib/chart/chart-share-link.mjs';
import { TIMEFRAMES } from '../../../../../lib/chart/chart-source.mjs';
import { CHART_TYPES, CHART_TYPE_IDS } from '../../../../../lib/chart/chart-types.mjs';
import { INDICATORS } from '../../../../../lib/chart/chart-indicators.mjs';
import { priceText, changeText } from '../../../../../lib/chart/chart-share.mjs';
import ChartShareLanding from './ChartShareLanding';

// ── A SHARE ENDPOINT FOR A CHART ───────────────────────────────────────────
//
// ⚠️ WHY IT EXISTS. X and Facebook render the Open Graph card of whatever LINK they are handed,
// and the chart buttons were handing them /ticker/TEAM — a page whose og:image is, correctly, the
// site-wide brand wordmark. A shared chart previewed as the Catalyst Pit logo.
//
// ⚠️ AND WHY THE TICKER PAGE WAS NOT CHANGED INSTEAD. /ticker/[symbol] is statically generated
// with generateStaticParams across ~19,750 symbols. Reading searchParams in its generateMetadata
// would make every one of them dynamic, for every visitor and every crawler, to give one social
// card a better picture.
//
// ⚠️ THE STATE IS IN THE PATH, NOT A QUERY STRING, and that is forced rather than chosen: a
// file-based opengraph-image receives `params` and NOT `searchParams`, so a configuration passed
// as ?tf=1h&cmp=MSFT cannot reach the image at all. The card would be drawn for a default chart
// while the page beside it described the reader's.
//
// ⚠️ THE noindex IS AIMED AT SEARCH ENGINES, NOT AT EVERY CRAWLER — the same lesson the insider
// report pages taught. Measured as Twitterbot on this domain: a page carrying
// `robots: noindex` rendered no X card at all, while an indexable page on the same site rendered
// one. googlebot and bingbot are told noindex explicitly, which covers Google, Bing and the
// engines that syndicate Bing; the generic directive no longer tells a social crawler the page
// does not exist.
export const revalidate = 300;

const allowed = () => ({
  allowedTf: TIMEFRAMES.map((t) => t.id),
  allowedChartTypes: CHART_TYPE_IDS,
  allowedIndicators: Object.keys(INDICATORS),
});

const labels = (state) => ({
  tfLabel: (TIMEFRAMES.find((t) => t.id === (state?.tf || '1D')) || {}).label || state?.tf || '1 day',
  ctLabel: (CHART_TYPES.find((t) => t.id === (state?.chartType || 'Candles')) || {}).label || 'Candlestick',
});

export async function generateMetadata({ params }) {
  const { symbol, state: token } = await params;
  const sym = String(symbol || '').toUpperCase();
  const state = decodeChartState(token, allowed());
  if (!isShareSymbol(sym) || !state) {
    return { title: 'Chart not found · CatalystPit', robots: { index: false, follow: false } };
  }
  const facts = await chartShareFacts(sym).catch(() => null);
  const { tfLabel, ctLabel } = labels(state);
  const price = facts?.price
    ? {
      last: facts.price.last,
      pct: facts.price.pct,
      lastText: priceText(facts.price.last),
      changeText: changeText({ change: facts.price.change, pct: facts.price.pct }),
    }
    : null;
  const title = chartOgTitle({ symbol: sym, company: facts?.company, tfLabel, price });
  const description = chartOgDescription({
    symbol: sym, tfLabel, chartTypeLabel: ctLabel, state, price, asOf: facts?.asOf,
  });
  const url = `${SITE_URL}${chartSharePath(sym, token)}`;
  return {
    title: { absolute: `${title} · CatalystPit` },
    description,
    alternates: { canonical: url },
    robots: { index: true, follow: true, googleBot: { index: false, follow: true } },
    other: { bingbot: 'noindex, follow' },
    openGraph: {
      title, description, url, siteName: 'CatalystPit', type: 'article',
      // ⚠️ NO `images` KEY. Next attaches this segment's file-based opengraph-image at its own
      // hashed URL, to og:image AND twitter:image; naming an image here would replace it — the
      // mistake lib/seo.js already records about pageMeta overriding the file-based image.
    },
    twitter: { card: 'summary_large_image', title, description },
  };
}

export default async function ChartSharePage({ params }) {
  const { symbol, state: token } = await params;
  const sym = String(symbol || '').toUpperCase();
  const state = decodeChartState(token, allowed());
  if (!isShareSymbol(sym) || !state) notFound();
  const facts = await chartShareFacts(sym).catch(() => null);
  if (!facts) notFound();
  const { tfLabel, ctLabel } = labels(state);
  return (
    <ChartShareLanding
      symbol={sym}
      company={facts.company}
      asOf={facts.asOf}
      priceText={facts.price ? priceText(facts.price.last) : null}
      changeText={facts.price ? changeText({ change: facts.price.change, pct: facts.price.pct }) : null}
      up={facts.price?.change == null ? null : facts.price.change >= 0}
      tfLabel={tfLabel}
      chartTypeLabel={ctLabel}
      compare={state.compare}
      indicatorLabels={state.indicators.map((i) => INDICATORS[i]?.label || i)}
      evidenceOn={state.evidenceOn}
      newsOn={state.newsOn}
      researchHref={chartResearchPath(sym, state)}
      shareUrl={`${SITE_URL}${chartSharePath(sym, token)}`}
    />
  );
}
