'use client';

import { Suspense } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { tickerAuthHref } from '../lib/ticker-return.mjs';

function WithTab({ href, pathname, symbol, ...props }) {
  const params = useSearchParams();
  return <a {...props} href={tickerAuthHref(href, pathname, params?.get('tab'), symbol)} />;
}

// Keep the surrounding research and navigation server-rendered, even on static routes.
export default function TickerAuthLink({ href, symbol, ...props }) {
  const pathname = usePathname();
  const fallback = tickerAuthHref(href, pathname, null, symbol);
  if (fallback === href) return <a {...props} href={href} />;
  return (
    <Suspense fallback={<a {...props} href={fallback} />}>
      <WithTab {...props} pathname={pathname} symbol={symbol} href={href} />
    </Suspense>
  );
}
