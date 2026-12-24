import { canonical } from '../../../../lib/seo';
import { readFilingDataset } from '../../../../lib/seo/growth-assets.server.mjs';
import { issuerActivity,issuerActivityWidget } from '../../../../lib/seo/distribution-assets.mjs';
export const revalidate=900;
export async function GET(){
  const svg=issuerActivityWidget(issuerActivity(await readFilingDataset()),canonical);
  if(!svg)return new Response('Issuer activity temporarily unavailable',{status:503,headers:{'Cache-Control':'no-store'}});
  return new Response(svg,{headers:{'Content-Type':'image/svg+xml; charset=utf-8','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox",'Cache-Control':'public, s-maxage=900'}});
}
