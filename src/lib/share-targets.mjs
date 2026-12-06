// ── WHERE A CARD CAN ACTUALLY GO, AND WHAT HAPPENS WHEN IT GETS THERE ──────
//
// Four named destinations instead of the operating system's share sheet, plus the honest truth
// about what each one will and will not accept from a web page. Shared by the insider card and the
// chart card so there is one answer per platform rather than two that drift.
//
// ── ⚠️ WHAT WAS INVESTIGATED BEFORE ANY OF THIS WAS WRITTEN ────────────────
//
// THIS SITE DOES HAVE SERVER-SIDE PUBLISHING. lib/social/instagram-publisher.js,
// lib/facebook-publisher.js and lib/social/threads-publisher.js are real, working integrations with
// live credentials. They are NOT reachable from here, and three separate reasons each stand alone:
//
//   1. THEY POST AS CATALYST PIT, NOT AS THE READER. They publish to our own Page and our own
//      Instagram professional account using a System User token. A button on a public page wired
//      to them would be an open relay onto the company's social accounts: any visitor, any image,
//      any caption. That is not "sharing", it is handing over the brand's megaphone.
//   2. THEY ARE server-only AND CRON-DRIVEN. The publishers import 'server-only' and run from
//      /api/cron/facebook against a delivery queue with attempt limits and daily caps. There is no
//      request-time path, by design.
//   3. INSTAGRAM'S GRAPH API NEEDS A PUBLIC IMAGE URL. Meta fetches the image itself from a URL we
//      supply — see the container/poll/publish protocol in instagram-publisher.js. This card is a
//      canvas blob in the reader's browser with no URL at all.
//
// TIKTOK HAS NO INTEGRATION HERE AT ALL, and its Content Posting API requires app review and an
// authorised account before a single photo post is possible.
//
// So no button here claims to post anything. Each one does the most the platform genuinely allows
// from a web page, and says plainly what is left for the reader to do.
//
// ── ⚠️ WHAT EACH PLATFORM ACTUALLY ACCEPTS FROM A WEB PAGE ─────────────────
//
//   X          a composer intent carrying TEXT and a LINK. No image: the web intent has never
//              accepted media, and claiming otherwise would be the "do not pretend a post
//              succeeded" failure in a different costume.
//   Facebook   sharer.php carrying a URL only. Facebook renders the LINK PREVIEW's image — our
//              brand Open Graph image — not the card. The card must be attached by hand.
//   Instagram  no web intent of any kind. On a touch device the file can go through the system
//              share sheet, where Instagram appears as a target; on a desktop, the only honest
//              flow is save-the-image, copy-the-caption, open Instagram.
//   TikTok     same shape as Instagram, with its upload page as the destination.
//
// No DOM and no network. The one import is the caption house style, which is itself pure: every
// caption for every platform leaves through captionFor, so the dash rule is enforced in one place.
import { cleanCaption } from './caption-style.mjs';

/**
 * ⚠️ THE OS SHARE SHEET IS A SEPARATE, SECONDARY ACTION — never what a NAMED platform button does.
 * Pressing "X" and getting the Windows share dialog is the complaint this module exists to fix, and
 * `navigator.canShare({files})` is true on desktop Edge, so capability alone must not decide it.
 */
// ⚠️ FACEBOOK IS TWO BUTTONS, BECAUSE IT IS TWO DIFFERENT POSTS. A photo post carries the graphic
// and no link preview; a link post carries the preview and no graphic. Facebook offers no way to
// do both from a web page, and which one somebody wants is not ours to guess — so both are
// offered, labelled for what they produce.
export const SHARE_TARGET_IDS = Object.freeze(['x', 'facebook', 'facebookLink', 'instagram', 'tiktok']);

export const SHARE_TARGETS = Object.freeze({
  x: Object.freeze({
    id: 'x',
    // ⚠️ "X photo", NOT "X", BECAUSE THE PHOTO IS THE READER'S JOB. X's web intent takes text and a
    // link and has never taken media: nothing this button does attaches the PNG. The publisher
    // this site already has (lib/x-publisher.js) calls POST /2/tweets and nothing else — there is
    // no media upload in it, and X's media endpoint is not on the free tier — so posting the image
    // from here is not something our access permits. The label says what the button is for, and
    // the steps say plainly who attaches the file.
    label: 'X photo',
    // Brand colours, used for the button face. Monochrome marks, as each platform's guidelines ask.
    color: '#000000',
    fg: '#FFFFFF',
    // 'composer' — a web intent exists and takes text and a link.
    mode: 'composer',
    acceptsImage: false,
    // X counts a link as 23 characters whatever its length, and the post limit is 280.
    charLimit: 280,
    linkCost: 23,
    // ⚠️ X RENDERS A CARD FOR THE LINK IT IS GIVEN, EXACTLY AS FACEBOOK DOES, and it was being
    // given the room. A post about one day's insider activity showed the brand wordmark and
    // "Insider Trading Tracker" because urlFor() handed reportUrl to the Facebook link post and
    // to nothing else. The report page already serves the right card — summary_large_image, a
    // report-specific title and description, and its own 1200x630 image — so this is the whole
    // fix. Measured on production: /insiders/daily/2026-12-04/sells carries
    // twitter:title "Insider Sells: $12.0M across 46 filings".
    prefersReportUrl: true,
    // ⚠️ AND THE IMAGE IS STILL SAVED, because a link CARD and an attached IMAGE are two different
    // posts. X's web intent cannot attach media; the card is what a reader sees by default, and
    // the saved file is there for anyone who would rather post the full graphic. The steps say
    // which is which rather than leaving it to be discovered.
    savesImage: true,
    // ⚠️ EVERY URL LEAVES THE TEXT. The caption already ends with the research link, and X takes
    // its link as a separate parameter — so without this the composer opened with two different
    // Catalyst Pit URLs in one post and spent 23 of 280 characters on the duplicate.
    stripUrls: true,
  }),
  // ── THE PHOTO POST ────────────────────────────────────────────────────
  // The graphic itself, which is what "people should see the insider report, not our logo" means
  // when the goal is the picture. On a phone the file goes through the share sheet, where Facebook
  // is a target; on a desktop it is saved and facebook.com is opened for the upload. No link
  // preview is involved, so no Open Graph card is consulted.
  facebook: Object.freeze({
    id: 'facebook',
    label: 'Facebook photo',
    mark: 'facebook',
    color: '#1877F2',
    fg: '#FFFFFF',
    mode: 'native',
    acceptsImage: true,
    acceptsText: false,
    charLimit: 63206,
    linkCost: 0,
  }),
  // ── THE LINK POST ─────────────────────────────────────────────────────
  // ⚠️ THIS IS THE ONE THAT WAS BROKEN. sharer.php renders the LINK's Open Graph card, and the
  // link used to be /insiders?day=…&type=… — a room whose og:image is the brand wordmark and whose
  // og:title is "Insider Trading Tracker". Pointed at the report's own URL it renders the report's
  // own 1200x630 card. See lib/insider-share-report.mjs.
  facebookLink: Object.freeze({
    id: 'facebookLink',
    label: 'Facebook link',
    mark: 'facebook',
    color: '#0C5BC4',
    fg: '#FFFFFF',
    mode: 'composer',
    acceptsImage: false,
    // sharer.php ignores any text parameter; the caption has to be pasted into the composer.
    acceptsText: false,
    charLimit: null,
    linkCost: 0,
    // Prefers the report URL when the caller has one, so the preview is the report.
    prefersReportUrl: true,
    // ⚠️ AND SAVES NOTHING, which is what separates it from X. Here the card IS the post; a file
    // the reader was not asked to attach, listed as something that happened, is a misleading step.
    savesImage: false,
  }),
  instagram: Object.freeze({
    id: 'instagram',
    label: 'Instagram',
    color: '#C13584',
    fg: '#FFFFFF',
    // 'native' — the file can be handed to the system share sheet on a touch device, where
    // Instagram is a target. Everywhere else it is the save-and-open flow.
    mode: 'native',
    acceptsImage: true,
    charLimit: 2200,
    linkCost: 0,
    // ⚠️ SAID OUT LOUD, because a caption with a dead link in it looks like our mistake.
    linksAreNotClickable: true,
  }),
  tiktok: Object.freeze({
    id: 'tiktok',
    label: 'TikTok',
    color: '#010101',
    fg: '#FFFFFF',
    mode: 'native',
    acceptsImage: true,
    charLimit: 2200,
    linkCost: 0,
    linksAreNotClickable: true,
  }),
});

/** Where the platform opens when there is no file to hand it. */
export const SHARE_DESTINATION = Object.freeze({
  x: 'https://x.com/intent/post',
  // The photo post has no addressable composer; facebook.com is where the upload starts.
  facebook: 'https://www.facebook.com/',
  facebookLink: 'https://www.facebook.com/sharer/sharer.php',
  instagram: 'https://www.instagram.com/',
  tiktok: 'https://www.tiktok.com/upload',
});

/**
 * Shorten a caption to a platform's limit without cutting a word in half or losing the link.
 *
 * ⚠️ THE LINK IS RESERVED FIRST AND NEVER TRUNCATED. A post whose URL has had its tail chopped off
 * is worse than a post with less prose: it is a broken citation, and the whole point of the card is
 * that the figures on it can be checked.
 */
export function fitToLimit(text, url, { charLimit, linkCost = 0, strip = null, stripUrls = false } = {}) {
  // ⚠️ `strip` IS THE LINK TO REMOVE FROM THE PROSE WHEN IT IS NOT BEING APPENDED. The caption
  // already ends with the research URL, and X takes the link as its own parameter — so without
  // this the composer opened with the URL in the text AND again in `url=`, and the reader posted
  // it twice. An empty `url` cannot stand in for it: ''.includes('') is true and
  // body.replace('', '') is a no-op, so the link silently stayed in.
  //
  // ⚠️ AND `stripUrls` REMOVES EVERY URL, NOT JUST THE ONE BEING APPENDED. Once X was given the
  // REPORT url while the caption still ended with the RESEARCH url, removing only the appended
  // one left both in the post — the same duplicate in a new costume, because the two strings are
  // different. For a platform that carries its link separately, no URL belongs in the prose.
  // ── ⚠️ A LINK THE CAPTION INTRODUCES IS LEFT WHERE IT WAS WRITTEN ────────
  //
  // Stripping a link only to re-append it at the end is not a saving, and it broke the chart
  // caption: "Explore the research at CatalystPit.com:" was followed by a disclaimer and two
  // hashtags, with the address four lines below the sentence offering it.
  //
  // ⚠️ THIS IS NARROWER THAN IT LOOKS, AND HAS TO BE. It fires only when the prose contains THE
  // SAME link that would be appended. The insider caption ends with the RESEARCH url while X is
  // handed the REPORT url — two different strings — so that case still strips every URL and
  // appends, which is what stops a post carrying the link twice.
  const linkIn = String(url || '').trim();
  if (linkIn && String(text || '').includes(linkIn)) {
    const whole = String(text).replace(/\n{3,}/g, '\n\n').trim();
    // X counts any URL as 23 characters whatever its length.
    const effective = whole.length - linkIn.length + (linkCost || linkIn.length);
    if (!charLimit || effective <= charLimit) return whole;
    // It does not fit in place. Fall through to the strip-and-append path, which trims reliably:
    // a caption that keeps a nice layout and is then rejected by the platform is worse than a
    // plain one.
  }
  const body = (stripUrls
    ? String(text || '').replace(/https?:\/\/\S+/g, '')
    : (() => {
      const drop = String(strip || url || '').trim();
      return drop ? String(text || '').split(drop).join('') : String(text || '');
    })()
  ).replace(/\n{3,}/g, '\n\n').trim();
  const link = String(url || '').trim();
  if (!charLimit) return link && !body.includes(link) ? `${body}\n\n${link}` : body;
  const reserve = link ? (linkCost || link.length) + 2 : 0;   // +2 for the separating newlines
  const room = Math.max(0, charLimit - reserve);
  let kept = body;
  if (kept.length > room) {
    kept = kept.slice(0, Math.max(0, room - 1));
    const cut = kept.lastIndexOf(' ');
    if (cut > room * 0.5) kept = kept.slice(0, cut);
    kept = `${kept.trimEnd()}…`;
  }
  return link ? `${kept}\n\n${link}` : kept;
}

/**
 * The caption as that platform should receive it.
 *
 * ⚠️ NOTHING IS ADDED THAT THE CARD DOES NOT SAY. Platform shaping here means LENGTH and whether
 * the link is clickable — never a different claim, a different figure or an extra tag.
 */
export function captionFor(targetId, caption, url) {
  const t = SHARE_TARGETS[targetId];
  // ⚠️ THE HOUSE STYLE IS APPLIED HERE, ON THE WAY OUT, AND THAT IS WHY IT CANNOT COME BACK.
  // Every caption for every platform leaves through this function, so a long dash reintroduced in
  // any generator is removed before it is posted. Fixing only the generators would have lasted
  // until the next sentence somebody added. See lib/caption-style.mjs.
  if (!t) return cleanCaption(caption);
  return cleanCaption(fitToLimit(caption, url, t));
}

/**
 * The URL that opens the platform, with whatever it is willing to carry.
 *
 * Returns null when the platform has no composer at all, which is the signal to use the save-and-
 * open flow instead of pretending there is an intent.
 */
export function composerUrl(targetId, { url, caption }) {
  const t = SHARE_TARGETS[targetId];
  if (!t) return null;
  if (targetId === 'x') {
    const q = new URLSearchParams();
    // ⚠️ THE LINK IS PASSED SEPARATELY AND EVERY URL IS REMOVED FROM THE TEXT. X renders its own
    // card for the `url` parameter — now the REPORT url, which is what carries this day's
    // preview — and any URL left in the prose is posted twice.
    // ⚠️ UNLESS THE CAPTION ALREADY CARRIES THIS LINK, IN WHICH CASE IT STAYS WHERE IT WAS WRITTEN.
    // X appends the `url` parameter after the whole text, which is right for a caption whose own
    // prose ends before the link — and wrong for one that introduces it: the chart caption read
    // "Explore the research at CatalystPit.com:" and then a disclaimer and two hashtags before the
    // address finally appeared. Stripping a link only to re-add it somewhere else is not a saving.
    // ⚠️ X COUNTS ANY URL AS 23 CHARACTERS, however long it is, so the post's real length is the
    // text with the link's own length swapped for 23. If even that does not fit, the inline form
    // is abandoned for the strip-and-append path below, which trims reliably — a caption that
    // keeps its link in a nice position and then gets rejected by X is worse than a plain one.
    const body = String(caption || '');
    const inline = !!url && body.includes(url);
    const effective = inline ? body.length - url.length + t.linkCost : Infinity;
    if (inline && effective <= t.charLimit) {
      q.set('text', body);
      return `${SHARE_DESTINATION.x}?${q.toString()}`;
    }
    const text = fitToLimit(caption, '', {
      charLimit: t.charLimit - t.linkCost - 2,
      stripUrls: true,
    });
    q.set('text', text);
    if (url) q.set('url', url);
    return `${SHARE_DESTINATION.x}?${q.toString()}`;
  }
  if (targetId === 'facebookLink') {
    // ⚠️ u ONLY. sharer.php dropped its `quote` parameter years ago; passing one would put a
    // caption in the URL that Facebook silently discards, and we would be telling the reader their
    // text had gone through when it had not.
    //
    // ⚠️ AND `url` HERE IS THE REPORT'S OWN URL WHEN THERE IS ONE. That is the entire fix: the
    // preview Facebook renders is whatever Open Graph card lives at this address.
    return url ? `${SHARE_DESTINATION.facebookLink}?u=${encodeURIComponent(url)}` : SHARE_DESTINATION.facebookLink;
  }
  return SHARE_DESTINATION[targetId] || null;
}

/**
 * What a reader is told will happen, before they press it — and what is left for them afterwards.
 *
 * ⚠️ EVERY STRING HERE IS A PROMISE ABOUT A SIDE EFFECT, so each is written as something that was
 * DONE, never as a post that was made. "Image saved" is checkable; "Posted to X" would be a lie
 * this code has no way of verifying.
 */
export function shareSteps(targetId, { native = false, kind = 'report' } = {}) {
  const steps = [];
  if (targetId === 'x') {
    // ⚠️ THE IMAGE FIRST, BECAUSE THE IMAGE IS WHAT THE READER WANTS POSTED. X's web intent cannot
    // upload media — there is no parameter for it and there never has been — so the honest order
    // is: here is the file, here is where to attach it, and separately, the link will also render
    // a card. Saying "composer opened" first reads as though the picture went with it.
    steps.push('Image saved to your downloads');
    steps.push('X composer opened with a short caption and the link');
    steps.push('Attach the saved PNG with the photo icon to post the image itself. X cannot attach it from a website');
    // ⚠️ AND THE CARD IS A SEPARATE, WEAKER OUTCOME. The link renders a preview on its own, which
    // is better than a bare link and is not the same as a posted image.
    steps.push(kind === 'chart'
      ? 'Without attaching, the link still previews as a card showing this chart'
      : 'Without attaching, the link still previews as a card showing this day’s figures');
    return steps;
  }
  if (targetId === 'facebookLink') {
    steps.push('Facebook share composer opened for the report link');
    steps.push('Caption copied');
    // ⚠️ WHAT FACEBOOK WILL SHOW, STATED PLAINLY. It renders the link's own preview card; the
    // graphic is not attached to a link post and saying otherwise would be the "do not claim a
    // file was attached" failure.
    steps.push(kind === 'chart'
      ? 'Facebook renders this chart’s own preview card, showing the exported image'
      : 'Facebook renders the report’s own preview card: the date, the totals and the largest transactions');
    steps.push('A link post shows that preview rather than a native photo. Use Facebook photo to post the image itself');
    return steps;
  }
  if (targetId === 'facebook' && !native) {
    steps.push('Image saved to your downloads');
    steps.push('Caption copied');
    steps.push('Facebook opened');
    steps.push('Create a photo post and attach the saved image, then paste the caption');
    return steps;
  }
  if (native) {
    steps.push('Your device share sheet opened with the image attached');
    steps.push(`Choose ${SHARE_TARGETS[targetId]?.label || 'the app'}, then paste the caption`);
    steps.push('Caption copied');
    return steps;
  }
  steps.push('Image saved to your downloads');
  steps.push('Caption copied');
  steps.push(`${SHARE_TARGETS[targetId]?.label || 'The app'} opened — upload the saved image and paste the caption`);
  if (SHARE_TARGETS[targetId]?.linksAreNotClickable) {
    steps.push(`${SHARE_TARGETS[targetId].label} captions do not make links clickable`);
  }
  return steps;
}

/**
 * The one-line description shown under the buttons before anything is pressed.
 *
 * ⚠️ IT TELLS THE READER THE LIMIT IN ADVANCE. Finding out that X will not take your image only
 * after the composer has opened is the experience this replaces.
 */
export function targetHint(targetId) {
  switch (targetId) {
    case 'x': return 'Opens the X composer with your caption and link. Attach the saved image there.';
    case 'facebook': return 'Posts the graphic itself. On a phone it goes straight to Facebook; on a desktop the image is saved for you to attach.';
    case 'facebookLink': return 'Shares the report link, so Facebook renders this day’s own preview card rather than the site logo.';
    case 'instagram': return 'On a phone, shares the image straight to Instagram. On a desktop, saves the image and opens Instagram.';
    case 'tiktok': return 'Saves the image for a TikTok photo post and opens the upload page.';
    default: return '';
  }
}

/**
 * Should the SYSTEM share sheet be used for this target?
 *
 * ⚠️ CAPABILITY IS NOT ENOUGH, AND THAT IS THE BUG BEING FIXED. Desktop Edge answers
 * `navigator.canShare({files})` with true and then opens the WINDOWS share dialog — which is
 * exactly what pressing "Instagram" must not do. A coarse pointer is the signal that the share
 * sheet is a phone's app list rather than a desktop file dialog.
 */
export function useNativeFor(targetId, { canShareFiles = false, coarsePointer = false } = {}) {
  const t = SHARE_TARGETS[targetId];
  if (!t || t.mode !== 'native') return false;
  return canShareFiles === true && coarsePointer === true;
}

/**
 * Which URL a target should be given.
 *
 * ⚠️ THE FACEBOOK LINK POST GETS THE REPORT'S OWN URL, and every other target keeps the research
 * link. That is the whole difference between a card showing "Insider Trading Tracker" over the
 * brand wordmark and one showing the day, the totals and the largest transactions — Facebook
 * renders whatever Open Graph card lives at the address it is handed.
 *
 * Falls back to the research link when no report URL exists, so a surface without one (the chart
 * card) behaves exactly as it did.
 */
export function urlFor(targetId, { url, reportUrl = null }) {
  const t = SHARE_TARGETS[targetId];
  return (t?.prefersReportUrl && reportUrl) ? reportUrl : url;
}
