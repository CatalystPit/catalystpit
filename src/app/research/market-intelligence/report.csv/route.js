import { readMarketIntelligence } from '../../../../lib/seo/market-intelligence.server.mjs';
import { marketReportCsv } from '../../../../lib/seo/market-intelligence.mjs';
export const revalidate=900;
export async function GET(){
  const report=await readMarketIntelligence(), body=marketReportCsv(report);
  if(!body)return new Response('Report unavailable',{status:503,headers:{'Cache-Control':'no-store','X-Robots-Tag':'noindex'}});
  return new Response(body,{headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="catalyst-pit-sec-disclosures.csv"','Cache-Control':'public, s-maxage=900, max-age=300','X-Robots-Tag':'noindex'}});
}
