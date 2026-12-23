import { readFilingDataset } from '../../../../lib/seo/growth-assets.server.mjs';
import { filingPatterns,itemPairsCsv } from '../../../../lib/seo/filing-patterns.mjs';
export const revalidate=900;
export async function GET(){
  const study=filingPatterns(await readFilingDataset());
  if(!study)return new Response('Filing pattern study temporarily unavailable',{status:503,headers:{'Cache-Control':'no-store','X-Robots-Tag':'noindex'}});
  return new Response(itemPairsCsv(study),{headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="catalyst-pit-8k-item-pairs.csv"','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex','Cache-Control':'public, s-maxage=900'}});
}
