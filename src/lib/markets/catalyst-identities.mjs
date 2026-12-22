import { cleanIdentityName, pickIdentity, isRenderableTicker } from '../security-identity.mjs';
import { isCanonicalSector, sicToMarketSector } from '../market-taxonomy.mjs';
import { servableMetaSource } from '../licensing/providers.mjs';

/** Exact security-symbol identity, independent of price/universe membership. */
export function catalystIdentitySymbols(rows) {
  return [...new Set((rows || []).filter(r => !r.company || !r.sector)
    .map(r => r.ticker).filter(isRenderableTicker))].sort().slice(0, 14);
}

export function resolveCatalystIdentity(row) {
  if (!isRenderableTicker(row.ticker)) return null;
  const licensed = servableMetaSource(row.meta_source);
  const master = pickIdentity([{name: row.master_name, source: row.master_source}]);
  // The materialized screener is our published, reconciled sector/identity authority.
  const company = master?.name || cleanIdentityName(row.stock_company)
    || (licensed ? cleanIdentityName(row.meta_name) : null);
  const canonical = s => isCanonicalSector(s) ? s : null;
  const sector = canonical(row.stock_sector) || sicToMarketSector(row.stock_sic)
    || (licensed ? canonical(row.meta_sector) || sicToMarketSector(row.meta_sic) : null);
  return { ticker: row.ticker, company, sector };
}

export function enrichCatalystIdentities(join, refs) {
  const byTicker = new Map((refs || []).map(r => [r.ticker, r]));
  return {...join, rows: join.rows.map(row => {
    const ref = byTicker.get(row.ticker);
    return ref ? {...row, company: row.company || ref.company || null,
      sector: row.sector || ref.sector || null} : row;
  })};
}
