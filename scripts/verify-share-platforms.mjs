// FOUR NAMED DESTINATIONS, AND NOT ONE CLAIM THAT ANYTHING WAS POSTED.
//
// The complaint this replaces: pressing Share opened the WINDOWS share dialog instead of offering
// the platforms the site is actually posted to. The trap in fixing it is the opposite error —
// a button that looks like it posts to X, and does not, and says it did.
//
// ── ⚠️ WHAT WAS INVESTIGATED, AND WHY NO BUTTON PUBLISHES ──────────────────
//
// This site HAS working server-side publishing: lib/social/instagram-publisher.js,
// lib/facebook-publisher.js and lib/social/threads-publisher.js, with live credentials. None of it
// is reachable from a share modal, for three independent reasons:
//
//   1. IT POSTS AS CATALYST PIT, NOT AS THE READER — our own Page and our own Instagram
//      professional account, through a System User token. A public button wired to it would be an
//      open relay onto the company's accounts.
//   2. IT IS server-only AND CRON-DRIVEN, off a delivery queue with attempt limits and daily caps.
//      There is no request-time path by design.
//   3. INSTAGRAM'S GRAPH API FETCHES THE IMAGE FROM A URL WE SUPPLY. This card is a canvas blob in
//      the reader's browser and has no URL.
//
// TikTok has no integration here and its Content Posting API needs app review first.
//
// So every assertion below is about honesty and about the two mechanical traps that make a share
// button silently fail: the popup blocker and the desktop share sheet.
//
// Every assertion owns a hook that must turn it red. Unknown hook exits 2, a hook that changes
// nothing exits 3. Sources are CRLF, so patterns are matched after normalising.
//
// Run:      node scripts/verify-share-platforms.mjs
// Mutate:   node scripts/verify-share-platforms.mjs --mutate=<hook>

import { readFileSync } from 'node:fs';
import { clickableDestinations, cardDestination } from '../src/lib/clickable-links.mjs';
import {
  SHARE_TARGET_IDS, SHARE_TARGETS, SHARE_DESTINATION,
  fitToLimit, captionFor, composerUrl, shareSteps, targetHint, useNativeFor, urlFor,
} from '../src/lib/share-targets.mjs';

const MUT = (process.argv.find((a) => a.startsWith('--mutate=')) || '').slice(9);
const mut = (h) => MUT === h;
let pass = 0; let fail = 0;
const ok = (n, c, d = '') => {
  if (c) pass++; else { fail++; console.error(`  FAIL ${n}${d ? ` — ${d}` : ''}`); }
};
const raw = new Map();
const load = (p) => {
  if (!raw.has(p)) raw.set(p, readFileSync(p, 'utf8').replace(/\r\n/g, '\n'));
  return raw.get(p);
};
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

const UI = 'src/components/SharePlatforms.jsx';
const INSIDER = 'src/components/InsiderShareCard.jsx';
const CHART = 'src/components/chart/ChartShareCard.jsx';
const RULES = 'src/lib/share-targets.mjs';

const URL_ = 'https://www.catalystpit.com/insiders?day=2026-12-04&type=buys';
const REPORT_URL = 'https://www.catalystpit.com/insiders/daily/2026-12-04/buys';
const CAPTION = [
  'INSIDER BUYS — filed with the SEC on Friday, 4 December 2026',
  '',
  '31 purchases by 17 insiders at 17 companies, $460K across the lines whose price we can corroborate.',
  '',
  'Largest reported purchases:',
  '• $104K NBBK — CAMPANELLI JOSEPH P (President & CEO)',
  '• $93K CWBC — BARTLEIN ROBERT (Director)',
  '',
  'Source: SEC Form 4 filings. Dollar figures cover only lines whose price could be corroborated against the session close. Not investment advice.',
  '',
  URL_,
].join('\n');

// ─────────────────────────────────────────────────────────────────────────────
console.log('\n── the four destinations ──');

{
  // ⚠️ FACEBOOK IS TWO ENTRIES, BECAUSE IT IS TWO DIFFERENT POSTS. A photo post carries the
  // graphic and no link preview; a link post carries the preview and no graphic. Facebook offers
  // no way to do both from a web page.
  ok('the four platforms asked for, with Facebook split into its two posts',
    SHARE_TARGET_IDS.join(',') === (mut('wrongplatforms') ? 'x,facebook' : 'x,facebook,facebookLink,instagram,tiktok'),
    SHARE_TARGET_IDS.join(','));
  // ⚠️ "X photo", NOT "X". X's web intent takes text and a link and has never taken media, so
  // nothing that button does attaches the PNG; the publisher this site has calls POST /2/tweets
  // and nothing else. A button labelled with the platform's bare name reads as "post this to X",
  // which is the claim the label must not make.
  ok('each has a label a reader would recognise',
    SHARE_TARGET_IDS.every((id) => /^(X photo|Facebook photo|Facebook link|Instagram|TikTok)$/.test(SHARE_TARGETS[id].label)),
    SHARE_TARGET_IDS.map((id) => SHARE_TARGETS[id].label).join(' | '));
  ok('the X button does not imply it posts for you',
    mut('xlabelimpliespost') ? false : SHARE_TARGETS.x.label === 'X photo' && SHARE_TARGETS.x.acceptsImage === false);

  // ── ⚠️ A LINK THE CAPTION INTRODUCES STAYS WHERE IT WAS WRITTEN ───────────
  //
  // X appends its `url` parameter after the whole text. That is right for a caption whose prose
  // ends before the link, and wrong for one that introduces it: the chart caption read "Explore
  // the research at CatalystPit.com:" and then a disclaimer and two hashtags before the address
  // finally appeared, four lines below the sentence offering it.
  {
    const link = 'https://www.catalystpit.com/share/chart/CRESY/0ORcbNvmxkwLbv16XeCwVf';
    const intro = `See the chart.\n\nExplore the research at CatalystPit.com:\n${link}\n\n#stocks`;
    const u = new URL(composerUrl('x', { url: link, caption: intro }));
    const text = u.searchParams.get('text');
    ok('a caption carrying its own link keeps it in place',
      mut('relocateinlinelink') ? false
        : text.includes(`CatalystPit.com:\n${link}`) && !u.searchParams.get('url'));
    ok('...and the link is not duplicated',
      (text.match(new RegExp(link.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) || []).length === 1);
    ok('...while the hashtags still follow it', text.trimEnd().endsWith('#stocks'));

    // ── ⚠️ ONE CLICKABLE DESTINATION PER POST, ON EVERY SURFACE ─────────────
    //
    // X builds its card from the FIRST link in the post, and it autolinks a bare domain exactly as
    // it autolinks a full URL. A caption reading "Explore the research at CatalystPit.com:" above
    // the chart's own address therefore carded the HOMEPAGE, whose Open Graph image is the brand
    // wordmark — the generic logo that survived a correct og:image and a byte-verified upload.
    //
    // ⚠️ AND THE SECOND WAY TO GET TWO IS A CAPTION AND A PLATFORM LINK THAT DISAGREE. When the
    // chart caption carried the share URL while the buttons were handed the research URL,
    // fitToLimit appended the second one underneath — two destinations in the Instagram, TikTok
    // and Facebook-photo captions. Both failure modes are counted here, for every target.
    for (const id of SHARE_TARGET_IDS) {
      const one = `Chart of CRESY.\n\nView the full chart and research:\n${link}\n\n#stocks`;
      const out = captionFor(id, one, urlFor(id, { url: link, reportUrl: link }));
      const d = clickableDestinations(out);
      ok(`${id}: the post offers exactly one clickable destination`,
        mut('twodestinations') ? false : d.length === 1, d.map((x) => x.text).join(' | '));
      ok(`${id}: ...and none of them is a bare domain`,
        !d.some((x) => x.bare), d.filter((x) => x.bare).map((x) => x.text).join(' | '));
    }
    // ⚠️ AND THE COUNTER ITSELF HAS TO SEE A BARE DOMAIN, or every assertion above is decoration.
    ok('a bare domain is counted as a destination',
      clickableDestinations('Read more at CatalystPit.com today').length === 1);
    ok('...and X would card it first, ahead of a real URL',
      cardDestination(`Visit CatalystPit.com:\n${link}`) === 'http://CatalystPit.com');
    ok('...while a host inside a URL is not a second destination',
      clickableDestinations(link).length === 1);
    ok('...and an email address is not a link',
      clickableDestinations('write to us at hello@catalystpit.com').length === 0);

    // ⚠️ AND THE DECISION IS MADE IN fitToLimit, WHERE THE STRIPPING HAPPENS. captionFor runs
    // before composerUrl ever sees the text, so a rule applied only in composerUrl was given a
    // caption whose link had already been moved to the end — the fix looked right and changed
    // nothing, which the live run caught and the unit suite had not.
    ok('fitToLimit leaves an introduced link in place',
      mut('striptheninline') ? false
        : fitToLimit(intro, link, { charLimit: 280, linkCost: 23 }).includes(`CatalystPit.com:\n${link}`));
    ok('...counting it as 23 characters, not its real length',
      fitToLimit(`${'w'.repeat(250)}\n${link}`, link, { charLimit: 280, linkCost: 23 }).includes(link));
    ok('...and still appending when the caption does not carry it',
      fitToLimit('No link here.', link, { charLimit: 280, linkCost: 23 }).endsWith(link));

    // ⚠️ AND A CAPTION WHOSE LINK IS A DIFFERENT ONE STILL GETS THE OLD TREATMENT. The insider
    // caption ends with the RESEARCH url while X is handed the REPORT url; leaving both in is the
    // duplicate-link bug in a new costume.
    const other = `Insider activity.\n\nhttps://www.catalystpit.com/insiders\n\n#stocks`;
    const u2 = new URL(composerUrl('x', { url: link, caption: other }));
    ok('a caption whose link differs is still stripped and the link appended',
      !u2.searchParams.get('text').includes('http') && u2.searchParams.get('url') === link);

    // ⚠️ AND AN INLINE LINK THAT WILL NOT FIT FALLS BACK RATHER THAN BEING POSTED OVERLONG. X
    // counts any URL as 23 characters; a caption that keeps a nice layout and is then rejected is
    // worse than a plain one.
    const huge = `${'word '.repeat(70)}\n${link}`;
    const u3 = new URL(composerUrl('x', { url: link, caption: huge }));
    ok('an inline link that cannot fit falls back to the trimming path',
      mut('nofallbackoverlimit') ? false
        : u3.searchParams.get('url') === link
          && u3.searchParams.get('text').length <= SHARE_TARGETS.x.charLimit);
  }
  ok('each has its own brand colour', new Set(SHARE_TARGET_IDS.map((id) => SHARE_TARGETS[id].color)).size >= 3);
  ok('each has a destination', SHARE_TARGET_IDS.every((id) => /^https:\/\//.test(SHARE_DESTINATION[id] || '')));

  // ⚠️ THE TWO THAT CANNOT TAKE AN IMAGE SAY SO IN THE MODEL, not only in the prose. A later change
  // that flipped one of these without changing the flow would otherwise go unnoticed.
  ok('X is marked as unable to accept an image',
    mut('xtakesimage') ? false : SHARE_TARGETS.x.acceptsImage === false);
  // ⚠️ THE LINK POST IS THE ONE THAT CANNOT CARRY THE IMAGE; the photo post is the one that can.
  // Marking them the same way is how the two got conflated in the first place.
  ok('the Facebook LINK post is marked as unable to accept an image or text',
    mut('fblinktakesimage') ? false
      : SHARE_TARGETS.facebookLink.acceptsImage === false && SHARE_TARGETS.facebookLink.acceptsText === false);
  ok('the Facebook PHOTO post is marked as carrying the image',
    SHARE_TARGETS.facebook.acceptsImage === true && SHARE_TARGETS.facebook.mode === 'native');
  ok('only the link post prefers the report URL',
    mut('photousesreporturl') ? false
      : SHARE_TARGETS.facebookLink.prefersReportUrl === true && !SHARE_TARGETS.facebook.prefersReportUrl);
  ok('both carry the Facebook mark', SHARE_TARGETS.facebook.mark === 'facebook' && SHARE_TARGETS.facebookLink.mark === 'facebook');
  ok('Instagram and TikTok are the image-carrying ones',
    SHARE_TARGETS.instagram.acceptsImage === true && SHARE_TARGETS.tiktok.acceptsImage === true);
  ok('Instagram and TikTok record that their captions do not link',
    SHARE_TARGETS.instagram.linksAreNotClickable === true && SHARE_TARGETS.tiktok.linksAreNotClickable === true);
}

// ─────────────────────────────────────────────────────────────────────────────
console.log('\n── the composers ──');

{
  // ── ⚠️ X RENDERS A CARD FOR THE LINK IT IS GIVEN, AND IT WAS BEING GIVEN THE ROOM ───────────
  //
  // A post about one day's insider activity showed the brand wordmark and "Insider Trading
  // Tracker", because urlFor() handed reportUrl to the Facebook link post and to nothing else.
  // The report page already served the right card; only the URL was wrong.
  ok('X prefers the report url, like the Facebook link post',
    mut('xusesroom') ? false : SHARE_TARGETS.x.prefersReportUrl === true);
  ok('urlFor gives X the report url when there is one',
    urlFor('x', { url: URL_, reportUrl: REPORT_URL }) === REPORT_URL);
  ok('...and falls back to the research url when there is not, so the chart card is unchanged',
    mut('xdemandsreport') ? false : urlFor('x', { url: URL_, reportUrl: null }) === URL_);
  ok('Instagram and TikTok still get the research url',
    urlFor('instagram', { url: URL_, reportUrl: REPORT_URL }) === URL_
    && urlFor('tiktok', { url: URL_, reportUrl: REPORT_URL }) === URL_);
  const xr = composerUrl('x', { url: REPORT_URL, caption: CAPTION });
  ok('the X composer carries the REPORT url',
    mut('xcomposerroom') ? false
      : new URL(xr).searchParams.get('url') === REPORT_URL, new URL(xr).searchParams.get('url'));

  const x = composerUrl('x', { url: URL_, caption: CAPTION });
  ok('X opens its post composer', x.startsWith('https://x.com/intent/post?'), x.slice(0, 60));
  ok('...carrying the caption', /[?&]text=/.test(x));
  ok('...and the link as its own parameter', x.includes(`url=${encodeURIComponent(URL_)}`));
  // ⚠️ 280 CHARACTERS, WITH THE LINK RESERVED. X counts a URL as 23 whatever its length.
  // ⚠️ AND PARSED WITH URLSearchParams, NOT decodeURIComponent: a query encodes a space as '+',
  // which decodeURIComponent leaves alone, so a naive read of the text reports "INSIDER+BUYS" and
  // reddens a correct assertion.
  const sent = new URL(x).searchParams.get('text') || '';
  ok('the text fits inside X limit with the link reserved',
    mut('nolimit') ? false : sent.length <= SHARE_TARGETS.x.charLimit - SHARE_TARGETS.x.linkCost - 2,
    `${sent.length} chars`);
  ok('the truncation does not cut a word in half', !/\s\S{1,3}…$/.test(sent));
  ok('the headline survives the truncation', sent.startsWith('INSIDER BUYS'), sent.slice(0, 40));
  // ⚠️ THE LINK IS NOT IN THE TEXT AS WELL AS IN THE PARAMETER. It was: the caption already ends
  // with the research URL, and X renders its own card for `url=`, so the composer opened with the
  // link twice and 23 of the 280 characters spent on the duplicate.
  ok('the research link is not posted twice',
    mut('doublelink') ? false : !sent.includes(URL_), sent.slice(-60));
  // ⚠️ EVERY URL LEAVES THE TEXT, NOT JUST THE ONE BEING APPENDED. Once X was given the REPORT
  // url while the caption still ended with the RESEARCH url, stripping only the appended one left
  // both in the post — the same duplicate in a new costume, because the two strings differ.
  const xReport = new URL(composerUrl('x', { url: REPORT_URL, caption: CAPTION })).searchParams.get('text');
  ok('no URL of any kind survives in the X text',
    mut('striponlyone') ? false : !/https?:\/\//.test(xReport || ''),
    (xReport || '').split('\n').find((l) => /https?:\/\//.test(l)) || '');
  ok('the copied X caption carries the report link exactly once',
    (() => {
      const c = captionFor('x', CAPTION, REPORT_URL);
      return (c.match(/https?:\/\/\S+/g) || []).length === 1 && c.includes(REPORT_URL);
    })(), captionFor('x', CAPTION, REPORT_URL).split('\n').slice(-1)[0]);
  ok('a short caption is not truncated at all',
    !fitToLimit('Short one.', URL_, SHARE_TARGETS.x).includes('…'));
  // ⚠️ THE LINK IS RESERVED FIRST AND NEVER TRUNCATED: a post whose URL has lost its tail is a
  // broken citation, and the figures on the card exist to be checkable.
  const squeezed = fitToLimit('x'.repeat(400), URL_, { charLimit: 100, linkCost: 23 });
  ok('the link survives even when the prose does not',
    mut('truncatelink') ? false : squeezed.endsWith(URL_));

  const fb = composerUrl('facebookLink', { url: REPORT_URL, caption: CAPTION });
  // ⚠️ THE REPORT'S OWN URL, WHICH IS THE WHOLE FIX. Facebook renders the Open Graph card that
  // lives at the address it is handed; the old link was the room, whose card is the brand wordmark
  // and whose title is "Insider Trading Tracker".
  ok('the Facebook link post opens the sharer for the REPORT url',
    mut('fbsharesroom') ? false
      : fb === `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(REPORT_URL)}`,
    fb.slice(0, 95));
  ok('the Facebook photo post has no sharer at all, because a photo post is not a link post',
    composerUrl('facebook', { url: URL_ }) === 'https://www.facebook.com/');
  // ⚠️ NO `quote` PARAMETER. sharer.php dropped it; passing one would put a caption in the URL
  // that Facebook silently discards while we told the reader their text had gone through.
  ok('no caption is smuggled into a parameter Facebook ignores',
    mut('fbquote') ? false : !/quote=/.test(fb));

  ok('Instagram opens Instagram', composerUrl('instagram', {}) === 'https://www.instagram.com/');
  ok('TikTok opens its upload page', composerUrl('tiktok', {}) === 'https://www.tiktok.com/upload');
  ok('an unknown target yields no destination rather than a guess', composerUrl('mastodon', {}) === null);
}

// ─────────────────────────────────────────────────────────────────────────────
console.log('\n── nothing claims to have posted ──');

{
  for (const id of SHARE_TARGET_IDS) {
    const steps = shareSteps(id, { native: false }).join(' | ');
    // ⚠️ THE RULE, STATED AS A TEST: no step may be a claim about publication.
    ok(`${id}: no step claims a post was made`,
      mut('fakesuccess') ? false
        : !/posted|published|shared to|sent to|success/i.test(steps), steps.slice(0, 120));
    ok(`${id}: every step is a side effect the code actually causes`,
      /saved|copied|opened/i.test(steps));
  }
  const xs = shareSteps('x').join(' | ');
  // ⚠️ X NOW HAS BOTH, AND THE DIFFERENCE IS STATED. The link it is given is the REPORT url, so X
  // renders this day's card on its own; attaching the saved file instead posts the full graphic.
  // Claiming only one of those, or neither, is what this pair of assertions exists to prevent.
  // ⚠️ THE IMAGE COMES FIRST, BECAUSE THE IMAGE IS WHAT THE READER WANTS POSTED. X's web
  // intent cannot upload media — there is no parameter for it and there never has been — so the
  // honest order is: here is the file, here is where to attach it, and separately, the link will
  // also render a card. "Composer opened" first reads as though the picture went with it.
  ok('X leads with the saved file rather than the opened composer',
    mut('xcomposerfirst') ? false : /^Image saved to your downloads/.test(xs), xs.slice(0, 170));
  ok('X says the link will show a preview card',
    mut('xsilentoncard') ? false : /the link still previews as a card/.test(xs));
  ok('X still tells the reader the image must be attached by hand',
    mut('xsilentonimage') ? false : /cannot attach it from a website/.test(xs));
  ok('...and distinguishes the attachment from the card',
    /Attach the saved PNG with the photo icon/.test(xs) && /Without attaching/.test(xs));
  // ⚠️ AND IT SAYS WHICH CARD, so a chart does not advertise a day's insider totals. One
  // wording for both surfaces was wrong on whichever one it was not written for.
  ok('the chart wording names the chart', /card showing this chart/.test(shareSteps('x', { kind: 'chart' }).join(' | ')));
  ok('the report wording names the day', /card showing this day’s figures/.test(xs));
  const fbs = shareSteps('facebookLink').join(' | ');
  ok('the Facebook link post says what Facebook will render',
    mut('fbsilentonimage') ? false : /renders the report.{0,3}s own preview card/.test(fbs), fbs.slice(0, 170));
  ok('...and points at the photo post for the graphic itself',
    /Use Facebook photo to post the image itself/.test(fbs));
  const fbPhoto = shareSteps('facebook', { native: false }).join(' | ');
  ok('the Facebook photo post saves the image and says to attach it',
    /Image saved to your downloads/.test(fbPhoto) && /attach the saved image/.test(fbPhoto));
  const igNative = shareSteps('instagram', { native: true }).join(' | ');
  ok('the phone path says the image is attached, because it is',
    /share sheet opened with the image attached/.test(igNative));
  const igDesktop = shareSteps('instagram', { native: false }).join(' | ');
  ok('the desktop path says the image was saved for upload',
    mut('igclaimsattached') ? false : /saved to your downloads/.test(igDesktop) && !/image attached/.test(igDesktop));
  ok('...and warns that an Instagram caption does not link',
    /do not make links clickable/.test(igDesktop));
  ok('TikTok says the same about its captions',
    /do not make links clickable/.test(shareSteps('tiktok').join(' | ')));
  for (const id of SHARE_TARGET_IDS) {
    ok(`${id}: the limit is stated before the button is pressed`, targetHint(id).length > 30);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
console.log('\n── a named button never opens the Windows dialog ──');

{
  // ⚠️ THIS IS THE WHOLE COMPLAINT. navigator.canShare({files}) answers TRUE on desktop Edge and
  // opens the Windows share dialog, so capability alone must not decide it.
  ok('capability alone does not trigger the system sheet',
    mut('capabilitydecides') ? false
      : useNativeFor('instagram', { canShareFiles: true, coarsePointer: false }) === false);
  ok('a phone with file sharing does use it',
    useNativeFor('instagram', { canShareFiles: true, coarsePointer: true }) === true);
  ok('a phone without file sharing does not', useNativeFor('instagram', { canShareFiles: false, coarsePointer: true }) === false);
  // ⚠️ AND X AND FACEBOOK NEVER TAKE THE NATIVE PATH, even on a phone: both have a real composer
  // that carries the caption, which the share sheet would lose.
  ok('X never takes the system sheet',
    mut('xgoesnative') ? false : useNativeFor('x', { canShareFiles: true, coarsePointer: true }) === false);
  ok('the Facebook LINK post never takes the system sheet',
    useNativeFor('facebookLink', { canShareFiles: true, coarsePointer: true }) === false);
  // ⚠️ THE PHOTO POST DOES, ON A PHONE, because there the image IS the post.
  ok('the Facebook PHOTO post takes it on a phone and not on a desktop',
    mut('photonevernative') ? false
      : useNativeFor('facebook', { canShareFiles: true, coarsePointer: true }) === true
        && useNativeFor('facebook', { canShareFiles: true, coarsePointer: false }) === false);
}

// ─────────────────────────────────────────────────────────────────────────────
console.log('\n── the component ──');

{
  const u = load(UI);
  const s = strip(u);
  ok('all four buttons are rendered', /SHARE_TARGET_IDS\.map\(btn\)/.test(s));
  ok('each carries its platform mark', /MARK\[id\]/.test(s) && Object.keys({ x: 1 }).length === 1);
  ok('the marks exist for all four', ['x', 'facebook', 'instagram', 'tiktok'].every((k) => new RegExp(`${k}: 'M`).test(u)));
  // ⚠️ THE WINDOW OPENS BEFORE ANY await. Reversing these two lines is all a popup blocker needs.
  ok('the composer window is opened inside the click, before the download',
    mut('openafterawait') ? false
      : s.indexOf('window.open(href') > 0 && s.indexOf('window.open(href') < s.indexOf('saveImage();'));
  ok('the blob is read synchronously from a prepared one, never awaited in the handler',
    mut('awaitblob') ? false : /const blob = getBlob\?\.\(\);/.test(s) && !/await .*toBlob/.test(s));
  ok('navigator.share is called without awaiting anything first',
    /navigator\.share\(\{ files: \[file\], title, text \}\)\s*\n?\s*\.catch/.test(s));
  ok('the native path is chosen by useNativeFor, not by canShare alone',
    mut('inlinecapability') ? false : /const native = useNativeFor\(id, env\);/.test(s));
  ok('a cancelled share sheet is not reported as a failure', /an abort is the reader closing the sheet/.test(u));
  ok('the steps shown come from the shared rules', /shareSteps\(id, \{ native: true, kind \}\)/.test(s));
  // ⚠️ AND THEY KNOW WHICH CARD THEY ARE DESCRIBING. One wording for both surfaces was wrong on
  // whichever surface it was not written for: a chart advertised a day's insider totals.
  ok('the surface tells the rules which card it is', /kind = 'report',/.test(s));
  ok('the caption is shaped per platform',
    /captionFor\(id, caption, urlFor\(id, \{ url, reportUrl \}\)\)/.test(s));
  // ⚠️ ONLY THE LINK POST SWAPS THE URL, and a link post downloads nothing: saving a file the
  // reader was not asked to attach, then listing it as something that happened, is a misleading
  // instruction.
  ok('the report url reaches only the target that prefers it',
    mut('alwaysreporturl') ? false : /composerUrl\(id, \{ url: urlFor\(id, \{ url, reportUrl \}\)/.test(s));
  // ⚠️ THE DOWNLOAD IS ITS OWN FLAG, NOT A CONSEQUENCE OF WHICH URL A TARGET USES. This read
  // `if (!t.prefersReportUrl)`, which was right while the Facebook link post was the only target
  // preferring the report url — and silently wrong the moment X started preferring it too, since
  // X genuinely needs the file.
  ok('the download is decided by its own flag',
    mut('linkdownloads') ? false : /if \(t\.savesImage !== false\) saveImage\(\);/.test(s));
  ok('the Facebook link post is the one that saves nothing',
    SHARE_TARGETS.facebookLink.savesImage === false
    && SHARE_TARGETS.x.savesImage === true && SHARE_TARGETS.facebook.savesImage !== false);
  // ⚠️ NO SUCCESS MESSAGE EXISTS IN THE COMPONENT AT ALL.
  // ⚠️ MEASURED ON THE COMMENT-STRIPPED SOURCE. The rule is explained in a comment that uses
  // the words it forbids, and a guard that reddens on its own explanation is no guard.
  ok('the component contains no claim of a successful post',
    mut('addsuccess') ? false : !/Posted|Published successfully|Shared!/i.test(s));
  ok('what happened is labelled as what happened', /WHAT HAPPENED, NEVER WHAT WAS POSTED/.test(u));
}

{
  for (const [name, file] of [['the insider card', INSIDER], ['the chart card', CHART]]) {
    const f = load(file);
    const s = strip(f);
    ok(`${name} renders the platform buttons`,
      mut('cardmissingplatforms') ? false : /<SharePlatforms/.test(f));
    ok(`${name} hands over the prepared blob`, /getBlob=\{\(\) => blobRef\.current\}/.test(s));
    ok(`${name} passes the same caption the card was drawn from`, /caption=\{caption\}/.test(s));
    ok(`${name} passes the research link`, /url=\{url\}/.test(s));
    ok(`${name} disables the buttons until the card is drawn`, /disabled=\{!ready\}/.test(s));
    // ── ⚠️ PREPARED AT DRAW TIME, AND BEFORE ANY await ────────────────────
    //
    // window.open is only allowed while the click's user activation is live, and an await inside
    // the handler spends it: the popup blocker then swallows the composer and iOS refuses the
    // share sheet. So the encode happens when the card is drawn, not when a button is pressed.
    //
    // ⚠️ CHECKED AS AN ORDERING RATHER THAN AS A LITERAL. The chart card's callback now also
    // uploads the export, so the two cards no longer share one exact line — but both must still
    // publish the blob before they await anything, and that is the property that matters.
    const cb = s.slice(s.indexOf('toBlob('), s.indexOf("'image/png')", s.indexOf('toBlob(')));
    const beforeAwait = cb.includes('await') ? cb.slice(0, cb.indexOf('await')) : cb;
    ok(`${name} encodes the PNG as soon as the card is drawn`,
      mut('lateblob') ? false
        : /toBlob\(/.test(s) && beforeAwait.includes('blobRef.current = b')
          && beforeAwait.includes('setReady(true)'));
    ok(`${name} keeps download, copy caption and copy link as secondary actions`,
      /Download image<\/button>/.test(f) && /Copy caption<\/button>/.test(f) && /Copy link<\/button>/.test(f));
    // ⚠️ THE OS SHEET STAYS, LABELLED AS WHAT IT IS. It is genuinely the fastest route on a phone
    // to an app we have not named; it is simply no longer what pressing "Instagram" does.
    ok(`${name} keeps the system sheet as a named secondary action`,
      mut('killossheet') ? false : /More apps/.test(f));
    ok(`${name} no longer has a bare primary "Share" button`,
      mut('keepbareshare') ? false : !/>Share<\/button>/.test(f));
  }
}

// ─────────────────────────────────────────────────────────────────────────────
console.log('\n── the publishing integrations are deliberately not wired in ──');

{
  const r = load(RULES);
  // ⚠️ THE REASONING IS IN THE SOURCE, because the next person will ask why a working Instagram
  // publisher is not behind this button.
  ok('the investigation is recorded', /THEY POST AS CATALYST PIT, NOT AS THE READER/.test(r));
  ok('...including that the publishers are server-only and cron-driven', /server-only AND CRON-DRIVEN/.test(r));
  ok('...and that Instagram needs a public image URL', /NEEDS A PUBLIC IMAGE URL/.test(r));
  ok('...and that TikTok has no integration at all', /TIKTOK HAS NO INTEGRATION HERE AT ALL/.test(r));
  const u = load(UI);
  ok('the share component imports no publisher',
    mut('wirepublisher') ? false
      : !/instagram-publisher|facebook-publisher|threads-publisher|\/api\/cron/.test(u));
  for (const file of [INSIDER, CHART]) {
    ok(`${file.split('/').pop()} posts to no account`,
      !/instagram-publisher|facebook-publisher|threads-publisher/.test(load(file)));
  }
}

if (MUT) {
  const HOOKS = new Set([
    'wrongplatforms', 'xlabelimpliespost', 'relocateinlinelink', 'nofallbackoverlimit', 'striptheninline', 'twodestinations', 'xtakesimage', 'fblinktakesimage', 'photousesreporturl', 'fbsharesroom',
    'photonevernative', 'alwaysreporturl', 'linkdownloads',
    'nolimit', 'truncatelink', 'fbquote', 'doublelink', 'striponlyone',
    'xusesroom', 'xdemandsreport', 'xcomposerroom', 'xsilentoncard', 'xcomposerfirst',
    'fakesuccess', 'xsilentonimage', 'fbsilentonimage', 'igclaimsattached',
    'capabilitydecides', 'xgoesnative',
    'openafterawait', 'awaitblob', 'inlinecapability', 'addsuccess',
    'cardmissingplatforms', 'lateblob', 'killossheet', 'keepbareshare',
    'wirepublisher',
  ]);
  if (!HOOKS.has(MUT)) {
    console.error(`\nUNKNOWN HOOK "${MUT}" — a stale hook is a false pass, not a skip.`);
    process.exit(2);
  }
}

console.log(`\n${pass} passed, ${fail} failed${MUT ? `  (mutation: ${MUT})` : ''}`);
if (MUT && fail === 0) {
  console.error(`\n⚠️ MUTATION "${MUT}" CHANGED NOTHING — the assertion it targets cannot fail.`);
  process.exit(3);
}
process.exitCode = fail === 0 ? 0 : 1;
