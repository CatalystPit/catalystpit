import {canonical} from '../../../../lib/seo';
import {normalizeSymbol} from '../../../../lib/ticker-symbol.mjs';
import {canonicalSymbol} from '../../../../lib/ticker-alias.mjs';
import {symbolExistence,SYMBOL_KNOWN,SYMBOL_ABSENT} from '../../../../lib/ticker-resolve.server.mjs';
import {getTickerSeoBundle} from '../../../../lib/ticker-seo.server.mjs';
import {stockFeed,stockFeedPath} from '../../../../lib/seo/acquisition-nine.mjs';
export const revalidate=21600;
export async function generateStaticParams(){return [];}
const fail=(status,message)=>new Response(message,{status,headers:{'Cache-Control':'no-store','X-Robots-Tag':'noindex'}});
export async function GET(request,{params}){
  const raw=String((await params).symbol??''),sym=normalizeSymbol(raw),path=stockFeedPath(sym);
  if(!sym||!path)return fail(404,'Symbol not found');
  const resolved=canonicalSymbol(sym);
  if(raw!==resolved)return Response.redirect(canonical(path),308);
  try{
    const exists=await symbolExistence(resolved);
    if(exists===SYMBOL_ABSENT)return fail(404,'Symbol not found');
    if(exists!==SYMBOL_KNOWN)return fail(503,'Disclosure feed temporarily unavailable');
    const view=(await getTickerSeoBundle(resolved))?.public;
    const body=view?.symbol===resolved?stockFeed(view,canonical):null;
    if(!body)return fail(503,'Disclosure feed temporarily unavailable');
    return new Response(body,{headers:{'Content-Type':'application/rss+xml; charset=utf-8','Cache-Control':'public, max-age=300, s-maxage=21600','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex'}});
  }catch{return fail(503,'Disclosure feed temporarily unavailable');}
}
