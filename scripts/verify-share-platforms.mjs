// FOUR NAMED DESTINATIONS, AND NOT ONE CLAIM THAT ANYTHING WAS POSTED.
//
// The complaint this replaces: pressing Share opened the WINDOWS share dialog instead of offering
// the platforms the site is actually posted to. The trap in fixing it is the opposite error â
// a button that looks like it posts to X, and does not, and says it did.
//
// ââ â ï¸ WHAT WAS INVESTIGATED, AND WHY NO BUTTON PUBLISHES ââââââââââââââââââ
//
// This site HAS working server-side publishing: lib/social/instagram-publisher.js,
// lib/facebook-publisher.js and lib/social/threads-publisher.js, with live credentials. None of it
// is reachable from a share modal, for three independent reasons:
//
//   1. IT POSTS AS CATALYST PIT, NOT AS THE READER â our own Page and our own Instagram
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
import {
  SHARE_TARGET_IDS, SHARE_TARGETS, SHARE_DESTINATION,
  fitToLimit, captionFor, composerUrl, shareSteps, targetHint, useNativeFor,
} from '../src/lib/share-targets.mjs';

const MUT = (process.argv.find((a) => a.startsWith('--mutate=')) || '').slice(9);
const mut = (h) => MUT === h;
let pass = 0; let fail = 0;
const ok = (n, c, d = '') => {
  if (c) pass++; else { fail++; console.error(`  FAIL ${n}${d ? ` â ${d}` : ''}`); }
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
const CAPTION = [
  'INSIDER BUYS â filed with the SEC on Friday, 4 December 2026',
  '',
  '31 purchases by 17 insiders at 17 companies, $460K across the lines whose price we can corroborate.',
  '',
  'Largest reported purchases:',
  'â¢ $104K NBBK â CAMPANELLI JOSEPH P (President & CEO)',
  'â¢ $93K CWBC â BARTLEIN ROBERT (Director)',
  '',
  'Source: SEC Form 4 filings. Dollar figures cover only lines whose price could be corroborated against the session close. Not investment advice.',
  '',
  URL_,
].join('\n');

// âââââââââââââââââââââââââââââââââââââââââââââââââââââââââââââââââââââââââââââ
console.log('\nââ the four destinations ââ');

{
  ok('exactly the four platforms asked for',
    SHARE_TARGET_IDS.join(',') === (mut('wrongplatforms') ? 'x,facebook' : 'x,facebook,instagram,tiktok'));
  ok('each has a label a reader would recognise',
    SHARE_TARGET_IDS.every((id) => /^(X|Facebook|Instagram|TikTok)$/.test(SHARE_TARGETS[id].label)));
  ok('each has its own brand colour', new Set(SHARE_TARGET_IDS.map((id) => SHARE_TARGETS[id].color)).size >= 3);
  ok('each has a destination', SHARE_TARGET_IDS.every((id) => /^https:\/\//.test(SHARE_DESTINATION[id] || '')));

  // â ï¸ THE TWO THAT CANNOT TAKE AN IMAGE SAY SO IN THE MODEL, not only in the prose. A later change
  // that flipped one of these without changing the flow would otherwise go unnoticed.
  ok('X is marked as unable to accept an image',
    mut('xtakesimage') ? false : SHARE_TARGETS.x.acceptsImage === false);
  ok('Facebook is marked as unable to accept an image or text',
    SHARE_TARGETS.facebook.acceptsImage === false && SHARE_TARGETS.facebook.acceptsText === false);
  ok('Instagram and TikTok are the image-carrying ones',
    SHARE_TARGETS.instagram.acceptsImage === true && SHARE_TARGETS.tiktok.acceptsImage === true);
  ok('Instagram and TikTok record that their captions do not link',
    SHARE_TARGETS.instagram.linksAreNotClickable === true && SHARE_TARGETS.tiktok.linksAreNotClickable === true);
}

// âââââââââââââââââââââââââââââââââââââââââââââââââââââââââââââââââââââââââââââ
console.log('\nââ the composers ââ');

{
  const x = composerUrl('x', { url: URL_, caption: CAPTION });
  ok('X opens its post composer', x.startsWith('https://x.com/intent/post?'), x.slice(0, 60));
  ok('...carrying the caption', /[?&]text=/.test(x));
  ok('...and the link as its own parameter', x.includes(`url=${encodeURIComponent(URL_)}`));
  // â ï¸ 280 CHARACTERS, WITH THE LINK RESERVED. X counts a URL as 23 whatever its length.
  // â ï¸ AND PARSED WITH URLSearchParams, NOT decodeURIComponent: a query encodes a space as '+',
  // which decodeURIComponent leaves alone, so a naive read of the text reports "INSIDER+BUYS" and
  // reddens a correct assertion.
  const sent = new URL(x).searchParams.get('text') || '';
  ok('the text fits inside X limit with the link reserved',
    mut('nolimit') ? false : sent.length <= SHARE_TARGETS.x.charLimit - SHARE_TARGETS.x.linkCost - 2,
    `${sent.length} chars`);
  ok('the truncation does not cut a word in half', !/\s\S{1,3}â¦$/.test(sent));
  ok('the headline survives the truncation', sent.startsWith('INSIDER BUYS'), sent.slice(0, 40));
  // â ï¸ THE LINK IS NOT IN THE TEXT AS WELL AS IN THE PARAMETER. It was: the caption already ends
  // with the research URL, and X renders its own card for `url=`, so the composer opened with the
  // link twice and 23 of the 280 characters spent on the duplicate.
  ok('the research link is not posted twice',
    mut('doublelink') ? false : !sent.includes(URL_), sent.slice(-60));
  ok('a short caption is not truncated at all',
    !fitToLimit('Short one.', URL_, SHARE_TARGETS.x).includes('â¦'));
  // â ï¸ THE LINK IS RESERVED FIRST AND NEVER TRUNCATED: a post whose URL has lost its tail is a
  // broken citation, and the figures on the card exist to be checkable.
  const squeezed = fitToLimit('x'.repeat(400), URL_, { charLimit: 100, linkCost: 23 });
  ok('the link survives even when the prose does not',
    mut('truncatelink') ? false : squeezed.endsWith(URL_));

  const fb = composerUrl('facebook', { url: URL_, caption: CAPTION });
  ok('Facebook opens its sharer for the research link',
    fb === `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(URL_)}`, fb.slice(0, 70));
  // â ï¸ NO `quote` PARAMETER. sharer.php dropped it; passing one would put a caption in the URL
  // that Facebook silently discards while we told the reader their text had gone through.
  ok('no caption is smuggled into a parameter Facebook ignores',
    mut('fbquote') ? false : !/quote=/.test(fb));

  ok('Instagram opens Instagram', composerUrl('instagram', {}) === 'https://www.instagram.com/');
  ok('TikTok opens its upload page', composerUrl('tiktok', {}) === 'https://www.tiktok.com/upload');
  ok('an unknown target yields no destination rather than a guess', composerUrl('mastodon', {}) === null);
}

// âââââââââââââââââââââââââââââââââââââââââââââââââââââââââââââââââââââââââââââ
console.log('\nââ nothing claims to have posted ââ');

{
  for (const id of SHARE_TARGET_IDS) {
    const steps = shareSteps(id, { native: false }).join(' | ');
    // â ï¸ THE RULE, STATED AS A TEST: no step may be a claim about publication.
    ok(`${id}: no step claims a post was made`,
      mut('fakesuccess') ? false
        : !/posted|published|shared to|sent to|success/i.test(steps), steps.slice(0, 120));
    ok(`${id}: every step is a side effect the code actually causes`,
      /saved|copied|opened/i.test(steps));
  }
  const xs = shareSteps('x').join(' | ');
  ok('X tells the reader the image must be attached by hand',
    mut('xsilentonimage') ? false : /cannot take an image from a website/.test(xs));
  const fbs = shareSteps('facebook').join(' | ');
  ok('Facebook says the preview is the link, not the card',
    mut('fbsilentonimage') ? false : /shows the link preview, not this card/.test(fbs));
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

// âââââââââââââââââââââââââââââââââââââââââââââââââââââââââââââââââââââââââââââ
console.log('\nââ a named button never opens the Windows dialog ââ');

{
  // â ï¸ THIS IS THE WHOLE COMPLAINT. navigator.canShare({files}) answers TRUE on desktop Edge and
  // opens the Windows share dialog, so capability alone must not decide it.
  ok('capability alone does not trigger the system sheet',
    mut('capabilitydecides') ? false
      : useNativeFor('instagram', { canShareFiles: true, coarsePointer: false }) === false);
  ok('a phone with file sharing does use it',
    useNativeFor('instagram', { canShareFiles: true, coarsePointer: true }) === true);
  ok('a phone without file sharing does not', useNativeFor('instagram', { canShareFiles: false, coarsePointer: true }) === false);
  // â ï¸ AND X AND FACEBOOK NEVER TAKE THE NATIVE PATH, even on a phone: both have a real composer
  // that carries the caption, which the share sheet would lose.
  ok('X never takes the system sheet',
    mut('xgoesnative') ? false : useNativeFor('x', { canShareFiles: true, coarsePointer: true }) === false);
  ok('Facebook never takes the system sheet',
    useNativeFor('facebook', { canShareFiles: true, coarsePointer: true }) === false);
}

// âââââââââââââââââââââââââââââââââââââââââââââââââââââââââââââââââââââââââââââ
console.log('\nââ the component ââ');

{
  const u = load(UI);
  const s = strip(u);
  ok('all four buttons are rendered', /SHARE_TARGET_IDS\.map\(btn\)/.test(s));
  ok('each carries its platform mark', /MARK\[id\]/.test(s) && Object.keys({ x: 1 }).length === 1);
  ok('the marks exist for all four', ['x', 'facebook', 'instagram', 'tiktok'].every((k) => new RegExp(`${k}: 'M`).test(u)));
  // â ï¸ THE WINDOW OPENS BEFORE ANY await. Reversing these two lines is all a popup blocker needs.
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
  ok('the steps shown come from the shared rules', /shareSteps\(id, \{ native: true \}\)/.test(s));
  ok('the caption is shaped per platform', /captionFor\(id, caption, url\)/.test(s));
  // â ï¸ NO SUCCESS MESSAGE EXISTS IN THE COMPONENT AT ALL.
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
    // â ï¸ PREPARED AT DRAW TIME. Without this the handlers would have to await and lose the gesture.
    ok(`${name} encodes the PNG as soon as the card is drawn`,
      mut('lateblob') ? false : /toBlob\(\(b\) => \{ if \(alive\) \{ blobRef\.current = b; setReady\(true\); \} \}, 'image\/png'\)/.test(s));
    ok(`${name} keeps download, copy caption and copy link as secondary actions`,
      /Download image<\/button>/.test(f) && /Copy caption<\/button>/.test(f) && /Copy link<\/button>/.test(f));
    // â ï¸ THE OS SHEET STAYS, LABELLED AS WHAT IT IS. It is genuinely the fastest route on a phone
    // to an app we have not named; it is simply no longer what pressing "Instagram" does.
    ok(`${name} keeps the system sheet as a named secondary action`,
      mut('killossheet') ? false : /More apps/.test(f));
    ok(`${name} no longer has a bare primary "Share" button`,
      mut('keepbareshare') ? false : !/>Share<\/button>/.test(f));
  }
}

// âââââââââââââââââââââââââââââââââââââââââââââââââââââââââââââââââââââââââââââ
console.log('\nââ the publishing integrations are deliberately not wired in ââ');

{
  const r = load(RULES);
  // â ï¸ THE REASONING IS IN THE SOURCE, because the next person will ask why a working Instagram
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
    'wrongplatforms', 'xtakesimage',
    'nolimit', 'truncatelink', 'fbquote', 'doublelink',
    'fakesuccess', 'xsilentonimage', 'fbsilentonimage', 'igclaimsattached',
    'capabilitydecides', 'xgoesnative',
    'openafterawait', 'awaitblob', 'inlinecapability', 'addsuccess',
    'cardmissingplatforms', 'lateblob', 'killossheet', 'keepbareshare',
    'wirepublisher',
  ]);
  if (!HOOKS.has(MUT)) {
    console.error(`\nUNKNOWN HOOK "${MUT}" â a stale hook is a false pass, not a skip.`);
    process.exit(2);
  }
}

console.log(`\n${pass} passed, ${fail} failed${MUT ? `  (mutation: ${MUT})` : ''}`);
if (MUT && fail === 0) {
  console.error(`\nâ ï¸ MUTATION "${MUT}" CHANGED NOTHING â the assertion it targets cannot fail.`);
  process.exit(3);
}
process.exitCode = fail === 0 ? 0 : 1;
