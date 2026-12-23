import { pageMeta } from '../../../lib/seo';
import { readAlphabeticalDirectory } from '../../../lib/seo/universe-research.server.mjs';
import CatalystLayout,{link,panel} from '../../catalysts/CatalystLayout';
export const revalidate=21600;
const path='/research/stocks',title='Stock and security research directory A–Z';
export async function generateMetadata(){
  const d=await readAlphabeticalDirectory();
  return pageMeta({path,title,description:'Browse the full covered security directory by ticker symbol, including named stocks and ADRs.',robots:{index:!!d?.total,follow:true}});
}
export default async function Stocks(){
  const d=await readAlphabeticalDirectory();
  return <CatalystLayout><h1>{title}</h1><p>Find a covered company or security by ticker symbol. This directory includes every canonical ticker eligible for the stock sitemap and named screener equities, not just large-cap or popular stocks.</p>
    {d?<section style={panel}><h2>{d.total.toLocaleString('en-US')} covered securities</h2><p>{d.indexable.toLocaleString('en-US')} are eligible for the ticker sitemap; eligibility does not mean a search engine has indexed the page.</p>
    <ul style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(155px,1fr))',gap:12,paddingLeft:24}}>{d.groups.map(g=><li key={g.letter}><a style={link} href={path+'/'+g.letter}>{g.letter.toUpperCase()} — {g.stocks.length.toLocaleString('en-US')}</a></li>)}</ul></section>:<p>The directory is temporarily unavailable.</p>}
    <p><a style={link} href="/research/industries">Research by sector and industry</a> · <a style={link} href="/screener">Stock screener</a> · <a style={link} href="/research">Research home</a></p>
  </CatalystLayout>;
}
