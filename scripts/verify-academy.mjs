import assert from 'node:assert/strict';
import { VISUALS } from './academy/visuals.mjs';
import { fullVisuals } from './academy/long-visuals.mjs';
import { extendedGroups } from '../src/lib/academy/narration.mjs';
import { LESSONS, MODULES, ACADEMY_ROUTES, ACADEMY_DESCRIPTIONS, courseStats, getLesson, lessonPath,
  lessonVideoPath, lessonNeighbors, relatedLessons, moduleLessons, getPublishedVideo, normalizePublicVideo, videoScript } from '../src/lib/academy/catalog.mjs';
import { breadcrumbSchema, courseSchema, lessonSchema, videoSchema, jsonLd } from '../src/lib/academy/schema.mjs';
import { publicReaderContext,newsletterLink } from '../src/lib/seo/public-growth.mjs';
import { ACADEMY_TITLES } from '../src/lib/academy/routes.mjs';
import { INDEXABLE_ROUTES,canonical } from '../src/lib/seo.js';
import { ROOM_SUMMARY, llmsTxt, llmsFullTxt } from '../src/lib/llms-directory.mjs';
let checks=0;
function check(name, fn){try{fn();checks++;}catch(e){console.error(name);throw e;}}
const EXPECTED=['what-is-the-stock-market','how-the-stock-market-works','how-to-start-investing','what-is-day-trading','day-trading-vs-swing-trading','what-is-an-etf','what-are-dividends','what-is-market-capitalization','how-to-research-a-stock','how-to-use-a-stock-screener','what-is-insider-buying','how-to-track-congressional-stock-trades','what-is-institutional-ownership','what-is-a-stock-catalyst','how-to-read-candlestick-charts','what-is-rsi','what-are-moving-averages','what-is-the-pe-ratio','how-to-read-financial-statements','what-is-an-earnings-report'];
check('approved course order and all 20 topics',()=>assert.deepEqual(LESSONS.map(l=>l.slug),EXPECTED));
check('authored video visual parity',()=>{
 assert.deepEqual(Object.keys(VISUALS),EXPECTED);
 for(const l of LESSONS){assert.equal(VISUALS[l.slug].length,6);assert.ok(VISUALS[l.slug].every(v=>v.length===3&&v[0]&&v[1]&&v[2].length));assert.equal(fullVisuals(l).length,l.video.length);}
});
check('distinct titles',()=>{assert.equal(new Set(LESSONS.map(l=>l.title)).size,20);assert.deepEqual(Object.keys(ACADEMY_TITLES),EXPECTED);});
check('growth distribution for Academy and privacy guard',()=>{
 assert.equal(publicReaderContext('/learn').kind,'education');
 for(const l of LESSONS){const c=publicReaderContext(lessonPath(l));assert.equal(c.kind,'education');assert.equal(c.title,l.title);assert.ok(newsletterLink(c));if(!getPublishedVideo(l))assert.equal(publicReaderContext(lessonVideoPath(l)),null);}
 for(const p of ['/learn/unknown','/learn/what-is-rsi?private=1','/learn/%2e%2e/account','/learn/what-is-rsi/other'])assert.equal(publicReaderContext(p),null);
});
check('course depth',()=>{assert.equal(courseStats.lessons,20);assert.equal(courseStats.questions,60);assert.ok(courseStats.words>=20000);});
check('complete module grouping',()=>assert.deepEqual(MODULES.flatMap(m=>moduleLessons(m.id).map(l=>l.slug)),EXPECTED));
const routes = new Set(INDEXABLE_ROUTES.map(r=>r.path));
const workspaceLinks = new Set(['/charts','/compare','/watchlist','/portfolio']);
const short=llmsTxt(),full=llmsFullTxt();
for(const l of LESSONS){
 check(l.slug+' content',()=>{
  assert.equal(l.sections.length,5);
  assert.ok(l.sections.every(s=>s.length===3&&s.slice(1).every(p=>p.split(/\s+/).length>=23)));
  assert.equal(l.objectives.length,3);assert.equal(l.example.steps.length,3);
  assert.equal(l.practice.steps.length,3);assert.equal(l.quiz.length,3);
  assert.ok(l.quiz.every(q=>q.length===3&&q.every(Boolean)));
  assert.ok(l.readingWords>=950);
  assert.equal(l.deepDive.paragraphs.length,3);
  assert.equal(l.previewVideo.length,6);assert.equal(l.video.length,28);assert.ok(videoScript(l).split(/\s+/).length>=1200);
  assert.equal(l.opening, l.title + (/[.!?]$/.test(l.title)?'':'.') + ' Welcome to Catalyst Pit Academy.');
  assert.ok(videoScript(l).startsWith(l.opening+'\n\n'));
  assert.equal(videoScript(l).split('\n\n').length,29);
  assert.equal(extendedGroups(l).length,5);assert.deepEqual(extendedGroups(l).flat(),l.video.slice(6));
 });
 check(l.slug+' source authority',()=>{
  assert.ok(l.sourceLinks.length>=2);
  assert.equal(new Set(l.sourceLinks.map(s=>s.href)).size,l.sourceLinks.length);
  for(const s of l.sourceLinks){const u=new URL(s.href);assert.equal(u.protocol,'https:');
   assert.ok(['www.investor.gov','www.sec.gov','ethics.house.gov','www.senate.gov','www.fidelity.com'].includes(u.hostname),u.href);
   assert.ok(s.label.length>5);}
 });
 check(l.slug+' internal links',()=>{
  assert.equal(getLesson(l.slug),l);
  assert.ok(l.tools.length>=2);
  assert.ok(l.tools.every(([,p])=>routes.has(p)||workspaceLinks.has(p)), l.tools.map(t=>t[1]).join(','));
  assert.ok(relatedLessons(l).every(r=>r.slug!==l.slug&&getLesson(r.slug)===r));
  const {previous,next}=lessonNeighbors(l);
  assert.equal(previous?.number??null,l.number===1?null:l.number-1);
  assert.equal(next?.number??null,l.number===20?null:l.number+1);
 });
 check(l.slug+' discovery parity',()=>{
  const p=lessonPath(l),u=canonical(p);
  assert.ok(routes.has(p));assert.equal(ROOM_SUMMARY[p],l.summary);
  assert.ok(short.includes(u));assert.ok(full.includes(u));
  assert.equal(ACADEMY_DESCRIPTIONS[p],l.summary);
 });
 check(l.slug+' schema and honest video gate',()=>{
  const schema=lessonSchema(l,canonical);
  assert.deepEqual(schema['@type'],['Article','LearningResource']);
  assert.equal(schema.mainEntityOfPage,canonical(lessonPath(l)));
  assert.equal(schema.isAccessibleForFree,true);
  assert.deepEqual(schema.citation,l.sourceLinks.map(s=>s.href));
  const crumbs=breadcrumbSchema(canonical,l);
  assert.equal(crumbs.itemListElement.at(-1).item,canonical(lessonPath(l)));
  const video=getPublishedVideo(l);
  if(video){assert.ok(routes.has(lessonVideoPath(l)));assert.equal(videoSchema(l,canonical)['@type'],'VideoObject');}
  else {assert.ok(!routes.has(lessonVideoPath(l)));assert.equal(videoSchema(l,canonical),null);}
 });
}
check('exact sitemap and AI directory keys',()=>{
 assert.equal(new Set(INDEXABLE_ROUTES.map(r=>r.path)).size,INDEXABLE_ROUTES.length);
 assert.deepEqual([...Object.keys(ACADEMY_DESCRIPTIONS)].sort(),ACADEMY_ROUTES.map(r=>r.path).sort());
 assert.deepEqual([...Object.keys(ROOM_SUMMARY)].sort(),[...routes].sort());
 assert.equal(ACADEMY_ROUTES.filter(r=>!r.path.endsWith('/video')).length,21);
});
check('course structured data',()=>{
 const s=courseSchema(canonical);assert.equal(s.hasPart.length,20);assert.equal(s.isAccessibleForFree,true);
 assert.equal(s.provider.name,'CatalystPit');assert.ok(!('aggregateRating' in s));
 assert.equal(s.hasPart[0].url,canonical('/learn/what-is-the-stock-market'));
 assert.equal(JSON.parse(jsonLd({test:'</script>'})).test,'</script>');assert.ok(!jsonLd({test:'</script>'}).includes('</script>'));
});
check('invalid lookup',()=>{assert.equal(getLesson('not-a-lesson'),null);assert.equal(getLesson('../stocks'),null);});
check('video publication contract',()=>{
 const fixture={verifiedPublic:true,verifiedTranscript:true,youtubeId:'aBcD_ef-Gh1',uploadDate:'2026-12-24',durationSeconds:132,thumbnailUrl:'https://i.ytimg.com/vi/aBcD_ef-Gh1/hqdefault.jpg'};
 assert.equal(normalizePublicVideo(fixture).watchUrl,'https://www.youtube.com/watch?v=aBcD_ef-Gh1');
 assert.equal(normalizePublicVideo({...fixture,verifiedPublic:false}),null);
 assert.equal(normalizePublicVideo({...fixture,verifiedTranscript:false}),null);
 assert.equal(normalizePublicVideo({...fixture,youtubeId:'fake'}),null);
 assert.equal(normalizePublicVideo({...fixture,thumbnailUrl:'https://unverified.test/img.jpg'}),null);
 assert.equal(normalizePublicVideo({...fixture,durationSeconds:0}),null);
 assert.equal(normalizePublicVideo({...fixture,uploadDate:'not-a-date'}),null);
});
console.log('Academy: '+checks+' checks passed across '+LESSONS.length+' lessons, '+courseStats.words+' editorial words and '+courseStats.questions+' knowledge checks.');
