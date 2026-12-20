import assert from 'node:assert/strict';
import { tickerActionHref, tickerAuthHref } from '../src/lib/ticker-return.mjs';

const origin = 'https://www.catalystpit.com';
const cases = [
  ['/ticker/AAPL?tab=insider', 'AAPL', '/ticker/AAPL?tab=insider'],
  ['/ticker/DAL/insiders', undefined, '/ticker/DAL/insiders'],
  ['/ticker/AAPL?tab=government&utm_source=instagram', undefined, '/ticker/AAPL?tab=government'],
  ['/ticker/BRK.B?tab=news', 'BRK.B', '/ticker/BRK.B?tab=news'],
  ['/ticker/AAPL?tab=insider', 'MSFT', '/ticker/MSFT'],
  ['/ticker/NVDA?tab=earnings#abc', undefined, '/ticker/NVDA?tab=earnings'],
  ['/scan', 'MSFT', '/ticker/MSFT'],
  ['/ticker/AAPL?tab=invalid%26x%3Dy', undefined, '/ticker/AAPL'],
  ['/ticker/aaa/', undefined, '/ticker/AAA'],
  ['/pricing', undefined, null],
  ['/account', undefined, null],
  ['/sign-in', undefined, null],
  ['/ticker/ABC/extra', undefined, null],
  ['/scan', 'A/B', null],
];
for (const [path, symbol, expected] of cases) {
  const location = new URL(path, origin);
  for (const route of ['/sign-in', '/sign-up']) {
    const href = tickerActionHref(route, location, symbol);
    assert.equal(href, tickerAuthHref(route, location.pathname, location.searchParams.get('tab'), symbol));
    const target = new URL(href, origin);
    assert.equal(target.pathname, route);
    assert.equal(target.searchParams.get('redirect_url'), expected);
    assert.equal(target.searchParams.size, expected ? 1 : 0);
  }
}
console.log('PASS', cases.length * 2, 'ticker and authentication combinations');
