import { pageMeta } from '../../lib/seo';
import RoomChrome from '../../components/RoomChrome';
import { researchUniverse } from '../../lib/research/universe-store';
import ETFResearch from './ETFResearch';
export const metadata=pageMeta({title:'ETF Research & Fund Holdings',description:'Compare classified exchange-traded funds, price performance and verified public SEC N-PORT fund holdings when available.',path:'/etfs'});
export const revalidate=900;
export default async function Page(){
  const rows=await researchUniverse('etf').catch(()=>null);
  return <RoomChrome active="ETFs"><ETFResearch rows={rows}/></RoomChrome>;
}
