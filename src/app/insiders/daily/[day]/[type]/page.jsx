import { notFound } from 'next/navigation';
import { SITE_URL, canonical } from '../../../../../lib/seo';
import { insiderDailyActivity } from '../../../../../lib/insider-queries.mjs';
import { eodCutoffIso } from '../../../../../lib/entitlement-rules.mjs';
import { fmtUsd, fmtShares, plural } from '../../../../../lib/insider-daily.mjs';
import { captionDate, captionName } from '../../../../../lib/caption-style.mjs';
import {
  REPORT_LABEL, isReportDay, isReportType, reportDayInRange, reportPath, researchPath,
  reportOgTitle, reportOgDescription, reportRows,
} from '../../../../../lib/insider-share-report.mjs';
import DailyReportView from './DailyReportView';

// ── A SHARE ENDPOINT, NOT A SEO PAGE ───────────────────────────────────────
//
// ⚠️ WHY IT EXISTS. Sharing a day's insider report to Facebook showed the brand wordmark and the
// title "Insider Trading Tracker · SEC Form 4 Buys and Sells", because sharer.php renders the
// LINK's Open Graph card and the link was /insiders?day=…&type=… — a room whose metadata is,
// correctly, about the room. Measured on production before this change:
//
//   og:title  Insider Trading Tracker · SEC Form 4 Buys and Sells
//   og:image  https://www.catalystpit.com/opengraph-image
//
// ⚠️ AND WHY THE ROOM WAS NOT CHANGED INSTEAD. /insiders is statically regenerated every 300s and
// is crawled hard. Reading searchParams in its generateMetadata makes it dynamic for every visitor
// and every crawler — paying for one Facebook card with the room's first byte.
//
// ⚠️ noindex, follow, AND THAT IS THE SAFEGUARD THE STANDING BRIEF ASKS FOR. One URL per day per
// type is precisely the "mass-produced daily archive" that is forbidden, and it would compete with
// /insiders for the same queries. This is a share target: a real page with real figures that
// search engines are told not to index and are free to follow onward into the research.
//
// ⚠️ THE DATE IS BOUNDED. A date in a path is an infinite surface: without reportDayInRange every
// combination back to 1970 is a renderable page costing a database read, and one crawler that
// finds a link can walk the lot.
export const revalidate = 300;

const asOfToday = () => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date());

/**
 * ⚠️ THE FREE TIER'S CUTOFF, ALWAYS, AND IT IS NOT A DETAIL. An Open Graph card is fetched by
 * Facebook with no session and then shown to everyone who sees the post. Building it from the Pro
 * dataset would publish the paid product to a public cache. The research page behind it still
 * serves each reader what they are entitled to.
 */
const readReport = (day) => insiderDailyActivity({
  mode: day, dateField: 'filing', cutoff: eodCutoffIso('free'),
}).catch(() => null);

export async function generateMetadata({ params }) {
  const { day, type } = await params;
  if (!isReportDay(day) || !isReportType(type) || !reportDayInRange(day, asOfToday())) {
    return { title: 'Report not found · CatalystPit', robots: { index: false, follow: false } };
  }
  const d = await readReport(day);
  const title = reportOgTitle(d, type, { usd: fmtUsd });
  const description = reportOgDescription(d, type, { usd: fmtUsd, date: captionDate });
  const url = `${SITE_URL}${reportPath(day, type)}`;
  return {
    title: { absolute: `${title} · ${captionDate(day, { weekday: false })} · CatalystPit` },
    description,
    // Self-canonical: this URL is the thing being shared, and pointing the canonical at the room
    // would tell Facebook and Google that the card belongs to a different page.
    alternates: { canonical: url },
    // ⚠️ NOT INDEXED, BUT FOLLOWED. The links onward to /insiders and to each ticker are the whole
    // point of a share landing page; what must not happen is 400 days x 3 types entering an index.
    robots: { index: false, follow: true },
    openGraph: {
      title, description, url, siteName: 'CatalystPit', type: 'article',
      // ⚠️ NO `images` KEY. Next attaches the file-based opengraph-image of THIS segment
      // automatically, at its own hashed URL; naming an image here would replace it — which is the
      // same mistake lib/seo.js records about pageMeta overriding the file-based image everywhere
      // else on the site.
    },
    twitter: { card: 'summary_large_image', title, description },
  };
}

export default async function DailyReportPage({ params }) {
  const { day, type } = await params;
  if (!isReportDay(day) || !isReportType(type) || !reportDayInRange(day, asOfToday())) notFound();
  const d = await readReport(day);
  return (
    <DailyReportView
      data={d}
      day={day}
      type={type}
      label={REPORT_LABEL[type]}
      dateText={captionDate(day)}
      rows={reportRows(d, type, 6).map((r) => ({ ...r, executive: captionName(r.executive || '') }))}
      researchHref={researchPath(day, type)}
      shareUrl={canonical(reportPath(day, type))}
      fmt={{
        usd: (v) => fmtUsd(v),
        shares: (v) => fmtShares(v),
        plural: (n, one, many) => plural(n, one, many),
      }}
    />
  );
}
