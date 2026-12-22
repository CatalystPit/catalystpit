// Bounded device-local workspaces. No account, quote, filing or drawing data is stored here.
import { isValidSymbol, isServable } from '../chart/chart-source.mjs';

export const MAX_PANELS = 12;
export const MAX_TEMPLATES = 8;
export const MAX_COMPARE_SYMBOLS = 25;
export const WORKSPACE_LAYOUTS = [1, 2, 4, 6, 8, 12];
export const DEFAULT_SYMBOLS = ['SPY', 'AAPL', 'MSFT', 'NVDA', 'QQQ', 'AMZN', 'GOOGL', 'META', 'TSLA', 'IWM', 'DIA', 'VTI'];
export const COMPARISON_RANGES = ['1M', '3M', '6M', 'YTD', '1Y', '5Y'];
export const validRange = value => COMPARISON_RANGES.includes(value) ? value : '1Y';
export function parseSymbols(raw, max = MAX_COMPARE_SYMBOLS) {
  const parts = (Array.isArray(raw) ? raw : String(raw ?? '').split(/[\s,]+/))
    .map(s => String(s).trim().toUpperCase()).filter(Boolean);
  if (!parts.length || parts.length > max || !parts.every(isValidSymbol)) return null;
  return [...new Set(parts)];
}
export function cleanWorkspace(raw = {}) {
  const layout = WORKSPACE_LAYOUTS.includes(raw?.layout) ? raw.layout : 1;
  const panels = Array.from({ length: MAX_PANELS }, (_, i) => {
    const p = raw?.panels?.[i];
    const symbol = typeof p?.symbol === 'string' && isValidSymbol(p.symbol) ? p.symbol.trim().toUpperCase() : DEFAULT_SYMBOLS[i];
    const tf = typeof p?.tf === 'string' && isServable(p.tf) ? p.tf : '1D';
    return { symbol, tf };
  });
  return { layout, panels };
}
export function cleanTemplates(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  return raw.flatMap(t => {
    const name = typeof t?.name === 'string' ? t.name.trim().slice(0, 48) : '';
    if (!name || seen.has(name.toLowerCase()) || !t.workspace) return [];
    seen.add(name.toLowerCase());
    return [{ name, workspace: cleanWorkspace(t.workspace) }];
  }).slice(0, MAX_TEMPLATES);
}
export function storeTemplate(list, name, workspace) {
  const title = String(name ?? '').trim().slice(0, 48);
  if (!title) return null;
  const old = cleanTemplates(list);
  const i = old.findIndex(t => t.name.toLowerCase() === title.toLowerCase());
  const next = { name: title, workspace: cleanWorkspace(workspace) };
  if (i >= 0) return old.map((t, j) => i === j ? next : t);
  return old.length >= MAX_TEMPLATES ? null : [...old, next];
}
// Clerk's immutable user ID, never email/display name, and no unresolved-account fallback.
export function workspaceKey(resolved, userId) {
  if (!resolved) return null;
  return 'cp_workspace_v1:' + (userId ? 'u:' + String(userId) : 'anon');
}
export function workspaceFromSearch(search) {
  const q = new URLSearchParams(search);
  if (!q.has('symbols')) return null;
  const symbols = parseSymbols(q.get('symbols'), MAX_PANELS);
  if (!symbols) return null;
  const layout = WORKSPACE_LAYOUTS.find(n=>n>=symbols.length) ?? MAX_PANELS;
  const tfs = (q.get('tf') || '').split(',');
  return cleanWorkspace({ layout, panels: symbols.map((symbol, i) => ({symbol, tf:tfs[i]})) });
}
export function workspaceLink(symbols) {
  const valid = parseSymbols(symbols, MAX_PANELS);
  return valid ? '/charts?' + new URLSearchParams({ symbols: valid.join(',') }) : '/charts';
}
export function comparisonLink(symbols, range = '1Y') {
  const valid = parseSymbols(symbols, MAX_COMPARE_SYMBOLS);
  return valid ? '/compare?' + new URLSearchParams({ symbols: valid.join(','), range: validRange(range) }) : '/compare';
}

