import { researchUniverse } from '../../../lib/research/universe-store';
import { apiRateLimit } from '../../../lib/api-guard.mjs';
export const runtime='nodejs';
export async function GET(request){
  const mode=new URL(request.url).searchParams.get('mode');
  if(!['etf','factor'].includes(mode))return Response.json({error:'Invalid universe'},{status:400});
  const limited=await apiRateLimit(request,'research-universe','heavy');if(limited)return limited;
  try{return Response.json({mode,rows:await researchUniverse(mode),source:'completed-session screener snapshot'},{headers:{'Cache-Control':'public, s-maxage=900, stale-while-revalidate=1800'}});}
  catch{return Response.json({error:'Research snapshot unavailable'},{status:503,headers:{'Cache-Control':'no-store'}});}
}
