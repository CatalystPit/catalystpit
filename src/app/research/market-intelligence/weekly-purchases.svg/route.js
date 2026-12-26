import {canonical} from '../../../../lib/seo';
import {readPublicInsiderActivity} from '../../../../lib/seo/market-intelligence.server.mjs';
import {weeklyPurchaseWidget} from '../../../../lib/seo/weekly-purchase-widget.mjs';
export const revalidate=3600;
export async function GET(){
 const svg=weeklyPurchaseWidget((await readPublicInsiderActivity())?.weekly,canonical);
 if(!svg)return new Response('Weekly purchase ranking temporarily unavailable',{status:503,headers:{'Cache-Control':'no-store','X-Robots-Tag':'noindex'}});
 return new Response(svg,{headers:{'Content-Type':'image/svg+xml; charset=utf-8','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox",'Cache-Control':'public, max-age=300, s-maxage=3600'}});
}
