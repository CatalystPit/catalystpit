import 'server-only';
import { unstable_cache } from 'next/cache';
import { sql } from 'drizzle-orm';
import { aliasGroup } from '../ticker-alias.mjs';
import { buildDossier, collectEventDossiers, verifiedFiling, eventPath, EVENT_DAYS, CONTEXT_DAYS } from './catalyst-evidence.mjs';

const fields = sql.raw('accession,ticker,company,cik,items,material,primary_doc_url,filing_url,report_date::text as report_date,filed_at');
const loadRecent = unstable_cache(async () => {
  const { db } = await import('../db.js');
  const now = Date.now(), after = new Date(now-(EVENT_DAYS+CONTEXT_DAYS)*86400000).toISOString();
  const result = await db.execute(sql` select ${fields} from eightk_filings where material = true and filed_at >= ${after}::timestamptz and filed_at <= ${new Date(now).toISOString()}::timestamptz `);
  return collectEventDossiers(result.rows??[],now).map(({related,cik,codes,...entry})=>entry);
}, ['catalyst-event-catalog-v1'], { revalidate:900, tags:['catalyst-events'] });

export async function recentEventDossiers() {
  if (!process.env.DATABASE_URL) return [];
  return loadRecent();
}
export async function readEventDossier(accession) {
  if (!eventPath(accession) || !process.env.DATABASE_URL) return null;
  const { db } = await import('../db.js');
  const result = await db.execute(sql` select ${fields} from eightk_filings where accession = ${accession} limit 1 `);
  const row = result.rows?.[0];
  if (!verifiedFiling(row)) return null;
  const before = new Date(row.filed_at).toISOString();
  const after = new Date(Date.parse(before)-CONTEXT_DAYS*86400000).toISOString();
  const symbols = aliasGroup(row.ticker);
  const previous = await db.execute(sql` select ${fields} from eightk_filings where ticker in (${sql.join(symbols.map(s=>sql`${s}`),sql.raw(','))}) and cik = ${row.cik} and material = true and filed_at >= ${after}::timestamptz and filed_at < ${before}::timestamptz `);
  return buildDossier(row,previous.rows??[]);
}
