import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { TRUSTED_MIN_IMPORTANCE, TRUSTED_SOURCES } from '../src/lib/trusted-sources.mjs';

// Execute the actual application UPDATE, translated only from Drizzle bind placeholders to SQL parameters.
const src = readFileSync(new URL('../src/lib/primary-events.js', import.meta.url), 'utf8');
const body = src.split('export async function applyTrustedFloor()')[1].split('return (res.rows')[0];
const candidate = body.match(/sql`([\s\S]+?)`/)[1]
  .replaceAll('${TRUSTED_MIN_IMPORTANCE}', '$1').replaceAll('${TRUSTED}', '$2');
const baseline = `update primary_events c set importance = greatest(c.importance,$1::smallint)
  where c.cluster_id is null and c.importance < $1 and exists
  (select 1 from primary_events m where (m.seq=c.seq or m.cluster_id=c.seq) and m.source=any($2::text[]))
  returning c.seq`;
const db = new PGlite();
let checks = 0;
const eq = (a,b) => { assert.deepEqual(a,b); checks++; };
try {
  await db.exec('create table primary_events(seq bigint primary key, cluster_id bigint, source text, importance smallint)');
  const rows = [
    [1,null,'WALTERBLOOMBERG',0], [2,null,'WIRE',1], [3,2,'WALTERBLOOMBERG',0],
    [4,2,'WALTERBLOOMBERG',1], [5,null,'WIRE',1], [6,5,'WIRE',0],
    [7,null,'WALTERBLOOMBERG',3], [8,null,'WIRE',2], [9,8,'WALTERBLOOMBERG',0],
    [10,null,null,0], [11,10,'WALTERBLOOMBERG',0], [12,999,'WALTERBLOOMBERG',0],
    [13,null,'WALTERBLOOMBERG',null], [14,14,'WALTERBLOOMBERG',1], [15,null,'WIRE',0],
    [16,3,'WALTERBLOOMBERG',1], [17,null,'WALTERBLOOMBERG',1],
  ];
  for (const r of rows) await db.query('insert into primary_events values ($1,$2,$3,$4)',r);
  const parameters = [TRUSTED_MIN_IMPORTANCE,[...TRUSTED_SOURCES]];
  async function run(sql, params) {
    await db.exec('begin');
    const ids = (await db.query(sql,params)).rows.map(r=>Number(r.seq)).sort((a,b)=>a-b);
    const state = (await db.query('select * from primary_events order by seq')).rows;
    const again = (await db.query(sql,params)).rows;
    await db.exec('rollback');
    return {ids,state,again};
  }
  const before = await run(baseline,parameters);
  const after = await run(candidate,parameters);
  eq(after,before);
  eq(after.ids,[1,2,10,17]);
  eq(after.again,[]);
  for (const source of [[], ['WIRE'], ['WIRE','WALTERBLOOMBERG'], ['missing'], [null]]) {
    eq(await run(candidate,[2,source]),await run(baseline,[2,source]));
  }
  for (const floor of [0,1,2,3]) eq(await run(candidate,[floor,parameters[1]]),await run(baseline,[floor,parameters[1]]));
} finally { await db.close(); }
console.log(`Trusted-floor SQL parity: ${checks} checks passed.`);
