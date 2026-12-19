import { createElement as el } from 'react';
import { ImageResponse } from 'next/og';

const cards = {
  DAL: ['Delta Air Lines', '$308.4 million', 'Berkshire bought more Delta stock on Friday than on Wednesday and Thursday combined.', 'December 16–18, 2026'],
  HSY: ['The Hershey Company', '2 million shares', 'Hershey Trust converted Class B shares while selling 10,000 common shares a day for three days.', 'December 14–16, 2026'],
};

export const dynamic = 'force-static';
export const dynamicParams = false;
export function generateStaticParams() {
  return Object.keys(cards).map(symbol => ({ symbol }));
}

export async function GET(_request, { params }) {
  const { symbol } = await params;
  if (!Object.hasOwn(cards, symbol)) return new Response(null, { status: 404 });
  const [name, stat, summary, dates] = cards[symbol];
  const row = { display: 'flex', justifyContent: 'space-between', alignItems: 'center' };
  return new ImageResponse(el('div', { style: {
    width: '100%', height: '100%', background: '#0C291E', color: '#FFFFFF', padding: '56px 68px',
    display: 'flex', flexDirection: 'column', justifyContent: 'space-between',
  } },
    el('div', { style: { ...row, fontSize: 33, color: '#BAEAC9' } },
      el('span', null, 'Catalyst Pit Research'), el('span', null, name + '  /  ' + symbol)),
    el('div', { style: { display: 'flex', flexDirection: 'column' } },
      el('div', { style: { fontSize: 99, fontWeight: 700, letterSpacing: '-0.045em' } }, stat),
      el('div', { style: { fontSize: 43, lineHeight: 1.18, marginTop: 20 } }, summary)),
    el('div', { style: { ...row, borderTop: '2px solid #48745C', paddingTop: 22, color: '#BAEAC9', fontSize: 27 } },
      el('span', null, 'SEC Form 4  /  ' + dates), el('span', null, 'CatalystPit.com'))
  ), { width: 1200, height: 630 });
}
