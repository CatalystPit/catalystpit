import { pageMeta } from '../../../lib/seo';
import RoomChrome from '../../../components/RoomChrome';
import { etfProfile } from '../../../lib/research/universe-store';
import { tickerInput } from '../../../lib/research/nport.mjs';
import ETFResearch from '../ETFResearch';
import { notFound } from 'next/navigation';
export const revalidate=900;
export async function generateMetadata({params}){
  const {symbol}=await params,ticker=tickerInput(symbol);
  const row=ticker?await etfProfile(ticker).catch(()=>null):null;
  return pageMeta({title:(row?.company||ticker||'Fund')+' ETF Research',description:'Completed-session price returns and publicly available SEC fund disclosures.',path:'/etfs/'+encodeURIComponent(ticker||''),robots:row?undefined:{index:false,follow:true}});
}
export default async function Page({params}){
  const {symbol}=await params,ticker=tickerInput(symbol);
  if(!ticker)notFound();
  const row=await etfProfile(ticker);
  if(!row)notFound();
  return <RoomChrome active="ETFs"><ETFResearch rows={[row]} initialTicker={ticker} profile={row}/></RoomChrome>;
}
