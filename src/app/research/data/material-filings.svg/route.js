import { canonical } from '../../../../lib/seo';
import { readFilingDataset } from '../../../../lib/seo/growth-assets.server.mjs';
import { filingChart } from '../../../../lib/seo/growth-assets.mjs';
export const revalidate=900;
export async function GET(){
  const d=await readFilingDataset();
  if(!d)return new Response('Filing chart temporarily unavailable',{status:503,headers:{'Cache-Control':'no-store'}});
  return new Response(filingChart(d,canonical),{headers:{'Content-Type':'image/svg+xml; charset=utf-8','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox",'Cache-Control':'public, s-maxage=900'}});
}
