import { marketShortInterest, SHORT_SORTS } from '../../../../lib/research/universe-store';
import { apiRateLimit } from '../../../../lib/api-guard.mjs';
export const runtime='nodejs';
export async function GET(request){
  const limited=await apiRateLimit(request,'short-interest-market','heavy');if(limited)return limited;
  const p=new URL(request.url).searchParams,sort=p.get('sort')||'shortShares',dir=p.get('dir')||'desc',kind=p.get('kind')||'all',query=p.get('q')||'',page=Number(p.get('page')||0);
  if(!Object.hasOwn(SHORT_SORTS,sort)||!['asc','desc'].includes(dir)||!['all','stock','etf','unknown'].includes(kind)||query.length>80||!Number.isInteger(page)||page<0||page>1000)return Response.json({error:'Invalid ranking filters'},{status:400});
  try{return Response.json(await marketShortInterest({sort,dir,kind,query,page}),{headers:{'Cache-Control':'public, s-maxage=1800, stale-while-revalidate=3600'}});}
  catch{return Response.json({error:'FINRA report unavailable'},{status:503,headers:{'Cache-Control':'no-store'}});}
}
