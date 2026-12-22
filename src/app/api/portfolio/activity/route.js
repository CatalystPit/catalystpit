import {auth} from '@clerk/nextjs/server';
import {portfolioActivity,recordPortfolioActivity} from '../../../../lib/portfolio/portfolio-activity';
export const runtime='nodejs';
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
const idOf=v=>{const id=Number(v);return Number.isSafeInteger(id)&&id>0?id:null;};
export async function GET(request){try{const {userId}=await auth();if(!userId)return reply({error:'unauthorized'},401);const id=idOf(new URL(request.url).searchParams.get('id'));if(!id)return reply({error:'Invalid portfolio'},400);const data=await portfolioActivity(userId,id);return data?reply(data):reply({error:'not_found'},404);}catch{return reply({error:'Activity unavailable'},503);}}
export async function POST(request){try{const {userId}=await auth();if(!userId)return reply({error:'unauthorized'},401);const b=await request.json().catch(()=>null);const id=idOf(b?.portfolioId);if(!id)return reply({error:'Invalid portfolio'},400);const r=await recordPortfolioActivity(userId,id,b);return r.error?reply(r,r.error==='not_found'?404:r.error==='conflict'?409:400):reply(r);}catch{return reply({error:'Activity could not be recorded. Retry the same request.'},503);}}
