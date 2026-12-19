'use client';

// THE FRAME EVERY SERVER-RENDERED ROOM WEARS — nav, brand styles, footer.
//
// ⚠️ A TWO-LINE CLIENT BOUNDARY, FOR THE SAME REASON app/HomeClient.jsx IS ONE. TopNav is a client
// component (it measures the viewport to decide what overflows into More), and a server component
// cannot import one. But a client component MAY render children it is handed — so a room builds its
// table on the server and passes it through here as a node. The content keeps its server rendering,
// its cache and its crawlable markup; this file only supplies the chrome.
//
// ⚠️ THE CHROME IS COPIED FROM ScreenerClient, NOT INVENTED: same wrapper div, BrandStyles, TopNav,
// Footer. Writing a second house style for one page is how a site starts looking like two sites,
// which is the defect that moved the discovery tables off the homepage in the first place.
//
// ⚠️ NO TICKER TAPE. TickerTape takes `tickers` from whoever renders it and shows
// "Loading market data…" when it has none — on the homepage CatalystPit hands it priced symbols it
// already fetched, but a cached server room fetches no prices, so the strip would say Loading
// forever. Fetching them would add a per-visitor price request to pages whose whole point is that
// they cost one cached query. Screener and Insiders omit it for the same reason.
import { C, BrandStyles, TopNav, Footer } from '../lib/cp-shared';

export default function RoomChrome({ active, children }) {
  return (
    <div style={{ fontFamily: "'DM Sans',sans-serif", background: C.bg, color: C.text, minHeight: '100vh' }}>
      <BrandStyles />
      <TopNav active={active} />
      {children}
      <Footer />
    </div>
  );
}
