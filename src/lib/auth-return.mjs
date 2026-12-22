// Only absolute-path references that resolve on our own origin may be passed to Clerk.
const LIVE_ORIGIN = 'https://www.catalystpit.com';
export function safeAuthReturn(raw) {
  if (typeof raw !== 'string' || !raw.startsWith('/') || raw.startsWith('//')
    || /[\\\\\x00-\x20\x7f]/.test(raw)) return '/';
  try {
    const url = new URL(raw, LIVE_ORIGIN);
    return url.origin === LIVE_ORIGIN && !url.pathname.startsWith('//') && !/^\/(?:%2f|%5c)/i.test(url.pathname)
      ? url.pathname + url.search + url.hash : '/';
  } catch { return '/'; }
}
export function previewUsesLiveAuth(host, key) {
  return typeof host === 'string' && /\.vercel\.app(?::\d+)?$/i.test(host)
    && typeof key === 'string' && key.startsWith('pk_live_');
}
export function liveAuthHref(mode, back) {
  const url = new URL(mode === 'sign-up' ? '/sign-up' : '/sign-in', LIVE_ORIGIN);
  url.searchParams.set('redirect_url', safeAuthReturn(back));
  return url.href;
}
