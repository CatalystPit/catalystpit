// Stands in for `next/cache`, which only exists inside a Next request context.
//
// ⚠️ IT STUBS THE BOUNDARY, NOT THE LOGIC — the same contract as clerk-stub and noop-stub.
// `unstable_cache(fn)` returns fn UNWRAPPED, so a suite importing a server module gets the real
// query against the real database and a stale cache entry cannot make a failing assertion pass.
// That is the whole reason to stub it rather than to reimplement the module under test: the point of
// the exercise is that the real function runs.
//
// Caching is the one behaviour deliberately NOT reproduced. A suite that measured a cached answer
// would be measuring whatever the last run left behind.

export const unstable_cache = (fn) => fn;
export const revalidateTag = () => {};
export const revalidatePath = () => {};
export const unstable_noStore = () => {};
export const unstable_cacheTag = () => {};
export const unstable_cacheLife = () => {};
export const expireTag = () => {};
export const expirePath = () => {};
