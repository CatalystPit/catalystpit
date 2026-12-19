'use client';
import { C, BrandStyles, TopNav, Footer } from '../../../../lib/cp-shared';
import { PUBLIC_SCREENS, screenHref } from '../../../../lib/screener-presets.mjs';

const notes = {
  'unusual-volume': ['What does 2× mean?', 'A million shares traded against an average of half a million gives 2×. The daily ratio uses up to 30 observations including the latest session. Missing ratios are excluded. Compare the price change with the volume spike to see which direction the stock moved.'],
  oversold: ['How low is the RSI?', 'This list ranks RSI from 0.01 through 30, lowest first. Compare the one month return with the latest daily move. A stock can stay oversold while its price continues to fall.'],
  overbought: ['How persistent is the move?', 'This list ranks RSI from 70 through 99.99, highest first. Compare the three month return with the most recent move. A high RSI alone cannot tell you when a trend will end.'],
  'near-52-week-high': ['How close is a stock to its high?', 'A $95 close against a $100 closing high qualifies if volume also reaches 1.5× average. The high uses up to 252 available closes. New listings may have a shorter history. Rows rank by three month return.'],
  'material-8k': ['What changed at the company?', 'Check the item and the original document. Earnings releases and changes in management can both appear on Form 8-K. Market value determines the order here. It says nothing about the size of the event.'],
  'high-return-on-equity': ['What explains the return?', 'A company earning $20 on $100 of equity has a 20% return. A smaller equity base can raise this ratio even when profit stays flat. Compare net margin and debt before drawing conclusions.'],
  'profitable-and-growing': ['Where does growth meet profitability?', 'A business earning $5 on $100 of sales meets the margin threshold. It also needs at least 10% trailing revenue growth. Check the company filings for acquisitions that might explain a jump in sales.'],
};
const labels = { relVol:'Daily volume ratio', volume:'Volume', changePct:'Change', rsi14:'RSI (14)',
  perf1m:'1 month', perf3m:'3 months', marketCap:'Market cap', roe:'ROE', netMargin:'Net margin',
  revGrowthTtm:'Sales growth', sector:'Sector' };
function format(key, val) {
  if (val == null) return '—';
  if (key === 'sector') return val;
  const n = Number(val);
  if (!Number.isFinite(n)) return '—';
  if (key === 'marketCap') return '$' + n.toLocaleString('en-US', { notation:'compact', maximumFractionDigits:2 });
  if (key === 'volume') return n.toLocaleString('en-US');
  return n.toFixed(2) + (key === 'relVol' ? '×' : key === 'rsi14' ? '' : '%');
}

export default function ResearchScreen({ slug, result, rebuilt }) {
  const def = PUBLIC_SCREENS.find(s => s.slug === slug);
  const [question, answer] = notes[slug];
  const link = { color:C.green, fontWeight:600 };
  const cells = { textAlign:'right', whiteSpace:'nowrap', padding:'10px 12px', borderBottom:'1px solid ' + C.border };
  return <div style={{background:C.bg,color:C.text,fontFamily:"'DM Sans', sans-serif"}}>
    <BrandStyles /><TopNav active="Screener" />
    <main style={{maxWidth:1040,margin:'auto',padding:'28px 18px 56px',lineHeight:1.55}}>
      <nav><a style={link} href="/research">Research</a> / <a style={link} href="/screener">Stock screener</a></nav>
      <h1 style={{fontFamily:"'Cormorant Garamond', serif",fontSize:'clamp(30px,4vw,44px)',lineHeight:1.1,color:C.ink}}>{def.heading}</h1>
      <p>{def.question}</p>
      {!result ? <p role="status">Results are temporarily unavailable. Try the full screener.</p> : <>
        <p><strong>{result.total.toLocaleString('en-US')} matches</strong>
          {result.rows.length > 0 && <> · Showing {result.rows.length} led by {result.rows[0].ticker}</>}
          {rebuilt && <> · Screener rebuilt <time dateTime={rebuilt}>{rebuilt.slice(0,10)} UTC</time></>}
        </p>
        {result.rows.length > 0 && <div style={{overflowX:'auto',borderRadius:8,background:C.white}}>
          <table aria-label={def.heading} style={{borderCollapse:'collapse',width:'100%',fontSize:14,fontVariantNumeric:'tabular-nums'}}>
            <thead><tr style={{background:C.surface}}><th style={{...cells,textAlign:'left'}}>Stock</th>
              {result.columns.map(k => <th key={k} style={cells}>{labels[k]}</th>)}</tr></thead>
            <tbody>{result.rows.map(r => <tr key={r.ticker}>
              <th scope="row" style={{...cells,textAlign:'left',whiteSpace:'normal'}}>
                <a style={link} href={'/ticker/'+encodeURIComponent(r.ticker)}>{r.ticker}</a>
                <div style={{fontWeight:400,fontSize:12,color:C.muted}}>{r.company}</div>
              </th>
              {result.columns.map(k => <td key={k} style={cells}>{format(k,r[k])}</td>)}
            </tr>)}</tbody>
          </table>
        </div>}
      </>}
      <p><a style={link} href={screenHref(result || def)}>Open these filters in the full screener →</a></p>
      <h2>Selection rules</h2><p>{def.criteria}</p>
      <h2>{question}</h2><p>{answer}</p>
      {slug === 'material-8k' && <a style={link} href="/filings/material-8k">Read the latest material filings</a>}
      <h2>Related stock screens</h2>
      <nav style={{display:'flex',flexWrap:'wrap',gap:'12px 22px'}}>{PUBLIC_SCREENS.filter(s => s.slug !== slug).map(s =>
        <a key={s.slug} style={link} href={'/research/screens/'+s.slug}>{s.heading}</a>)}</nav>
    </main><Footer />
  </div>;
}
