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
export const SHARE_TARGET_IDS = Object.freeze(['x', 'facebook', 'instagram', 'tiktok']);

export const SHARE_TARGETS = Object.freeze({
  x: Object.freeze({
    id: 'x',
    label: 'X',
    // Brand colours, used for the button face. Monochrome marks, as each platform's guidelines ask.
    color: '#000000',
    fg: '#FFFFFF',
    // 'composer' — a web intent exists and takes text and a link.
    mode: 'composer',
    acceptsImage: false,
    // X counts a link as 23 characters whatever its length, and the post limit is 280.
    charLimit: 280,
    linkCost: 23,
  }),
  facebook: Object.freeze({
    id: 'facebook',
    label: 'Facebook',
    color: '#1877F2',
    fg: '#FFFFFF',
    mode: 'composer',
    acceptsImage: false,
    // sharer.php ignores any text parameter; the caption has to be pasted into the composer.
    acceptsText: false,
    charLimit: null,
    linkCost: 0,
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
  facebook: 'https://www.facebook.com/sharer/sharer.php',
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
export function fitToLimit(text, url, { charLimit, linkCost = 0, strip = null } = {}) {
  // ⚠️ `strip` IS THE LINK TO REMOVE FROM THE PROSE WHEN IT IS NOT BEING APPENDED. The caption
  // already ends with the research URL, and X takes the link as its own parameter — so without
  // this the composer opened with the URL in the text AND again in `url=`, and the reader posted
  // it twice. An empty `url` cannot stand in for it: ''.includes('') is true and
  // body.replace('', '') is a no-op, so the link silently stayed in.
  const drop = String(strip || url || '').trim();
  const body = (drop ? String(text || '').split(drop).join('') : String(text || '')).trim();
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
    // ⚠️ THE LINK IS PASSED SEPARATELY AND REMOVED FROM THE TEXT. X renders its own card for the
    // `url` parameter; leaving the same URL in the prose posts it twice and spends 23 of the 280
    // characters on a duplicate.
    const text = fitToLimit(caption, '', {
      charLimit: t.charLimit - t.linkCost - 2,
      strip: url,
    });
    q.set('text', text);
    if (url) q.set('url', url);
    return `${SHARE_DESTINATION.x}?${q.toString()}`;
  }
  if (targetId === 'facebook') {
    // ⚠️ u ONLY. sharer.php dropped its `quote` parameter years ago; passing one would put a
    // caption in the URL that Facebook silently discards, and we would be telling the reader their
    // text had gone through when it had not.
    return url ? `${SHARE_DESTINATION.facebook}?u=${encodeURIComponent(url)}` : SHARE_DESTINATION.facebook;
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
export function shareSteps(targetId, { native = false } = {}) {
  const steps = [];
  if (targetId === 'x') {
    steps.push('Image saved to your downloads');
    steps.push('Caption and link copied');
    steps.push('X composer opened with the caption and link');
    steps.push('X cannot take an image from a website — attach the saved file in the composer');
    return steps;
  }
  if (targetId === 'facebook') {
    steps.push('Image saved to your downloads');
    steps.push('Caption copied');
    steps.push('Facebook share composer opened for the research link');
    steps.push('Facebook shows the link preview, not this card — attach the saved file and paste the caption to post the graphic');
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
    case 'facebook': return 'Opens the Facebook composer for the link. Attach the saved image to post the graphic.';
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
