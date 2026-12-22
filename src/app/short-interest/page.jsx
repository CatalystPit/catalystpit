import { pageMeta } from '../../lib/seo';
import RoomChrome from '../../components/RoomChrome';
import { marketShortInterest } from '../../lib/research/universe-store';
import ShortInterestResearch from './ShortInterestResearch';
export const metadata=pageMeta({title:'Short Interest Rankings & Days to Cover',description:'Research the latest FINRA consolidated short-interest settlement, ranked short positions and days to cover.',path:'/short-interest'});
export const revalidate=1800;
export default async function Page(){
  const initial=await marketShortInterest().catch(()=>null);
  return <RoomChrome active="Short Interest"><ShortInterestResearch initial={initial}/></RoomChrome>;
}
