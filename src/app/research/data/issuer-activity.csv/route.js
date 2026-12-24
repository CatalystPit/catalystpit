import { readFilingDataset } from '../../../../lib/seo/growth-assets.server.mjs';
import { issuerActivity,issuerActivityCsv } from '../../../../lib/seo/distribution-assets.mjs';
export const revalidate=900;
export async function GET(){
  const csv=issuerActivityCsv(issuerActivity(await readFilingDataset()));
  if(!csv)return new Response('Issuer activity temporarily unavailable',{status:503,headers:{'Cache-Control':'no-store'}});
  return new Response(csv,{headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="catalyst-pit-issuer-activity.csv"','X-Content-Type-Options':'nosniff','Cache-Control':'public, s-maxage=900'}});
}
