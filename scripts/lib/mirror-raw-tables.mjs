// Create, in the DISPOSABLE database, the tables that live in raw SQL rather than in schema.js.
//
// ⚠️ drizzle-kit push BUILDS ONLY WHAT schema.js DECLARES, and the rebuild also reads a handful of
// tables created by `CREATE TABLE IF NOT EXISTS` inside the modules that own them — security types,
// filer types, XBRL facts, the ticker directory. Those are invisible to the schema file, so a pushed
// test database is missing them and rebuildScreener dies on the first one it touches.
//
// Rather than hand-writing their columns and getting a type subtly wrong, this reads the column
// definitions from the real database (READ ONLY, information_schema only — no data, no rows) and
// recreates empty copies in the test database.
//
// ⚠️ IT READS PRODUCTION AND WRITES ONLY THE TEST DATABASE. The two URLs are separate parameters and
// the write side refuses anything that looks like Neon.
import { neon } from '@neondatabase/serverless';
import postgres from 'postgres';

const SOURCE = process.env.DATABASE_URL;
const TARGET = process.env.TEST_DATABASE_URL;
if (!SOURCE || !TARGET) throw new Error('mirror-raw-tables: DATABASE_URL and TEST_DATABASE_URL are both required');
if (/neon\.tech|\.neon\./i.test(TARGET)) throw new Error('mirror-raw-tables: TEST_DATABASE_URL looks like Neon — refusing to write');

const src = neon(SOURCE);
const dst = postgres(TARGET, { max: 1, onnotice: () => {} });

const have = (await dst`select table_name from information_schema.tables where table_schema = 'public'`)
  .map((r) => r.table_name);
// ⚠️ pg_catalog, NOT information_schema, AND THE DIFFERENCE IS THE WHOLE BUG.
//
// information_schema deliberately shows a role only the objects it holds a grant on. Under the
// least-privilege CI role that is 14 of 88 tables, so this mirrored 3 of 77, printed "mirrored." and
// exited 0 — and rebuildScreener then died on `relation "fund_qoq" does not exist`, three checks later
// and nowhere near the cause.
//
// pg_catalog is readable by PUBLIC and does not filter by privilege, so the structure of every table is
// visible without a single additional grant. That is strictly BETTER than widening the role: the mirror
// needs column definitions, not rows, and reading pg_catalog gives it exactly that — no SELECT on
// billing_events, conversion_events, portfolios, signup_events or anything else it has no business in.
//
// relkind 'r' is an ordinary table and 'p' a partitioned one; views, sequences and indexes are excluded.
const all = (await src.query(
  `select c.relname as table_name
     from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p')
    order by c.relname`))
  .map((r) => r.table_name);
const missing = all.filter((t) => !have.includes(t));

console.log(`  production: ${all.length} tables · test database: ${have.length} · to mirror: ${missing.length}`);

// ⚠️ information_schema SHOWS ONLY WHAT THE ROLE MAY TOUCH, AND THIS MIRRORED 3 OF 77 WITHOUT SAYING SO.
//
// Under a least-privilege CI role the source query returns the granted tables and nothing else, so
// `all` was 14 where production holds 88. The mirror reported "to mirror: 3", printed "mirrored." and
// exited 0 — then rebuildScreener died on `relation "fund_qoq" does not exist`, three checks later and
// nowhere near the cause. A tool that cannot see its input must say so, not produce a smaller answer.
//
// The floor is deliberately crude: any real production schema has far more than this, so it catches a
// privilege shortfall without encoding a table count that a migration would invalidate.
const VISIBILITY_FLOOR = 40;
if (all.length < VISIBILITY_FLOOR) {
  throw new Error(
    `mirror-raw-tables: the source connection can see only ${all.length} tables in public. That is a `
    + 'privilege shortfall, not a small schema — information_schema lists only what the role holds a '
    + 'grant on. Mirroring would silently build an incomplete test database and the failure would '
    + 'surface later as a missing relation. Grant the CI role SELECT on the tables the gate reads '
    + '(see docs/ingestion-corrections.md and the release notes) and re-run.');
}
for (const t of missing) {
  // ⚠️ format_type() GIVES THE EXACT DECLARED TYPE, which is the other reason to prefer pg_catalog:
  // information_schema reports 'character varying' / 'ARRAY' / 'USER-DEFINED' and the caller has to
  // rebuild the spelling from three more columns, getting varchar lengths, numeric precision and array
  // element types subtly wrong. format_type returns 'varchar(12)', 'numeric(20,6)', 'text[]' directly.
  const cols = await src.query(
    `select a.attname        as column_name,
            format_type(a.atttypid, a.atttypmod) as data_type,
            not a.attnotnull as nullable,
            pg_get_expr(d.adbin, d.adrelid)      as column_default
       from pg_attribute a
       join pg_class c on c.oid = a.attrelid
       join pg_namespace n on n.oid = c.relnamespace
       left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
      where n.nspname = 'public' and c.relname = $1 and a.attnum > 0 and not a.attisdropped
      order by a.attnum`, [t]);
  if (!cols.length) continue;
  const defs = cols.map((c) => {
    let type = c.data_type;
    // A user-defined enum has no definition here; text accepts every value it held.
    if (/^"?public"?\./.test(type)) type = 'text';
    // ⚠️ DEFAULTS ARE KEPT, SEQUENCES ARE NOT. A `nextval(...)` default refers to a sequence that does
    // not exist here; `serial` recreates both. Anything else (now(), false, 0) is copied as written.
    const isSerial = /nextval\(/.test(c.column_default || '');
    if (isSerial) type = type === 'bigint' ? 'bigserial' : 'serial';
    const dflt = !isSerial && c.column_default ? ` default ${c.column_default}` : '';
    return `"${c.column_name}" ${type}${dflt}${c.nullable ? '' : ' not null'}`;
  });
  await dst.unsafe(`create table if not exists "${t}" (${defs.join(', ')})`);
  console.log(`    + ${t} (${cols.length} columns)`);
}

// Primary keys and unique indexes matter: the rebuild's upserts name conflict targets.
for (const t of missing) {
  const idx = await src.query(
    `select indexdef from pg_indexes where schemaname = 'public' and tablename = $1`, [t]);
  for (const i of idx) {
    try { await dst.unsafe(i.indexdef.replace(/^CREATE (UNIQUE )?INDEX/i, (m) => `${m} IF NOT EXISTS`)); }
    catch { /* an index the mirrored columns cannot support is not worth failing over */ }
  }
  const pk = await src.query(
    `select a.attname from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey)
      where i.indrelid = $1::regclass and i.indisprimary order by a.attnum`, [t]);
  if (pk.length) {
    try { await dst.unsafe(`alter table "${t}" add primary key (${pk.map((c) => `"${c.attname}"`).join(',')})`); }
    catch { /* already there, or unsupported */ }
  }
}

await dst.end();
console.log('  mirrored.\n');
