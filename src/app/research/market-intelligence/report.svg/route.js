import {canonical} from '../../../../lib/seo';
import {readMarketIntelligence} from '../../../../lib/seo/market-intelligence.server.mjs';
import {weeklyReportSvg} from '../../../../lib/seo/acquisition-nine.mjs';
export const revalidate=900;
export async function GET(){
  const svg=weeklyReportSvg(await readMarketIntelligence(),canonical);
  if(!svg)return new Response('Weekly report temporarily unavailable',{status:503,headers:{'Cache-Control':'no-store','X-Robots-Tag':'noindex'}});
  return new Response(svg,{headers:{'Content-Type':'image/svg+xml; charset=utf-8','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox",'Cache-Control':'public, max-age=300, s-maxage=900'}});
}
