// Rebuild a local ticker path. Never forward unrelated URL parameters to the auth provider.
export function tickerDestination(pathname, tab, symbol) {
  const match = /^\/ticker\/([A-Za-z0-9][A-Za-z0-9.-]{0,19})(\/insiders)?\/?$/.exec(pathname || '');
  const requested = String(symbol || match?.[1] || '').toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9.-]{0,19}$/.test(requested)) return null;
  const base = '/ticker/' + requested;
  if (!match || match[1].toUpperCase() !== requested) return base;
  if (match[2]) return base + '/insiders';
  // The ticker page itself decides whether a named tab is enabled.
  return tab && /^[a-z]{1,32}$/.test(tab) ? base + '?tab=' + tab : base;
}

export function tickerAuthHref(href, pathname, tab, symbol) {
  const target = tickerDestination(pathname, tab, symbol);
  return target ? href + '?redirect_url=' + encodeURIComponent(target) : href;
}

export function tickerActionHref(href, location, symbol) {
  return tickerAuthHref(href, location.pathname, new URLSearchParams(location.search).get('tab'), symbol);
}
