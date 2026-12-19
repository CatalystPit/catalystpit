'use client';

// THE ROOM'S FRAME — nav, tape, footer — around a SERVER-RENDERED board.
//
// ⚠️ A TWO-LINE CLIENT BOUNDARY, FOR THE SAME REASON app/HomeClient.jsx IS ONE. TopNav and
// TickerTape are client components (the tape polls prices, the nav tracks the viewport), and a
// server component cannot import them. But a client component MAY render children it is handed — so
// page.jsx builds <DiscoveryBoard/> on the server and passes it through here as a node. The board
// keeps its server rendering, its six-hour cache and its crawlable markup; this file only supplies
// the chrome around it.
//
// ⚠️ THE CHROME IS COPIED FROM THE OTHER ROOMS, NOT INVENTED. ScreenerClient opens with exactly this
// shell — the same wrapper div, BrandStyles, TopNav, and Footer at the end. Writing a second house
// style for one page is how a site starts looking like two sites, which is the defect that moved
// these tables off the homepage in the first place.
import { C, BrandStyles, TopNav, Footer } from '../../lib/cp-shared';

export default function MarketDiscoveryChrome({ children }) {
  return (
    <div style={{ fontFamily: "'DM Sans',sans-serif", background: C.bg, color: C.text, minHeight: '100vh' }}>
      <BrandStyles />
      <TopNav active="Market Discovery" />
      {/* ⚠️ NO TICKER TAPE HERE, AND NOT BY OVERSIGHT. TickerTape takes `tickers` from whoever
          renders it and shows "Loading market data…" when it has none — on the homepage CatalystPit
          hands it priced symbols it already fetched, but nothing on this page fetches prices, so the
          strip would say "Loading" forever. Fetching them would add a per-visitor price request to a
          page whose whole point is that it costs one cached query every six hours.
          Screener and Insiders render TopNav and Footer without the tape for the same reason, so
          omitting it is also what matches the rest of the site. */}
      {children}
      <Footer />
    </div>
  );
}
