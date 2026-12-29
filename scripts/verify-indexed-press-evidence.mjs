import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Keep the fallback query aligned with the batched evidence path; the only permitted change is
// the indexed ticker-membership predicate. Production parity was checked with read-only SQL.
const source = readFileSync(new URL('../src/lib/evidence/resolve.js', import.meta.url), 'utf8');
const resolver = source.slice(source.indexOf('export async function pressReleaseEvidence('));
const query = resolver.match(/const res = pre \?\? await db\.execute\(sql`([\s\S]*?)`\);/);
assert.ok(query, 'existing preloaded context or SQL fallback');
const sql = query[1].replace(/--[^\n]*/g, '').replace(/\s+/g, ' ').trim();
assert.equal(sql, 'select seq, source, coalesce(source_headline, headline) as headline, summary, published_at, canonical_url, original_url, content_hash from primary_events where tickers && ARRAY[${ticker}]::text[] and published_at >= (now() - make_interval(days => ${maxDays})) order by published_at desc, seq desc limit 60');
assert.match(resolver, /const maxDays = MAX_RELEVANCE_DAYS/);
assert.match(resolver, /ctx\?\.rows\('resolve\.press', ticker\)/);
assert.match(resolver, /sourceQuality\(e\.source\)/);
assert.match(resolver, /classifyCompanyEvent\(e\.headline, e\.summary\)/);
console.log('Indexed press fallback: same fields, membership, cutoff, order, cap and downstream classification.');
