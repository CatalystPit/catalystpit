import { db } from '../../../../lib/db';
import { securityFundamentalSnapshot as s } from '../../../../lib/schema';
import { and, eq, gte, desc } from 'drizzle-orm';
import { apiRateLimit } from '../../../../lib/api-guard.mjs';
import { isIngestableSymbol } from '../../../../lib/ticker-symbol.mjs';
import { VALUATION_ARCHIVE_START, verifiedValuationObservations } from '../../../../lib/research/research-workspace.mjs';

export const runtime='nodejs';
// Public research is completed-session archived data only, bounded by ticker/date.
// Never request SEC or Tiingo here and never mutate the archive.
export async function GET(request) {
  const limited=await apiRateLimit(request,'chart','provider');
  if(limited)return limited;
  const ticker=(new URL(request.url).searchParams.get('ticker')||'').trim().toUpperCase();
  if(!isIngestableSymbol(ticker))return Response.json({error:'invalid ticker'},{status:400});
  try {
    const rows=await db.select({ticker:s.ticker,asOf:s.asOf,capturedAt:s.capturedAt,source:s.source,assetType:s.assetType,
      marketCap:s.marketCap,revenueTtm:s.revenueTtm,equity:s.equity,ps:s.ps,pb:s.pb})
      .from(s).where(and(eq(s.ticker,ticker),gte(s.asOf,VALUATION_ARCHIVE_START),eq(s.source,'screener_rebuild')))
      .orderBy(desc(s.asOf)).limit(366);
    return Response.json({ticker,observations:verifiedValuationObservations(rows,ticker),archiveStart:VALUATION_ARCHIVE_START},
      {headers:{'Cache-Control':'public, s-maxage=3600, stale-while-revalidate=300'}});
  } catch {
    return Response.json({error:'archive unavailable'},{status:503,headers:{'Cache-Control':'no-store'}});
  }
}
