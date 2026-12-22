import {pageMeta} from '../../../lib/seo';
import {researchUniverse} from '../../../lib/research/universe-store';
import RoomChrome from '../../../components/RoomChrome';
import ResearchMaps from './ResearchMaps';
export const metadata=pageMeta({title:'ETF & Factor Heatmaps',description:'Explore ETF price returns and equity factor cohorts using completed-session market snapshots.',path:'/heatmap/research'});
export const revalidate=900;
export default async function Page(){const initial=await researchUniverse('etf').catch(()=>null);return <RoomChrome active="Heatmap"><ResearchMaps initial={initial}/></RoomChrome>;}
