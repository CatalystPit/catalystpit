import { readFilingDataset } from '../../../../lib/seo/growth-assets.server.mjs';
import { filingCsv } from '../../../../lib/seo/growth-assets.mjs';
export const revalidate=900;
export async function GET(){
  const d=await readFilingDataset();
  if(!d)return new Response('Filing dataset temporarily unavailable',{status:503,headers:{'Cache-Control':'no-store','X-Robots-Tag':'noindex'}});
  return new Response(filingCsv(d),{headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="catalyst-pit-material-filings.csv"','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex','Cache-Control':'public, s-maxage=900'}});
}
