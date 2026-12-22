'use client';

import { useEffect,useMemo,useRef,useState } from 'react';
import { C,BrandStyles,TopNav,Footer,useTheme } from '../../lib/cp-shared';
import { NO_ADS } from '../../lib/adsense.mjs';
import { parseSymbols,validRange,COMPARISON_RANGES,MAX_COMPARE_SYMBOLS,workspaceLink,comparisonLink } from '../../lib/research/chart-workspace.mjs';
import { COMPARISON_GROUPS,STATEMENT_FIELDS,metricDisplay,alignComparison,loadComparison,loadAnnualSnapshots } from '../../lib/research/stock-comparison.mjs';
import { SCREEN_COLUMNS } from '../../lib/screener-layout.mjs';

const card={background:C.white,border:'1px solid '+C.border,borderRadius:10,padding:16,minWidth:0};
const button={font:'inherit',minHeight:42,padding:'8px 12px',border:'1px solid '+C.border,borderRadius:6,background:C.white,color:C.ink,fontSize:13,fontWeight:600,cursor:'pointer'};
const primary={...button,background:C.green,color:'#fff',borderColor:C.green};
const shades=Array.from({length:25},(_,i)=>'hsl('+Math.round((i*137.508)%360)+' 62% '+(i%2?45:38)+'%)');
const compact=new Intl.NumberFormat('en-US',{notation:'compact',maximumFractionDigits:2});
const pct=v=>Number.isFinite(v)?(v>0?'+':'')+v.toFixed(2)+'%':'—';

function PerformancePlot({series}) {
  const host=useRef(null),theme=useTheme();
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    if(!series.length)return;
    let closed=false,chart=null;
    setFailed(false);
    (async()=>{
      try{
        const lw=await import('lightweight-charts');
        if(closed||!host.current)return;
        const dark=theme==='dark';
        chart=lw.createChart(host.current,{
          autoSize:true,layout:{background:{type:'solid',color:dark?'#17221c':'#ffffff'},textColor:dark?'#c6d3ca':'#43534a',
            attributionLogo:true},grid:{vertLines:{color:dark?'#29382f':'#edf0ed'},horzLines:{color:dark?'#29382f':'#edf0ed'}},
          timeScale:{timeVisible:false},rightPriceScale:{borderVisible:false},
          localization:{priceFormatter:pct},
        });
        series.forEach((s,i)=>{
          const line=chart.addSeries(lw.LineSeries,{color:shades[i],lineWidth:2,priceLineVisible:false,lastValueVisible:true,
            title:s.symbol,priceFormat:{type:'custom',minMove:.01,formatter:pct}});
          line.setData(s.points);
        });
        chart.timeScale().fitContent();
      }catch{if(!closed)setFailed(true);}
    })();
    return ()=>{closed=true;chart?.remove();};
  },[series,theme]);
  return <div>
    <div className="cp-compare-legend">{series.map((s,i)=><div key={s.symbol}><span style={{background:shades[i]}} className="cp-compare-swatch"/><b>{s.symbol}</b> <span style={{fontVariantNumeric:'tabular-nums'}}>{pct(s.change)}</span>{s.stale&&<small> Cached</small>}</div>)}</div>
    <div ref={host} role="img" aria-label="Aligned split-adjusted price change chart; exact ending returns are shown above" style={{height:'clamp(240px,42vh,410px)',width:'100%',minWidth:0}}/>
    {failed&&<p role="status">The chart renderer is unavailable. The measured returns above remain available.</p>}
  </div>;
}
function Matrix({aligned}) {
  const {included,correlations,pairs}=aligned;
  if(!correlations.length)return null;
  return <section style={card}>
    <h2>Daily return correlation</h2>
    <p className="cp-compare-note">{pairs} matched consecutive trading-session returns. Pearson correlation, not a forecast. At least 20 paired observations and nonzero variance are required.</p>
    <div className="cp-compare-table" tabIndex={0} role="region" aria-label="Correlation matrix; scroll horizontally">
      <table><thead><tr><th scope="col">Ticker</th>{included.map(s=><th scope="col" key={s}>{s}</th>)}</tr></thead>
        <tbody>{included.map((s,i)=><tr key={s}><th scope="row">{s}</th>{included.map((t,j)=>{
          const v=correlations[i]?.[j];
          const background=Number.isFinite(v)?v>=0?'rgba(36,141,79,'+(Math.abs(v)*.18)+')':'rgba(197,57,57,'+(Math.abs(v)*.18)+')':C.white;
          return <td key={t} style={{background}}>{Number.isFinite(v)?v.toFixed(3):'—'}</td>;
        })}</tr>)}</tbody>
      </table>
    </div>
  </section>;
}
function Metrics({symbols,data}) {
  if(!data.rows)return <section style={card}><h2>Stock fundamentals</h2><p role="status">{data.screenError||'Screener snapshot unavailable'}</p></section>;
  return <section style={card}>
    <h2>Side-by-side stock research</h2>
    <p className="cp-compare-note">Existing SEC-based and completed-session screener metrics. Snapshot update time is not a filing date or intraday quote. Fiscal-year labels apply to the specific annual ratios. Dashes indicate unavailable evidence.</p>
    <div tabIndex={0} role="region" aria-label="Comparison table; scroll horizontally" className="cp-compare-table">
      <table>
        <thead><tr><th scope="col">Metric</th>{symbols.map(s=><th scope="col" key={s}><a href={'/ticker/'+encodeURIComponent(s)}>{s}</a><br/>
          <small>{data.rows[s]?'Snapshot '+(data.rows[s].updatedAt?.slice(0,10)||'date unavailable'):'No exact row'}</small></th>)}</tr></thead>
        <tbody>{COMPARISON_GROUPS.map(group=><GroupRows key={group.title} group={group} symbols={symbols} rows={data.rows}/>)}</tbody>
      </table>
    </div>
  </section>;
}
function GroupRows({group,symbols,rows}) {
  return <>
    <tr><th className="cp-compare-group" colSpan={symbols.length+1} scope="colgroup">{group.title}</th></tr>
    {group.keys.map(k=><tr key={k}><th scope="row">{SCREEN_COLUMNS[k][0]}</th>{symbols.map(s=><td key={s}>{metricDisplay(k,rows[s])}</td>)}</tr>)}
  </>;
}
function AnnualStatements({symbols,annual,loading,onLoad}) {
  return <section style={card}>
    <div className="cp-compare-heading"><div><h2>Latest annual financial statements</h2>
      <p className="cp-compare-note">Exact filed fiscal year and reporting currency per issuer. No currency conversion or substitution of contract revenue for total revenue. Select a value’s source to view the SEC filing.</p></div>
      {!annual&&<button type="button" onClick={onLoad} disabled={loading} style={button}>{loading?'Loading filings…':'Load annual statements'}</button>}
    </div>
    {annual&&<div role="region" aria-label="Annual financial statement comparison; scroll horizontally" tabIndex={0} className="cp-compare-table">
      <table><thead><tr><th scope="col">Financial statement metric</th>{symbols.map(s=>{
        const a=annual.result[s];return <th key={s} scope="col"><a href={'/ticker/'+encodeURIComponent(s)}>{s}</a>
          <br/><small>{a?a.end+' · '+a.currency+(a.stale?' · cached':''):annual.errors[s]||'Unavailable'}</small></th>;
      })}</tr></thead><tbody>
        {STATEMENT_FIELDS.map(([,key,label])=><tr key={key}><th scope="row">{label}</th>{symbols.map(s=>{
          const cell=annual.result[s]?.cells[key];return <td key={s}>{!cell?'—':<div>
            <span title={String(cell.value)}>{compact.format(cell.value)}</span>
            <div style={{display:'flex',flexWrap:'wrap',justifyContent:'flex-end',gap:5,marginTop:2}}>
              {cell.links.map((l,i)=><a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer" title={l.filed||'SEC filing'} style={{fontSize:11}}>SEC {cell.links.length>1?i+1:''}</a>)}
            </div></div>}</td>;
        })}</tr>)}
      </tbody></table>
    </div>}
  </section>;
}
export default function StockComparison(){
  const [draft,setDraft]=useState('AAPL, MSFT'),[range,setRange]=useState('1Y');
  const [result,setResult]=useState(null),[annual,setAnnual]=useState(null),[loading,setLoading]=useState(false),[annualLoading,setAnnualLoading]=useState(false);
  const [notice,setNotice]=useState(''),[progress,setProgress]=useState('');
  const mainRequest=useRef(null),secRequest=useRef(null);
  useEffect(()=>{
    const q=new URLSearchParams(window.location.search);
    if(q.has('symbols')){const s=parseSymbols(q.get('symbols'));if(s)setDraft(s.join(', '));}
    if(q.has('range'))setRange(validRange(q.get('range')));
    return ()=>{mainRequest.current?.abort();secRequest.current?.abort();};
  },[]);
  const run=async(e)=>{
    e.preventDefault();const symbols=parseSymbols(draft);
    if(!symbols||symbols.length<2){setNotice('Enter 2–'+MAX_COMPARE_SYMBOLS+' distinct valid U.S. ticker symbols, separated by commas or spaces.');return;}
    mainRequest.current?.abort();secRequest.current?.abort();secRequest.current=null;
    const ctrl=new AbortController();mainRequest.current=ctrl;
    setLoading(true);setAnnualLoading(false);setNotice('');setResult(null);setAnnual(null);
    setProgress('Loading exact screener snapshot…');
    const selectedRange=validRange(range);
    try {
      const data=await loadComparison(symbols,selectedRange,{signal:ctrl.signal,onProgress:p=>{if(!ctrl.signal.aborted)setProgress(p);}});
      if(ctrl.signal.aborted)return;
      setResult({symbols,range:selectedRange,data});
      try {window.history.replaceState(null,'',comparisonLink(symbols,selectedRange));}catch{}
    }catch{if(!ctrl.signal.aborted)setNotice('Comparison could not be loaded. Please try again later.');}
    finally{if(!ctrl.signal.aborted){setLoading(false);setProgress('');}}
  };
  const getAnnual=async()=>{
    if(!result||annualLoading||loading)return;
    secRequest.current?.abort();const ctrl=new AbortController();secRequest.current=ctrl;
    setAnnualLoading(true);setProgress('Loading annual filings…');
    try{
      const a=await loadAnnualSnapshots(result.symbols,{signal:ctrl.signal,onProgress:p=>{if(!ctrl.signal.aborted)setProgress(p);}});
      if(!ctrl.signal.aborted)setAnnual(a);
    }catch{if(!ctrl.signal.aborted)setNotice('Financial statements could not be loaded.');}
    finally{if(!ctrl.signal.aborted){setAnnualLoading(false);setProgress('');}}
  };
  const aligned=useMemo(()=>result?alignComparison(result.data.histories):null,[result]);
  return <div style={{fontFamily:"'DM Sans',sans-serif",background:C.bg,color:C.ink,minHeight:'100vh'}}>
    <BrandStyles/><TopNav active="Compare"/>
    <main className="cp-compare-main">
      <header className="cp-compare-heading"><div><h1>Stock comparison</h1>
        <p>Compare valuation, financial health, historical price performance and relationships across up to {MAX_COMPARE_SYMBOLS} stocks. Groups above six use archived daily history without refreshing the data provider; annual statements are limited to the first six.</p></div>
        <a href="/screener" style={{...button,textDecoration:'none'}}>Find stocks</a>
      </header>
      <form onSubmit={run} style={card} className="cp-compare-form">
        <label className="cp-compare-input-label">Ticker symbols
          <input aria-label="Ticker symbols to compare" value={draft} maxLength={400} onChange={e=>setDraft(e.target.value)} placeholder="AAPL, MSFT, NVDA" />
        </label>
        <label>Price history
          <select aria-label="Comparison price history" value={range} onChange={e=>setRange(e.target.value)}>{COMPARISON_RANGES.map(r=><option key={r}>{r}</option>)}</select>
        </label>
        <button type="submit" style={primary} disabled={loading||annualLoading}>{loading?'Comparing…':'Compare stocks'}</button>
      </form>
      {notice&&<p role="alert" style={{color:C.red,fontSize:13}}>{notice}</p>}
      {progress&&<p role="status" className="cp-compare-note">{progress}</p>}
      {result&&<>
        <div className="cp-compare-heading">
          <h2 style={{overflowWrap:'anywhere'}}>{result.symbols.join(' · ')} <small style={{color:C.muted}}> / {result.range}</small></h2>
          <a href={workspaceLink(result.symbols.slice(0,12))} style={{...button,textDecoration:'none'}}>Open first {Math.min(12,result.symbols.length)} in charts</a>
        </div>
        <section style={card} {...NO_ADS}>
          <h2>Aligned price performance</h2>
          <p className="cp-compare-note">Split-adjusted closing price changes only, excluding dividends. All displayed lines start at 0% on the same first common session and end on the same last common session. Missing sessions are not imputed.</p>
          {aligned.reason?<p role="status">{aligned.reason}</p>:<>
            <p className="cp-compare-note"><b>{aligned.from} → {aligned.to}</b> · {aligned.dates.length} common sessions · {aligned.included.length} stocks</p>
            <PerformancePlot series={aligned.series}/>
          </>}
          {aligned.excluded.map(h=><p key={h.symbol} className="cp-compare-note">{h.symbol}: {h.reason}</p>)}
          {!result.data.histories.length&&<p className="cp-compare-note">Price history was not requested after the request limit.</p>}
        </section>
        <Matrix aligned={aligned}/>
        <Metrics symbols={result.symbols} data={result.data}/>
        <AnnualStatements symbols={result.symbols} annual={annual} loading={annualLoading} onLoad={getAnnual}/>
      </>}
      <p className="cp-compare-note">Source policy: SEC filings and licensed Tiingo completed-session data. No analyst forecasts, synthesized short-interest data or invented missing values.</p>
    </main>
    <Footer/>
    <style>{`
      .cp-compare-main{max-width:1460px;margin:auto;padding:22px;display:grid;gap:14px;min-width:0}
      .cp-compare-main>*{min-width:0}
      .cp-compare-heading{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
      .cp-compare-heading h1{font:600 clamp(28px,4vw,44px)/1.15 'Cormorant Garamond',serif;margin:0 0 4px}
      .cp-compare-heading p{font-size:14px;color:${C.muted};line-height:1.5;margin:0}
      .cp-compare-main h2{font-size:17px;margin:0 0 7px;color:${C.ink}}
      .cp-compare-main h2 small{font-size:12px}
      .cp-compare-note{font-size:12px;color:${C.muted};line-height:1.5;margin:6px 0 12px}
      .cp-compare-form{display:flex;gap:10px;align-items:flex-end;flex-wrap:wrap}
      .cp-compare-form label{font-size:12px;font-weight:700;color:${C.muted};display:flex;flex-direction:column;gap:4px;min-width:0}
      .cp-compare-input-label{flex:1;min-width:160px!important}
      .cp-compare-form input,.cp-compare-form select{font:inherit;font-size:16px;min-height:42px;padding:8px 10px;color:${C.ink};background:${C.white};border:1px solid ${C.border};border-radius:6px;max-width:100%;min-width:0}
      .cp-compare-main button:disabled{opacity:.5;cursor:not-allowed}
      .cp-compare-legend{display:flex;flex-wrap:wrap;gap:12px;font-size:13px;margin:14px 0}
      .cp-compare-legend>div{display:flex;gap:5px;align-items:center}
      .cp-compare-swatch{width:10px;height:10px;display:inline-block;border-radius:3px}
      .cp-compare-table{overflow:auto;max-width:100%;border:1px solid ${C.border};border-radius:7px}
      .cp-compare-table table{width:100%;border-collapse:separate;border-spacing:0;font-size:13px;font-variant-numeric:tabular-nums}
      .cp-compare-table th,.cp-compare-table td{padding:10px;vertical-align:top;border-bottom:1px solid ${C.border}}
      .cp-compare-table th:first-child:not(.cp-compare-group){min-width:135px;max-width:210px;position:sticky;left:0;z-index:1;background:${C.surface};text-align:left;white-space:normal}
      .cp-compare-table td,.cp-compare-table th:not(:first-child){min-width:125px;max-width:240px;text-align:right;overflow-wrap:anywhere}
      .cp-compare-table thead th{background:${C.surface};text-align:left}
      .cp-compare-table th small{display:inline-block;max-width:155px;font-size:10px;color:${C.muted};font-weight:400;line-height:1.4}
      .cp-compare-table a{color:${C.green};font-weight:600}
      .cp-compare-group{background:${C.greenLight};text-align:left;color:${C.ink}}
      @media(max-width:600px){.cp-compare-main{padding:12px}.cp-compare-table th,.cp-compare-table td{padding:8px}.cp-compare-table th:first-child:not(.cp-compare-group){min-width:112px;max-width:130px}.cp-compare-table td,.cp-compare-table th:not(:first-child){min-width:112px}.cp-compare-input-label{flex-basis:100%}.cp-compare-form button{flex:1}}
    `}</style>
  </div>;
}

