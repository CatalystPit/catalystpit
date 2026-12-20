// /filings/earnings-8k — companies that have just REPORTED RESULTS, from Item 2.02 of Form 8-K.
//
// ⚠️ WHY THIS ROOM EXISTS. The Reported Earnings panel on /market-discovery reads
// `eightk_filings where items like '%2.02%'`, and its "All →" pointed at /filings — a path with no
// page.jsx behind it, so it was a 404. The nearest real room, /filings/material-8k, is EVERY
// material item code (about 190 filings a day across the whole 8-K item map), which is a different
// and far larger question than "who reported earnings".
//
// ⚠️ ITEM 2.02 IS "RESULTS OF OPERATIONS AND FINANCIAL CONDITION" — the item a company files when it
// puts out its quarterly numbers. It is the earnings release itself, not a forecast and not a
// calendar: every row here is a report that has already been filed with the SEC, which is why the
// heading says reported rather than upcoming. The upcoming side lives on /earnings-calendar.
import { pageMeta } from '../../../lib/seo';
import { loadRecentEarnings } from '../../../lib/home-discovery.mjs';
import RoomChrome from '../../../components/RoomChrome';
import EarningsEightKView from './EarningsEightKView';

export const metadata = pageMeta({
  title: 'Companies That Just Reported Earnings — Form 8-K Item 2.02 Filings',
  description:
    'US-listed companies that filed quarterly results with the SEC in the last 14 days, from Form '
    + '8-K Item 2.02 (Results of Operations and Financial Condition). Every row links to the filing '
    + 'itself on EDGAR.',
  path: '/filings/earnings-8k',
});

// ⚠️ TWO HOURS, MATCHING /filings/material-8k. An 8-K's whole value here is that it is new, and
// earnings land in bursts after the close; a six-hour window would hold a page that says "the last
// 14 days" while missing the afternoon's filings. material-8k documents the same reasoning for the
// same reason, so the two filing rooms stay on one clock.
export const revalidate = 7200;

export default async function EarningsEightKPage() {
  // ⚠️ A FAILED READ RENDERS THE EMPTY STATE, AND THAT STATE SAYS THE FAILURE IS OURS. On a page
  // about SEC filings "no filings" would be an extraordinary claim, and material-8k records how
  // comfortably a reader accepts one — so the view distinguishes "nothing filed" from "we could not
  // read it" rather than letting a broken query look like a quiet market.
  const rows = await loadRecentEarnings({ limit: 100, days: 14 }).catch(() => null);
  return (
    <RoomChrome active="Market Discovery">
      <EarningsEightKView rows={rows} days={14} />
    </RoomChrome>
  );
}
