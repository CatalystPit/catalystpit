import { cache } from 'react';
import { notFound } from 'next/navigation';
import { pageMeta } from '../../../../lib/seo';
import { getInsiderSubpageSymbols } from '../../../../lib/ticker-insiders.server.mjs';
import { isAliasSymbol } from '../../../../lib/ticker-alias.mjs';
import { readAlphabeticalDirectory } from '../../../../lib/seo/universe-research.server.mjs';
import CatalystLayout,{link,panel} from '../../../catalysts/CatalystLayout';
export const revalidate=21600;
const load=cache(async letter=>{
  const d=await readAlphabeticalDirectory();
  return {d,g:d?.groups.find(g=>g.letter===letter)};
});
const heading=letter=>'Stock and security tickers beginning with '+letter.toUpperCase();
export async function generateMetadata({params}){
  const {letter}=await params,{g}=await load(letter);
  return pageMeta({path:'/research/stocks/'+encodeURIComponent(letter),title:heading(letter),description:g?'Browse '+g.stocks.length+' covered ticker symbols and individual stock research pages.':'Stock directory',robots:{index:!!g?.indexable,follow:true}});
}
export default async function StockLetter({params}){
  const {letter}=await params;if(!/^[a-z]$/.test(letter))notFound();
  const [{d,g},insiderRows]=await Promise.all([load(letter),getInsiderSubpageSymbols().catch(()=>[])]);
  const insiderSymbols=new Set(insiderRows.filter(r=>r?.ticker&&!isAliasSymbol(r.ticker)).map(r=>r.ticker));
  if(d&&!g)notFound();
  return <CatalystLayout><p><a style={link} href="/research/stocks">All ticker symbols A–Z</a></p><h1>{heading(letter)}</h1>
    {g?<><p>{g.stocks.length.toLocaleString('en-US')} covered symbols. Company names are shown where supplied by the named equity directory.</p><section style={panel}><ul style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,260px),1fr))',gap:8,paddingLeft:24}}>{g.stocks.map(s=><li key={s.symbol}><a href={s.href} style={link}>{s.symbol}{s.name?' — '+s.name:''}</a>{insiderSymbols.has(s.symbol)&&<><span aria-hidden="true"> · </span><a href={s.href+'/insiders'} style={{...link,fontSize:13}} aria-label={s.symbol+' full insider history'}>Form 4 history</a></>}</li>)}</ul></section>
    <p>{d.groups.map(x=><a key={x.letter} style={{...link,display:'inline-block',padding:8}} href={'/research/stocks/'+x.letter}>{x.letter.toUpperCase()}</a>)}</p></>:<p>The directory is temporarily unavailable.</p>}
  </CatalystLayout>;
}

