// /market-discovery — the fifteen discovery tables, as their own room.
//
// ⚠️ WHY THIS IS A PAGE AND NOT PART OF THE HOMEPAGE. The board first shipped as a sibling of
// HomeClient in app/page.jsx, which placed market tables ABOVE TopNav and TickerTape: the site
// opened with an unbranded grid and the navigation appeared halfway down. It read as two websites
// stacked together because that is what it was. The homepage is being restored separately; the
// tables keep their value here, reached from the nav like every other room.
//
// ⚠️ IT KEEPS EVERY INFRASTRUCTURE PROPERTY IT HAD, AND GAINS ONE. The three reads stay wrapped in
// readDiscoveryBundle's six-hour unstable_cache, one materialized-CTE scan serves all thirteen
// screener-derived tables (verified by EXPLAIN: a single Seq Scan on screener_stocks, 1,497
// buffers), and the component ships no client JS. On the homepage the route itself had to revalidate
// every 300 seconds to match /api/cron/pit-snapshot; here the route window can match the data, so
// ISR and the read cache finally agree at six hours.
import { pageMeta } from '../../lib/seo';
import { readDiscoveryBundle } from '../../lib/home-discovery.server.mjs';
import DiscoveryBoard from '../../components/DiscoveryBoard';
import MarketDiscoveryChrome from './MarketDiscoveryChrome';

export const metadata = pageMeta({
  title: 'Market Discovery — Gainers, Losers, Unusual Volume, Insider & Congressional Buying',
  description:
    'Top gainers and losers, most active, unusual volume, new 52-week highs and lows, overbought '
    + 'and oversold, insider buying and cluster purchases, congressional trades, institutional '
    + 'accumulation, material SEC filings, reported earnings and upcoming ex-dividend dates — from '
    + 'the last completed session.',
  path: '/market-discovery',
});

// ⚠️ SIX HOURS, MATCHING THE SNAPSHOT THIS READS. screener_stocks is rebuilt once a night
// (updated_at 08:30 UTC), so a shorter window would regenerate byte-identical HTML and pay ISR
// writes for it — the waste the ticker routes were corrected for. Nothing here is per-viewer: no
// auth, no cookies, no entitled prices, so one shared cached copy is correct.
export const revalidate = 21600;

export default async function Page() {
  // readDiscoveryBundle settles its own three reads and never rejects, so a gated dividend calendar
  // or a failing 8-K table costs its own panel rather than the page.
  const discovery = await readDiscoveryBundle();
  return (
    <MarketDiscoveryChrome>
      <DiscoveryBoard
        data={discovery.data}
        earnings={discovery.earnings}
        dividends={discovery.dividends}
      />
    </MarketDiscoveryChrome>
  );
}
