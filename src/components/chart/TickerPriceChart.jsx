'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { C, Dot } from '../../lib/cp-shared';
import { NO_ADS } from '../../lib/adsense.mjs';
import { workspaceLink, comparisonLink } from '../../lib/research/chart-workspace.mjs';
import CPChart from './CPChart';
import DailyTechnicalResearch from '../research/DailyTechnicalResearch';
import { useTickerEvidence } from '../../lib/chart/use-ticker-evidence';
import { parseChartShareParams } from '../../lib/chart/chart-share.mjs';
// The two whitelists a shared link is validated against, imported from the registries themselves
// rather than retyped — so an interval that is removed or an indicator that is renamed cannot stay
// reachable through an old URL.
import { TIMEFRAMES } from '../../lib/chart/chart-source.mjs';
import { INDICATORS } from '../../lib/chart/chart-indicators.mjs';
import { CHART_TYPE_IDS } from '../../lib/chart/chart-types.mjs';

const TIMEFRAME_IDS = TIMEFRAMES.map((t) => t.id);

// The ticker page's price chart: the Catalyst Pit card shell around CPChart, plus the Evidence
// Timeline's data.
//
// Replaces the licensed TradingView Advanced Chart widget for US EQUITIES ONLY. The futures blocks
// further down that page still use the widget, deliberately: they address TradingView symbols
// ("CME_MINI:ES1!") and our licensed data is Tiingo for both daily and intraday bars, which
// covers neither futures continuations nor their symbology. Swapping those would produce an empty
// chart, so they are left alone until a futures source exists.
//
// ── WHY THE HOST FETCHES, NOT THE CHART ─────────────────────────────────────
//
// CPChart is a renderer and is used by the Terminal too. Putting the query here keeps the chart
// free of data concerns, and means the Evidence Timeline and What Changed are two consumers of one
// API rather than two places that know how to ask.

// ⚠️ THE FETCH MOVED, THE BEHAVIOUR DID NOT. Everything this file used to do — the window derived
// from the default timeframe, clearing before the request so the previous ticker's markers cannot
// sit over the new ticker's candles, discarding a superseded response, resolving a failure to "no
// evidence" rather than an error — now lives in useTickerEvidence, because the Terminal renders the
// same chart and needed the same guarantees. One implementation, two hosts.

export default function TickerPriceChart({ symbol, company = null }) {
  const router = useRouter();
  const evidence = useTickerEvidence(symbol);
  const [dailyResearch, setDailyResearch] = useState(null);

  /**
   * ── ⚠️ A SHARED CHART LINK IS READ HERE, ONCE, FROM window.location ───────
   *
   * The host owns the URL on this page — CPChart is a renderer and is also a Terminal panel, where
   * there is no page URL to read — so the parse belongs here and the chart takes a plain object.
   *
   * ⚠️ NOT useSearchParams. That hook needs a Suspense boundary at build time and opts the route
   * out of the static shell /ticker/[symbol] was explicitly converted to (generateStaticParams plus
   * revalidate). A one-shot read in an effect is client-only and costs the static render nothing.
   *
   * ⚠️ AND NOTHING HERE CREATES AN INDEXABLE URL. The page declares a self-canonical to the bare
   * /ticker/SYMBOL path, so ?tf=1h&cmp=MSFT resolves to the one canonical page however many chart
   * configurations get shared. See chartShareUrl.
   */
  const [shared, setShared] = useState(null);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.location.search) return;
    const parsed = parseChartShareParams(window.location.search, {
      allowedTf: TIMEFRAME_IDS,
      allowedIndicators: Object.keys(INDICATORS),
      allowedChartTypes: CHART_TYPE_IDS,
    });
    if (Object.keys(parsed).length) setShared(parsed);
  }, []);

  return (
    // ⚠️ data-cp-noads — a chart and the evidence rail beside it are read together; an ad inserted
    // between them is read as part of the price history. See lib/adsense.mjs.
    <div {...NO_ADS} style={{ marginTop: 14, background: C.white, border: `1px solid ${C.border}`, borderRadius: 10, overflow: 'hidden' }}>
      <div style={{ padding: '10px 16px', borderBottom: `1px solid ${C.border}`, background: C.surface,
        display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
        <Dot /><span style={{ fontSize: 13, fontWeight: 600, color: C.ink }}>Price chart</span>
        <a href={workspaceLink([symbol])} style={{fontSize:12,color:C.green,fontWeight:600,marginLeft:'auto'}}>Chart workspace</a>
        <a href={comparisonLink([symbol])} style={{fontSize:12,color:C.green,fontWeight:600}}>Compare</a>
        {evidence?.length > 0 && (
          <span style={{ fontSize: 10, color: C.muted }}>
            {evidence.length} evidence event{evidence.length === 1 ? '' : 's'} · click to inspect · zoom for full labels
          </span>
        )}
      </div>
      {/* A real height: the chart autosizes to its host, and a host with no height renders nothing. */}
      <div className="cp-ticker-chart-host" style={{ padding: 14, height: 'clamp(460px, 62vh, 700px)', display: 'flex', flexDirection: 'column',minWidth:0 }}>
        <style>{'@media(max-width:600px){.cp-ticker-chart-host{height:clamp(400px,62dvh,570px)!important;padding:6px!important;min-width:0}}'}</style>
        {/* HERE the page owns the symbol, so picking one in the chart navigates to that ticker's
            page rather than leaving this chart on a symbol the rest of the page is not about. In a
            Terminal panel the chart owns it instead and nothing navigates — see CPChart. */}
        {/* One candle per trading day, five years of them — the same default every chart opens on. */}
        <CPChart symbol={symbol} initialTimeframe="1D" transparent evidence={evidence}
          // The resolved company name, for the share card's header. Omitted rather than guessed
          // when the page does not have one.
          company={company}
          initialShared={shared}
          onDailyResearch={setDailyResearch}
          onSymbolPick={(s) => router.push(`/ticker/${encodeURIComponent(s)}`)} />
      </div>
      <DailyTechnicalResearch snapshot={dailyResearch} symbol={symbol} />
    </div>
  );
}


