import { ClerkProvider } from '@clerk/nextjs';
import { SITE_URL, SITE_NAME } from '../lib/seo';
import XTapeDock from '../components/XTapeDock';
import WatchlistDock from '../components/WatchlistDock';
import { Analytics } from '@vercel/analytics/next';
import AdSenseLoader from '../components/AdSenseLoader';
import AdSlot from '../components/ads/AdSlot';
import { ADSENSE_CLIENT } from '../lib/adsense.mjs';
import { shellPrePaintScript } from '../lib/dock-shell.mjs';

// metadataBase is what makes every relative URL below — and in every page's generateMetadata —
// resolve against the CANONICAL host. Without it Next emits relative og:image/canonical values that
// some crawlers resolve against whichever host they happened to fetch, which is how a site ends up
// indexed on both apex and www. SITE_URL is www, matching the production redirect.
//
// `url` was previously the APEX (https://catalystpit.com), which production 307s away from — so the
// canonical we advertised pointed at a redirect. It is now the host we actually serve.
export const metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: 'CatalystPit · Live Market Intelligence',
    // Pages set a bare title and get the brand appended; a page may opt out with `absolute`.
    template: '%s · CatalystPit',
  },
  description: 'Every catalyst. Before the bell. Insider trades, Congress trades, 13F institutional activity, SEC filings and real-time market news in one place.',
  applicationName: SITE_NAME,
  alternates: { canonical: '/' },
  openGraph: {
    title: 'CatalystPit · Live Market Intelligence',
    description: 'Every catalyst. Before the bell.',
    url: SITE_URL,
    siteName: SITE_NAME,
    type: 'website',
    locale: 'en_US',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'CatalystPit · Live Market Intelligence',
    description: 'Every catalyst. Before the bell.',
    creator: '@CatalystPit',
    site: '@CatalystPit',
  },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, 'max-image-preview': 'large', 'max-snippet': -1 },
  },
}

// ── structured data ─────────────────────────────────────────────────────────
// CONSERVATIVE BY DESIGN. Only two types, and only facts the site itself demonstrates: who publishes
// it, what it is called, where it lives, and its own search endpoint. No founder, no address, no
// aggregateRating, no sameAs — none of that is verifiable from this repository, and inventing it is
// how structured data becomes a liability rather than an asset.
//
// The logo is the wordmark this app already draws (see Logo in cp-shared), rendered by the icon
// route rather than a new mark.
/**
 * GOOGLE ADSENSE — OWNERSHIP HERE, THE LOADER IN <AdSenseLoader/>.
 *
 * ⚠️ THIS COMMENT USED TO SAY "SITE VERIFICATION ONLY", and that was the reasoning that let a Pro
 * subscriber be served the advertising stack. The tag was described as proving domain ownership, on the
 * grounds that no ad unit was declared anywhere in the codebase — but Auto Ads is an account setting,
 * so the loader requests placements and injects the slot itself. Measured on production it sets a
 * .doubleclick.net cookie on a first visit with nothing filled. It was never "verification only".
 *
 * So the two jobs are now separated, because they have different audiences:
 *
 *   ownership  — must be provable to Google for EVERY visitor, including the Pro users who will never
 *                load advertising. Asserted by the meta tag below: no request, no execution, no cookie.
 *   the loader — only for visitors eligible to see advertising. Created by <AdSenseLoader/> after the
 *                entitlement is known, and never created at all for Pro or Elite.
 *
 * ⚠️ WHY THE LOADER CANNOT STAY IN THIS HEAD. Deciding eligibility here means calling auth() in the
 * root layout, which opts every page into dynamic rendering and puts a Clerk API round-trip in front of
 * first byte on every navigation — 142 static pages, ticker SEO and the edge cache all paying for an
 * advertising decision. Advertising is secondary to the product and does not get to hold the door.
 *
 * The publisher id and the loader URL now live in lib/adsense.mjs, because the meta tag here and the
 * loader there both need the id and two hand-copied copies is how one becomes the wrong account.
 */

const ORG_LD = {
  '@context': 'https://schema.org',
  '@type': 'Organization',
  '@id': `${SITE_URL}/#organization`,
  name: SITE_NAME,
  alternateName: 'Catalyst Pit',
  url: SITE_URL,
  logo: `${SITE_URL}/icon`,
  publishingPrinciples: `${SITE_URL}/research/editorial-standards`,
  description: 'Market intelligence covering insider trades, Congressional trading, institutional 13F activity, SEC filings and market news.',
};

// SearchAction points at the screener's existing ticker filter — a real, working endpoint on this
// site. It is not a claim about a feature that does not exist.
const SITE_LD = {
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  '@id': `${SITE_URL}/#website`,
  name: SITE_NAME,
  alternateName: 'Catalyst Pit',
  url: SITE_URL,
  publisher: { '@id': `${SITE_URL}/#organization` },
  potentialAction: {
    '@type': 'SearchAction',
    target: { '@type': 'EntryPoint', urlTemplate: `${SITE_URL}/screener?ticker={search_term_string}` },
    'query-input': 'required name=search_term_string',
  },
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  // Required for env(safe-area-inset-*) to resolve to anything but 0 on iOS. Without it the dock
  // launchers sit at a flat 16px from the bottom, which on a notched iPhone puts them under the
  // home indicator. The page itself still respects the safe area because nothing is full-bleed.
  viewportFit: 'cover',
};

export default function RootLayout({ children }) {
  return (
    <ClerkProvider>
      {/* ⚠️ suppressHydrationWarning IS LOAD-BEARING, NOT COSMETIC.
          The no-flash script below sets data-theme on <html> before paint, so the client DOM
          carries an attribute the server never rendered. Without this, that is a hydration
          mismatch on the root element and React may reconcile the attribute AWAY — the page
          reverts to light on arrival, and because the script only runs on a document load, it
          does not come back until the reader clicks the toggle. This is the documented pattern
          for a pre-paint theme script; every app-router theme library sets it. */}
      <html lang="en" suppressHydrationWarning>
        <head>
          {/* Apply the saved theme before first paint to avoid a flash of light. */}
          <script dangerouslySetInnerHTML={{ __html: "try{if(localStorage.getItem('cp_theme')==='dark')document.documentElement.setAttribute('data-theme','dark');}catch(e){}" }} />
          {/* ⚠️ AND THE SHELL'S MARGIN, FOR THE SAME REASON THE THEME IS HERE.
              Reserve the desktop Tape width before paint. Watchlist resolves after sign-in. */}
          <script dangerouslySetInnerHTML={{ __html: shellPrePaintScript() }} />
          {/* The old <link rel="icon" href="/favicon.ico"> pointed at a 404 — there is no public/
              directory in this repo at all. Next now generates the icon from app/icon.jsx and emits
              the correct <link> itself, so the hand-written tag is gone rather than replaced. */}
          {/* Organization + WebSite, emitted server-side so a crawler sees them without running JS. */}
          <script type="application/ld+json"
            dangerouslySetInnerHTML={{ __html: JSON.stringify(ORG_LD) }} />
          <script type="application/ld+json"
            dangerouslySetInnerHTML={{ __html: JSON.stringify(SITE_LD) }} />
          {/* ⚠️ SITE OWNERSHIP, SERVER-RENDERED FOR EVERY VISITOR — AND DELIBERATELY NOT THE LOADER.
              The loader used to sit here as an unconditional async script tag, which meant Pro
              subscribers were served the advertising stack too, against the Terms. It now lives in
              <AdSenseLoader/> and is created only for visitors eligible to see advertising.

              Ownership still has to be provable to Google for everyone, including the Pro users who
              will never load the loader — so it is asserted with the meta tag instead. A meta tag
              makes no request, executes nothing and sets no cookie, so it is safe on a page that must
              stay entirely free of advertising. */}
          <meta name="google-adsense-account" content={ADSENSE_CLIENT} />
          <link rel="preconnect" href="https://fonts.googleapis.com" />
          <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
          {/* Keep the first paint stable: a slow optional font uses the existing fallback for this visit instead of reflowing every table after paint. */}
          <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,300;0,500;0,600;1,600;1,700&family=DM+Sans:wght@300;400;500;600;700&family=Inter:wght@400;500;600;700&display=optional" />
          <style>{`
            /* Only the Tape and signed-in Watchlist can reserve desktop space. */
            #cp-shell { margin-left: var(--cp-tape, 0px); margin-right: var(--cp-watch, 0px); }
            /* ⚠️ THE TRANSITION IS SCOPED, AND THAT SCOPE IS THE FIX. Animating a MARGIN animates
               layout, so every frame of it is a layout-shift entry. That is correct and wanted when
               a reader toggles a dock, and it was the single largest CLS term on every desktop page
               when it also covered the initial restore. data-cp-docks-armed is set two frames after
               the pre-paint script above, so the first margin is painted, never animated. */
            html[data-cp-docks-armed] #cp-shell { transition: margin 0.25s ease; }
            .cp-num {
              font-family: 'Inter', sans-serif !important;
              font-weight: 600 !important;
              font-variant-numeric: tabular-nums !important;
            }
            .cp-tkr {
              font-family: 'Inter', sans-serif !important;
              font-weight: 700 !important;
              letter-spacing: 0.02em !important;
            }
            .cp-body-grid {
              max-width: 1380px;
              margin: 0 auto;
              padding: 16px 24px;
              display: grid;
              grid-template-columns: minmax(0, 1fr) 300px;
              gap: 16px;
            }
            @media (max-width: 860px) {
              .cp-body-grid { grid-template-columns: minmax(0, 1fr); }
            }
            /* Desktop-rail-only: shown beside the main column, hidden once the
               grid collapses to one column (≤860px) so sidebar widgets that
               duplicate main-column content don't stack as a second copy. */
            .cp-rail-only { display: block; }
            @media (max-width: 860px) {
              .cp-rail-only { display: none; }
            }
            /* Keep the wordmark left; align the research links beside the controls on wide screens.
               Safe alignment retains the existing overflow/More behavior while the row is measured. */
            .cp-nav-links  { display: flex; justify-content: flex-end; justify-content: safe flex-end; }
            .cp-nav-search { display: flex; }
            .cp-nav-burger { display: none; }
            .cp-nav-menu   { display: none; }
            .cp-nav-auth-menu { display: none; }
            .cp-nav-quick-login, .cp-nav-mobile-theme, .cp-nav-mobile-search { display: none; }
            .cp-nav-theme { display: flex; }
            .cp-nav-search-input::placeholder { color: #6B7280; }
            @media (max-width: 860px) {
              .cp-nav-links  { display: none; }
              .cp-nav-search { display: none; }
              .cp-nav-burger { display: inline-flex; }
               .cp-nav-menu   { display: flex; }
              .cp-nav-mobile-search { display: inline-flex; width: 40px; height: 44px; }
              .cp-nav-burger { height: 44px !important; }
              .cp-nav-notifications { position: static !important; }
              .cp-nav-notifications > button { width: 40px; height: 44px; align-items:center; justify-content:center; }
              .cp-notification-panel { top:100% !important; right:8px !important; width:min(320px, calc(100vw - 16px)) !important; max-height:min(420px, calc(100dvh - 60px)) !important; }
              .cp-nav-logo { white-space:nowrap; flex-shrink:0; }
              .cp-nav-menu > button { flex-shrink:0; }
              .cp-nav-menu a { flex-shrink:0; }
            }
            /* PHONE WIDTHS. Log In / Start Free leave the bar and reappear in the menu. Measured
               before this rule: the hamburger sat at x384-420 regardless of viewport, so at 320/360/
               390 it was 100/60/30px past the right edge and the menu could not be opened at all —
               and at 320 the "Start Free" label itself was clipped to "Star". 430px keeps both
               buttons in the bar, which is where they still fit. */
            @media (max-width: 600px) {
              .cp-nav-auth      { display: none !important; }
              .cp-nav-auth-menu { display: flex; }
              .cp-nav-quick-login { display: inline-flex; }
              .cp-nav-theme { display: none; }
              .cp-nav-mobile-theme { display: block; }
              .cp-topnav { padding: 0 12px !important; }
               .cp-nav-controls { margin-left: 6px !important; gap:6px !important; }
              .cp-nav-quick-login { min-height:44px !important; }
            }
            @media (max-width: 359px) {
              .cp-nav-logo span { font-size: 25px !important; }
              .cp-nav-mobile-search { width: 32px; }
              .cp-nav-controls { gap:4px !important; }
            }
            .tk-keystats { display: grid; grid-template-columns: repeat(3, 1fr); column-gap: 32px; }
            @media (max-width: 899px) { .tk-keystats { grid-template-columns: repeat(2, 1fr); } }
            @media (max-width: 599px) { .tk-keystats { grid-template-columns: 1fr; } }
            .tk-hero-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; }
            @media (max-width: 899px) { .tk-hero-grid { grid-template-columns: repeat(3, 1fr); } }
            @media (max-width: 599px) { .tk-hero-grid { grid-template-columns: repeat(2, 1fr); } }
            /* MARKET STRUCTURE timeframes. Three across on desktop, ONE on a phone — the price
               zones inside must never be squeezed into a column narrow enough to truncate them,
               which is the failure the Consensus panel shows at the same widths. */
            .ms-tf-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
            @media (max-width: 1099px) { .ms-tf-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
            @media (max-width: 719px)  { .ms-tf-grid { grid-template-columns: minmax(0, 1fr); } }
            .tk-chart { height: 400px; }
            @media (max-width: 599px) { .tk-chart { height: 280px; } }
            .bb-cols { display: flex; gap: 28px; }
            @media (max-width: 860px) { .bb-cols { flex-direction: column; gap: 20px; } }
            /* Homepage MARKETS: one chart per row on phones — see the comment at the grid itself. */
            /* ⚠️ MARKET BREADTH COLLAPSES WITH IT, at the same breakpoint and in the same rule. The four
               breadth cards sit directly beneath these four charts and are meant to read as one block,
               so the two grids have to break together; when breadth sized itself from its container
               instead, the deployed page put four breadth cards under two charts at a wide column and
               two under one on a phone. Add a column to one selector and the other needs it too. */
            @media (max-width: 430px) {
              .cp-mkt-grid, .cp-breadth-grid { grid-template-columns: 1fr !important; }
            }
            /* TOUCH TARGETS. Only the shared nav controls, which are the ones a phone user must hit
               and which measured 26-32px. Table rows, chips and dense data controls are deliberately
               NOT included: they work today and inflating them would break the tables. */
            @media (max-width: 860px) {
              .cp-nav-menu a { min-height: 44px; display: flex; align-items: center; }
              .cp-theme-toggle { width: 40px !important; height: 40px !important; }
            }
            /* MICRO-TEXT FLOOR. 9px letter-spaced labels are legible on a desktop monitor and are not
               on a phone; measured minimums were 7-9px. Raised to 11px on phones only, and scoped to
               the shared label/badge classes rather than applied to every element, so table density
               and numeric columns are untouched. */
            @media (max-width: 600px) {
              .cp-body-grid { padding:12px; }
              .cp-screen-toolbar > :is(input,select,button,a) { min-height:40px; max-width:100%; }
              .cp-screen-filter-row { flex-wrap:wrap; gap:4px !important; }
              .cp-screen-filter-row > span:first-child { font-size:12px !important; white-space:normal !important; max-width:100% !important; flex-basis:100% !important; }
              .cp-screen-filter { padding:5px 0; }
              .cp-screen-filter select, .cp-screen-filter input { min-height:38px; font-size:14px !important; }
              .cp-corp-holding-row { flex-wrap:wrap; }
              .cp-corp-holding-issuer { flex-basis:100% !important; white-space:normal !important; overflow-wrap:anywhere; }
              .cp-mobile-tape button[aria-label="Collapse tape"] { min-width:44px; min-height:44px; }
              .cp-microlabel { font-size: 11px !important; letter-spacing: 0.4px !important; }
              /* Wider fade + more left padding so the badge never sits on a live price. */
              .cp-tape-delayed { padding-left: 56px !important;
                background: linear-gradient(to right, rgba(255,255,255,0) 0%, var(--cp-white,#FFFFFF) 55%) !important; }
            }
          `}</style>
        </head>
        <body style={{ margin: 0, padding: 0 }}>
          {/* App shell — pushed right by the open Tape dock (--cp-tape) so content never sits
              under the panel. Block element, so the margin shrinks its width (no horizontal
              scroll) and shifts the sticky nav/ticker with it. The dock renders OUTSIDE the
              shell, so it stays pinned at the left edge. */}
          <div id="cp-shell">
            {/* ⚠️ SITEWIDE PLACEMENTS, IN THE SHELL RATHER THAN IN TWENTY-THREE PAGES.
                Every page is a thin server wrapper around its own client component, so placing the
                slots here covers all of them — homepage, news, Pit Scan, Consensus, screener, ticker
                research, insiders, politicians, institutions, markets, heatmap, Fear & Greed,
                dividends, feed, leaderboard — with ONE edit and without opening a single research
                component. Nothing about how research renders changes.

                They sit OUTSIDE {children}, above and below it, in normal document flow with no
                position and no z-index. That is what makes "never over a chart, a table, the
                navigation or a control" a structural property rather than a promise: a sibling of
                the page content cannot overlap it.

                Both render nothing at all until two things are true — the visitor is eligible, and
                the placement has a real ad unit id from the dashboard. See AdSlot.

                ⚠️ THE TOP PLACEMENT IS NO LONGER THE FIRST ELEMENT OF THE DOCUMENT, and that is the
                point of this arrangement. It used to be emitted before {children}, which on every
                page meant above <TopNav/> — an advertisement above this site's own wordmark, and
                the one position from which appearing after first paint moves every visible element
                on the page. Both slots are now emitted AFTER the page, and the top one relocates
                itself to below the first block that fills a screen. Measured sixteen routes to
                establish that no shared selector can express that position; the rule, the
                measurements and the reason a reserved height is the wrong fix here are in
                lib/ad-anchor.mjs. If no safe boundary exists on a page, the slot stays here, which
                is after the content and therefore still cannot shift anything above the fold. */}
            {children}
            <AdSlot placement="top" minHeight={90} belowFold />
            <AdSlot placement="bottom" minHeight={90} />
          </div>
          <XTapeDock/>
          <WatchlistDock/>
          {/* ⚠️ TRAFFIC ANALYTICS, AND DELIBERATELY THE COOKIELESS KIND. Vercel Web Analytics gives
              page views, referrers, landing pages, device type and country without setting a cookie,
              without a device or cross-site identifier, and without a new processor — Vercel already
              hosts the app and is already named in the Privacy Policy. Anything with session replay or
              fingerprinting would need approval and does not ship here.

              ⚠️ THIS COMMENT USED TO ADD "still no advertising or tracking cookies", which was a claim
              about the whole page rather than about Analytics, and the AdSense loader below made it
              false: a .doubleclick.net cookie is now set on a first visit. Analytics itself is still
              cookieless — that part is unchanged — but section 2.2 no longer rests on there being no
              advertising cookies at all, only on us not setting them.

              ⚠️ IT NEEDS THE DASHBOARD SWITCH TOO. The script only collects once Web Analytics is
              enabled for the project in Vercel; until then this renders and reports nothing, which is
              why the absence of data is not evidence that the code is wrong. */}
          <Analytics />
          {/* ⚠️ RENDERS NOTHING. It decides whether this visitor is eligible for advertising and, only
              if so, creates the AdSense loader. Placed at the end of <body> with the other
              after-paint concerns: it must never be in the critical path. */}
          <AdSenseLoader />
        </body>
      </html>
    </ClerkProvider>
  );
}
