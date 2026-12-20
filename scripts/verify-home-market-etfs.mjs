// The homepage market tiles are ETF quotes and bars, not index or futures values.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const source=readFileSync(new URL('../src/components/CatalystPit.jsx', import.meta.url),'utf8');
const declaration=source.match(/const IDX_SYMS = (\[[^\n]+\]);/);
assert.ok(declaration,'explicit market ETF allowlist');
assert.deepEqual(JSON.parse(declaration[1].replaceAll("'",'"')),['SPY','QQQ','DIA','UVXY']);
const tile=source.match(/\{IDX_SYMS\.map\(\(sym\) => \{ const q = idxQ\(sym\); return \(([\s\S]*?)\); \}\)\}/)?.[1];
assert.ok(tile,'tiles must iterate the same symbols requested from quotes');
assert.ok(/data-market-etf=\{sym\}/.test(tile),'identify exact listed instrument');
assert.ok(/<span[^\n]+>\{sym\}<\/span>/.test(tile),'display the actual symbol, never an index alias');
assert.ok(/<CompactChart symbol=\{sym\}/.test(tile),'chart uses same listed symbol');
assert.ok(source.includes('>MARKET ETFs</span>'),'section identifies the instrument type');
assert.ok(!/S&P 500|Nasdaq|Dow|\bES=F\b|\bNQ=F\b|\bYM=F\b/.test(tile),'no substitute index/futures labels');
console.log('8 home market ETF assertions passed');
