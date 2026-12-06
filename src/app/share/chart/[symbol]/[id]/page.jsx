import { notFound } from 'next/navigation';
import { SITE_URL } from '../../../../../lib/seo';
import { getChartShare, isShareId } from '../../../../../lib/chart/chart-share-store.server.mjs';
import {
  decodeChartState, isShareSymbol, chartSharePath, chartResearchPath,
  chartOgTitle, chartOgDescription,
} from '../../../../../lib/chart/chart-share-link.mjs';
import { chartShareFacts } from '../../../../../lib/chart/chart-share-data.server.mjs';
import { TIMEFRAMES } from '../../../../../lib/chart/chart-source.mjs';
import { CHART_TYPES, CHART_TYPE_IDS } from '../../../../../lib/chart/chart-types.mjs';
import { INDICATORS } from '../../../../../lib/chart/chart-indicators.mjs';
import { priceText, changeText } from '../../../../../lib/chart/chart-share.mjs';
import ChartShareLanding from './ChartShareLanding';

// ── A SHARE ENDPOINT FOR A CHART, SHOWING THE CHART ────────────────────────
//
// ⚠️ og:image IS THE EXPORT THE READER SAW, NOT A RENDERING OF OUR OWN. The previous version of
// this route generated a server-side approximation — a line of daily closes — because the real
// picture is a browser canvas. Facebook duly showed a generic green line with no candlesticks, no
// volume and no insider markers, beside a modal showing the actual export. That approximation is
// gone: the modal uploads its composed PNG and this page points at that exact file.
//
// ⚠️ THE ID IS THE IMAGE'S OWN CONTENT HASH, so the URL is immutable and re-sharing one chart
// reuses one blob and one cached card.
//
// ⚠️ THE TICKER PAGE IS UNTOUCHED. /ticker/[symbol] is generated ahead of time for ~19,750
// symbols; reading searchParams in its metadata would make every one of them dynamic to improve
// one social card.
//
// ⚠️ AND THE noindex IS AIMED AT SEARCH ENGINES RATHER THAN AT EVERY CRAWLER. Measured as
// Twitterbot on this domain, a page carrying a blanket `robots: noindex` rendered no X card at all
// while an indexable page on the same site rendered one. googlebot and bingbot are told noindex
// explicitly; the generic directive no longer tells a social crawler the page does not exist.
export const revalidate = 300;

const ALLOWED = () => ({
  allowedTf: TIMEFRAMES.map((t) => t.id),
  allowedChartTypes: CHART_TYPE_IDS,
  allowedIndicators: Object.keys(INDICATORS),
});

const labels = (state) => ({
  tfLabel: (TIMEFRAMES.find((t) => t.id === (state?.tf || '1D')) || {}).label || state?.tf || '1 day',
  ctLabel: (CHART_TYPES.find((t) => t.id === (state?.chartType || 'Candles')) || {}).label || 'Candlestick',
});

async function load(symbol, id) {
  const sym = String(symbol || '').toUpperCase();
  if (!isShareSymbol(sym) || !isShareId(id)) return null;
  const share = await getChartShare(id);
  // The symbol in the path has to be the one the share was recorded under, or a link could
  // advertise one company's chart under another's name.
  if (!share || share.symbol !== sym) return null;
  const state = decodeChartState(share.state, ALLOWED());
  if (!state) return null;
  return { sym, share, state };
}

export async function generateMetadata({ params }) {
  const { symbol, id } = await params;
  const found = await load(symbol, id);
  if (!found) return { title: 'Chart not found · CatalystPit', robots: { index: false, follow: false } };
  const { sym, share, state } = found;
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
  const url = `${SITE_URL}${chartSharePath(sym, share.id)}`;
  // ⚠️ images IS SET EXPLICITLY HERE, AND THAT IS THE POINT. Everywhere else on this site naming an
  // image replaces Next's file-based one and is a mistake; here there is no file-based image to
  // replace, because the picture is the reader's own export sitting in blob storage.
  const image = { url: share.imageUrl, width: share.width, height: share.height, alt: `${sym} chart on Catalyst Pit` };
  return {
    title: { absolute: `${title} · CatalystPit` },
    description,
    alternates: { canonical: url },
    robots: { index: true, follow: true, googleBot: { index: false, follow: true } },
    other: { bingbot: 'noindex, follow' },
    openGraph: { title, description, url, siteName: 'CatalystPit', type: 'article', images: [image] },
    twitter: { card: 'summary_large_image', title, description, images: [image.url] },
  };
}

export default async function ChartSharePage({ params }) {
  const { symbol, id } = await params;
  const found = await load(symbol, id);
  if (!found) notFound();
  const { sym, share, state } = found;
  const facts = await chartShareFacts(sym).catch(() => null);
  const { tfLabel, ctLabel } = labels(state);
  return (
    <ChartShareLanding
      symbol={sym}
      company={facts?.company || null}
      asOf={facts?.asOf || null}
      priceText={facts?.price ? priceText(facts.price.last) : null}
      changeText={facts?.price ? changeText({ change: facts.price.change, pct: facts.price.pct }) : null}
      up={facts?.price?.change == null ? null : facts.price.change >= 0}
      tfLabel={tfLabel}
      chartTypeLabel={ctLabel}
      compare={state.compare}
      indicatorLabels={state.indicators.map((i) => INDICATORS[i]?.label || i)}
      evidenceOn={state.evidenceOn}
      newsOn={state.newsOn}
      imageUrl={share.imageUrl}
      imageWidth={share.width}
      imageHeight={share.height}
      researchHref={chartResearchPath(sym, state)}
      shareUrl={`${SITE_URL}${chartSharePath(sym, share.id)}`}
    />
  );
}
