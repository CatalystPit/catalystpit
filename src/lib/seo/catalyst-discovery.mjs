import { canonicalSymbol, isAliasSymbol } from '../ticker-alias.mjs';
import { isValidSymbol, isIngestableSymbol, tickerPath } from '../ticker-symbol.mjs';

// Select all eligible pages with genuine recent event dates, never a hand-picked ticker list.
// Matching the canonical full-sitemap set avoids advertising aliases, unverified symbols or noindex
// pages. The same selector supplies both the fresh sitemap and the existing IndexNow job.
export function recentCatalystRows(lastModified, { eligibleSymbols, days = 7, now = Date.now() } = {}) {
  const today = new Date(now).toISOString().slice(0, 10);
  const cutoff = new Date(now - days * 86_400_000).toISOString().slice(0, 10);
  const eligible = eligibleSymbols == null ? null : new Set(
    Array.from(eligibleSymbols).filter(s => isValidSymbol(s) && isIngestableSymbol(s) && !isAliasSymbol(s)),
  );
  const dates = new Map();
  for (const [raw, date] of (lastModified instanceof Map ? lastModified : new Map())) {
    if (!isValidSymbol(raw) || !isIngestableSymbol(raw)) continue;
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date < cutoff || date > today) continue;
    const parsed = new Date(date + 'T00:00:00Z');
    if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) continue;
    const symbol = canonicalSymbol(raw);
    if (eligible && !eligible.has(symbol)) continue;
    if (!dates.has(symbol) || dates.get(symbol) < date) dates.set(symbol, date);
  }
  return [...dates].map(([symbol, date]) => ({ symbol, date, path: tickerPath(symbol) }))
    .sort((a, b) => b.date.localeCompare(a.date) || a.symbol.localeCompare(b.symbol));
}

// Pure renderer, directly exercised by the release fixture. No fake lastmod on build.
export function catalystSitemapXml(rows, canonical) {
  const escape = s => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const entries = rows.map(({ path, date }) =>
    '<url><loc>' + escape(canonical(path)) + '</loc><lastmod>' + date + '</lastmod></url>');
  return '<?xml version="1.0" encoding="UTF-8"?>\n'
    + '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + entries.join('\n') + '</urlset>';
}
