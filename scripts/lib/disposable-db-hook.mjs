// Point the app's own db module at a DISPOSABLE Postgres, so the real write path can be executed.
//
// ⚠️ WHY A LOADER HOOK AND NOT A TEST DOUBLE. rebuildScreener is 900 lines whose correctness lives
// almost entirely in SQL — a 200-row upsert with a hand-written `set` clause, a conditional delete
// keyed on a run stamp, and the carry-forward decisions this work has been correcting. A fake db
// object would exercise the JavaScript around that SQL and nothing of the SQL itself, which is where
// every defect in this branch has been. The only honest test executes the statements.
//
// ⚠️ AND IT CANNOT REACH PRODUCTION. src/lib/db.js builds a neon-http client, which speaks Neon's
// HTTP protocol and cannot talk to a Postgres socket at all; this hook replaces that module with a
// postgres-js client bound to TEST_DATABASE_URL. If TEST_DATABASE_URL is unset the hook refuses to
// load rather than falling back, so there is no configuration in which a run of this harness writes
// to the production database. DATABASE_URL is never read here.
//
// Used as:
//   TEST_DATABASE_URL=postgres://... node --import ./scripts/lib/disposable-db-hook.mjs <script>
import { register } from 'node:module';
import { pathToFileURL } from 'node:url';

if (!process.env.TEST_DATABASE_URL) {
  throw new Error('disposable-db-hook: TEST_DATABASE_URL is required — this hook never falls back to DATABASE_URL');
}
if (/neon\.tech|aws\.neon|\.neon\./i.test(process.env.TEST_DATABASE_URL)) {
  throw new Error('disposable-db-hook: TEST_DATABASE_URL points at Neon — refusing, this harness WRITES');
}
register(new URL('./disposable-db-hook-impl.mjs', import.meta.url), pathToFileURL('./'));
