// The resolver half of disposable-db-hook.mjs. See that file for why.
//
// It does two things: add the extensions the bundler would have added (same as node-resolve-hook, so
// the two can be used together), and redirect any resolution of the app's src/lib/db module to the
// test client beside this file.
const EXTS = ['.js', '.mjs', '.jsx', '/index.js', '/index.mjs'];
const TEST_DB = new URL('./disposable-db-client.mjs', import.meta.url).href;

/** Is this resolved URL the app's own db module? Matched on the resolved path, not the specifier, so
 *  `./db`, `../db.js` and `../../lib/db` all hit it regardless of how the importer spelled it. */
const isAppDb = (url) => /\/src\/lib\/db(\.js|\.mjs)?$/.test(new URL(url).pathname);

export async function resolve(specifier, context, next) {
  let resolved;
  try {
    resolved = await next(specifier, context);
  } catch (err) {
    if (!specifier.startsWith('.') || err?.code !== 'ERR_MODULE_NOT_FOUND') throw err;
    for (const ext of EXTS) {
      try { resolved = await next(specifier + ext, context); break; } catch { /* next */ }
    }
    if (!resolved) throw err;
  }
  if (isAppDb(resolved.url)) return { ...resolved, url: TEST_DB, shortCircuit: true };
  return resolved;
}
