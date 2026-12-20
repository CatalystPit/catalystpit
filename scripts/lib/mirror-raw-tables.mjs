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
const all = (await src.query(
  `select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE'`))
  .map((r) => r.table_name);
const missing = all.filter((t) => !have.includes(t));

console.log(`  production: ${all.length} tables · test database: ${have.length} · to mirror: ${missing.length}`);
for (const t of missing) {
  const cols = await src.query(
    `select column_name, data_type, character_maximum_length, numeric_precision, numeric_scale, is_nullable, column_default
       from information_schema.columns where table_schema = 'public' and table_name = $1 order by ordinal_position`, [t]);
  if (!cols.length) continue;
  const defs = cols.map((c) => {
    let type = c.data_type;
    if (type === 'character varying') type = c.character_maximum_length ? `varchar(${c.character_maximum_length})` : 'text';
    else if (type === 'numeric' && c.numeric_precision) type = `numeric(${c.numeric_precision},${c.numeric_scale})`;
    else if (type === 'ARRAY') type = 'text[]';
    else if (type === 'USER-DEFINED') type = 'text';
    // ⚠️ DEFAULTS ARE KEPT, SEQUENCES ARE NOT. A `nextval(...)` default refers to a sequence that does
    // not exist here; `serial` recreates both. Anything else (now(), false, 0) is copied as written.
    const isSerial = /nextval\(/.test(c.column_default || '');
    if (isSerial) type = type === 'bigint' ? 'bigserial' : 'serial';
    const dflt = !isSerial && c.column_default ? ` default ${c.column_default}` : '';
    return `"${c.column_name}" ${type}${dflt}${c.is_nullable === 'NO' ? ' not null' : ''}`;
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
