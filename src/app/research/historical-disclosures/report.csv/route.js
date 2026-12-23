import { readHistoricalStudy } from '../../../../lib/seo/universe-research.server.mjs';
import { studyCsv } from '../../../../lib/seo/universe-research.mjs';
export const revalidate=86400;
export async function GET(){
  const csv=studyCsv(await readHistoricalStudy());
  if(!csv)return new Response('Historical study unavailable',{status:503,headers:{'Cache-Control':'no-store'}});
  return new Response(csv,{headers:{'Content-Type':'text/csv; charset=utf-8','X-Robots-Tag':'noindex','Cache-Control':'public, max-age=3600, s-maxage=3600'}});
}
