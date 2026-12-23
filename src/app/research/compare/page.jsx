import { redirect } from 'next/navigation';
import { pageMeta } from '../../../lib/seo';
import { stockPair } from '../../../lib/seo/universe-research.mjs';
import CatalystLayout,{link,panel} from '../../catalysts/CatalystLayout';
export const metadata=pageMeta({path:'/research/compare',title:'Compare stocks: financials, prices and filings',description:'Compare any two covered stock symbols using dated public financial statements, completed-session closes, ownership and source filings.'});
export default async function Compare({searchParams}){
  const p=await searchParams, entered=typeof p?.left==='string'||typeof p?.right==='string';
  const pair=stockPair(p?.left,p?.right);
  if(pair)redirect(pair.path);
  return <CatalystLayout><h1>Compare stocks</h1><p>Compare two covered securities side by side. Use any ticker, including smaller companies; available financial facts and dated evidence are displayed without guessing missing values.</p>
    <section style={panel}><form action="/research/compare" method="get" style={{display:'flex',flexWrap:'wrap',gap:12,alignItems:'end'}}>
      {['left','right'].map((name,i)=><label key={name} style={{flex:'1 1 180px'}}>Stock {i+1} symbol<input name={name} required maxLength={10} autoCapitalize="characters" spellCheck={false} style={{display:'block',background:'var(--cp-bg)',color:'var(--cp-text)',padding:10,border:'1px solid var(--cp-border)',borderRadius:4,width:'100%',boxSizing:'border-box'}}/></label>)}
      <button type="submit" style={{background:'var(--cp-green)',color:'white',border:0,padding:'11px 20px',borderRadius:4,cursor:'pointer'}}>Compare</button>
    </form>{entered&&<p role="alert">Enter two different valid ticker symbols.</p>}</section>
    <p><a style={link} href="/compare">Advanced multi-stock comparison workspace</a> · <a style={link} href="/research/industries">Find stocks by sector and industry</a> · <a style={link} href="/screener">Find a stock in the screener</a></p>
    <p>Financial metrics depend on available filed periods, and the periods can differ. Prices are dated completed-session closes. No investment ranking is implied.</p>
  </CatalystLayout>;
}
