import { canonical } from '../../lib/seo.js';
import { readResearchDirectory } from '../../lib/seo/universe-research.server.mjs';
import { directoryPaths } from '../../lib/seo/universe-research.mjs';
import { xmlEscape } from '../../lib/seo/catalyst-evidence.mjs';
export const revalidate=21600;
export async function GET(){
  const d=await readResearchDirectory();
  if(!d)return new Response('Industry classifications unavailable',{status:503,headers:{'Cache-Control':'no-store'}});
  const urls=directoryPaths(d).map(p=>'<url><loc>'+xmlEscape(canonical(p))+'</loc></url>');
  return new Response('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+urls.join('\n')+'</urlset>',{headers:{'Content-Type':'application/xml; charset=utf-8','Cache-Control':'public, max-age=3600, s-maxage=21600'}});
}
