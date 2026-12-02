// The resolver/loader half of server-stub-hook.mjs. See that file for why.
//
// ⚠️ IT STUBS THE BOUNDARY, NEVER THE LOGIC. Only @clerk/nextjs/server and server-only are replaced.
// A specifier that resolves normally is untouched, so the module under test is the real one — the
// point of the exercise is that a missing export or a broken function FAILS here.
const EXTS = ['.js', '.mjs', '.jsx', '/index.js', '/index.mjs'];

const STUBS = new Map([
  ['@clerk/nextjs/server', 'clerk-stub'],
  ['server-only', 'noop-stub'],
  // ⚠️ ADDED SO A SUITE CAN IMPORT A *.server.mjs MODULE AND RUN ITS REAL QUERY. Several of them
  // wrap a read in unstable_cache, which only exists inside a Next request context — so importing
  // one from a script threw ERR_MODULE_NOT_FOUND on 'next/cache' and the only way to test the rule
  // was to restate its SQL in the suite, which tests the copy rather than the code. The stub
  // returns the wrapped function unwrapped: the real function, the real database, no cache.
  ['next/cache', 'next-cache-stub'],
]);

export async function resolve(specifier, context, next) {
  const stub = STUBS.get(specifier);
  if (stub) return { url: new URL(`./${stub}.mjs`, import.meta.url).href, shortCircuit: true };
  try {
    return await next(specifier, context);
  } catch (err) {
    if (!specifier.startsWith('.') || err?.code !== 'ERR_MODULE_NOT_FOUND') throw err;
    for (const ext of EXTS) {
      try { return await next(specifier + ext, context); } catch { /* try the next one */ }
    }
    throw err;
  }
}
