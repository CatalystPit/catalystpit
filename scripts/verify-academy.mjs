import {adsAllowedOnPath} from '../src/lib/adsense.mjs';
import {GLOSSARY} from '../src/lib/academy/glossary.mjs';
import {EXAM_QUESTIONS,EXAM_CASES,CASE_SOLUTIONS,PROJECT_PAGES,scoreKnowledge} from '../src/lib/academy/assessments.mjs';
import assert from 'node:assert/strict';
import {GET as researchSitemap} from '../src/app/sitemap-research.xml/route.js';
import {robotsRules} from '../src/app/robots.txt/route.js';
import { VISUALS } from './academy/visuals.mjs';
import { fullVisuals } from './academy/long-visuals.mjs';
import { extendedGroups } from '../src/lib/academy/narration.mjs';
import { LESSONS, MODULES, ACADEMY_ROUTES, ACADEMY_DESCRIPTIONS, CONTENT_UPDATED, courseStats, getLesson, lessonPath,
  lessonVideoPath, lessonNeighbors, lessonActionLinks, relatedLessons, moduleLessons, getPublishedVideo, normalizePublicVideo, videoScript } from '../src/lib/academy/catalog.mjs';
import { breadcrumbSchema, courseSchema, lessonSchema, videoSchema, assessmentSchema, jsonLd } from '../src/lib/academy/schema.mjs';
import { publicReaderContext,newsletterLink } from '../src/lib/seo/public-growth.mjs';
import { LESSON_ANSWERS } from '../src/lib/academy/answers.mjs';
import { ACADEMY_TITLES, ASSESSMENT_ROUTES } from '../src/lib/academy/routes.mjs';
import { INDEXABLE_ROUTES,canonical } from '../src/lib/seo.js';
import { ROOM_SUMMARY, llmsTxt, llmsFullTxt } from '../src/lib/llms-directory.mjs';
let checks=0;
function check(name, fn){try{fn();checks++;}catch(e){console.error(name);throw e;}}
const EXPECTED=['what-is-the-stock-market','how-the-stock-market-works','how-to-start-investing','what-is-day-trading','day-trading-vs-swing-trading','what-is-an-etf','what-are-dividends','what-is-market-capitalization','how-to-research-a-stock','how-to-use-a-stock-screener','how-to-read-financial-statements','stock-valuation-and-fundamental-analysis','earnings-reports-and-stock-catalysts','insider-trading-and-insider-buying-analysis','congressional-stock-trading-analysis','institutional-ownership-analysis','technical-analysis-masterclass','economics-and-financial-markets','portfolio-construction-and-risk-management','options-short-selling-and-leverage'];
check('approved course order and all 20 topics',()=>assert.deepEqual(LESSONS.map(l=>l.slug),EXPECTED));
check('legacy renderer parity plus separately authored revised chapters',()=>{
 for(const l of LESSONS.filter(l=>!l.revised)){assert.equal(VISUALS[l.slug].length,6);assert.ok(VISUALS[l.slug].every(v=>v.length===3&&v[0]&&v[1]&&v[2].length));assert.equal(fullVisuals(l).length,l.video.length);}
 for(const l of LESSONS.filter(l=>l.revised)){assert.ok(l.chapters.length>=4);assert.ok(l.chapters.every(c=>c.title&&c.topics.length>=2&&c.topics.every(t=>t.title&&t.speech.length>100&&t.visual.length>=2)));assert.ok(l.exercise.prompt.speech&&l.exercise.solution.speech);}
});
check('distinct titles',()=>{assert.equal(new Set(LESSONS.map(l=>l.title)).size,20);assert.deepEqual(Object.keys(ACADEMY_TITLES),EXPECTED);});
check('growth distribution for Academy and privacy guard',()=>{
 assert.equal(publicReaderContext('/learn').kind,'education');
 for(const l of LESSONS){const c=publicReaderContext(lessonPath(l));assert.equal(c.kind,'education');assert.equal(c.title,l.title);assert.ok(newsletterLink(c));if(getPublishedVideo(l)?.visibility!=='public')assert.equal(publicReaderContext(lessonVideoPath(l)),null);}
 for(const p of ['/learn/unknown','/learn/what-is-rsi?private=1','/learn/%2e%2e/account','/learn/what-is-rsi/other'])assert.equal(publicReaderContext(p),null);
});
check('course depth',()=>{assert.equal(courseStats.lessons,20);assert.equal(GLOSSARY.length,20);assert.ok(GLOSSARY.every(g=>g.length>=3&&g.every(t=>t.length===2&&t.every(Boolean))));assert.equal(courseStats.questions,60);assert.ok(courseStats.words>=42000);});
check('complete module grouping',()=>assert.deepEqual(MODULES.flatMap(m=>moduleLessons(m.id).map(l=>l.slug)),EXPECTED));
const routes = new Set(INDEXABLE_ROUTES.map(r=>r.path));
const workspaceLinks = new Set(['/charts','/compare','/watchlist','/portfolio']);
const short=llmsTxt(),full=llmsFullTxt();
for(const l of LESSONS){
 check(l.slug+' content',()=>{
  assert.equal(l.quiz.length,3);assert.ok(l.quiz.every(q=>q.length===3&&q.every(Boolean)));assert.ok(l.objectives.length>=3);assert.ok(l.readingWords>=950);if(l.revised){assert.ok(l.readingWords>=3000);assert.ok(l.exercise.prompt.visual.length&&l.exercise.solution.visual.length);return;}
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
   assert.ok(['www.investor.gov','www.sec.gov','ethics.house.gov','www.senate.gov','www.fidelity.com','pages.stern.nyu.edu','www.apple.com','www.ethics.senate.gov','disclosures-clerk.house.gov','www.bls.gov','www.federalreserve.gov','home.treasury.gov','www.bea.gov','www.theocc.com','www.optionseducation.org'].includes(u.hostname),u.href);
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
  assert.equal(schema.abstract,l.answer);assert.ok(l.answer.split(/\s+/).length>=30);
  assert.deepEqual(schema.citation,l.sourceLinks.map(s=>s.href));
  const crumbs=breadcrumbSchema(canonical,l);
  assert.equal(crumbs.itemListElement.at(-1).item,canonical(lessonPath(l)));
  const video=getPublishedVideo(l);
  if(video?.visibility==='public'){assert.ok(routes.has(lessonVideoPath(l)));assert.equal(videoSchema(l,canonical)['@type'],'VideoObject');assert.ok(!('transcript' in videoSchema(l,canonical)));}
  else {assert.ok(!routes.has(lessonVideoPath(l)));assert.equal(videoSchema(l,canonical),null);}
 });
}
check('exact sitemap and AI directory keys',()=>{
 assert.equal(new Set(INDEXABLE_ROUTES.map(r=>r.path)).size,INDEXABLE_ROUTES.length);
 assert.deepEqual([...Object.keys(ACADEMY_DESCRIPTIONS)].sort(),ACADEMY_ROUTES.map(r=>r.path).sort());
 assert.deepEqual([...Object.keys(ROOM_SUMMARY)].sort(),[...routes].sort());
 assert.equal(ACADEMY_ROUTES.filter(r=>!r.path.endsWith('/video')).length,23);
});
check('no site ads interrupt any Academy learning route',()=>{
 for(const r of ACADEMY_ROUTES)assert.equal(adsAllowedOnPath(r.path),false,r.path);
 for(const p of ['/','/screener','/ticker/AAPL','/learning'])assert.equal(adsAllowedOnPath(p),true,p);
});
check('below-video navigation resolves both edges and every ordered lesson',()=>{
 for(let i=0;i<LESSONS.length;i++){
   const l=LESSONS[i],links=lessonActionLinks(l);
   assert.deepEqual(links.previous,i===0?{href:'/learn',label:'Back to curriculum'}:{href:lessonPath(LESSONS[i-1]),label:'Previous lesson: '+LESSONS[i-1].title});
   assert.deepEqual(links.next,i===LESSONS.length-1?{href:'/learn/final-exam',label:'Next: Final examination'}:{href:lessonPath(LESSONS[i+1]),label:'Next lesson: '+LESSONS[i+1].title});
   assert.ok(routes.has(links.previous.href));assert.ok(routes.has(links.next.href));
   if(i>0)assert.equal(lessonActionLinks(LESSONS[i-1]).next.href,lessonPath(l));
 }
});
check('course structured data',()=>{
 const s=courseSchema(canonical);assert.equal(s.hasPart.length,22);assert.deepEqual(s.hasPart.map(p=>p.url),[...LESSONS.map(l=>canonical(lessonPath(l))),...Object.keys(ASSESSMENT_ROUTES).map(canonical)]);
 for(const part of s.hasPart){assert.equal(part.isAccessibleForFree,true);assert.ok(part['@id']);}assert.equal(s.isAccessibleForFree,true);
 assert.equal(s.provider.name,'CatalystPit');assert.ok(!('aggregateRating' in s));
 assert.equal(s.hasPart[0].url,canonical('/learn/what-is-the-stock-market'));
 assert.equal(JSON.parse(jsonLd({test:'</script>'})).test,'</script>');assert.ok(!jsonLd({test:'</script>'}).includes('</script>'));
});
check('answer-first coverage',()=>{assert.deepEqual(Object.keys(LESSON_ANSWERS),EXPECTED);assert.equal(new Set(Object.values(LESSON_ANSWERS)).size,20);for(const l of LESSONS)assert.equal(l.answer,LESSON_ANSWERS[l.slug]);assert.ok(short.includes('Catalyst Pit Academy (no login)'));assert.ok(full.includes('Catalyst Pit Academy (no login)'));});
check('assessment schema linkage',()=>{for(const [path,info] of Object.entries(ASSESSMENT_ROUTES)){const [s,b]=assessmentSchema(path,info,canonical);assert.equal(s.isAccessibleForFree,true);assert.equal(s['@id'],courseSchema(canonical).hasPart.find(p=>p.url===canonical(path))['@id']);assert.equal(b.itemListElement.at(-1).item,canonical(path));}});
check('actual research sitemap and public crawler policy',()=>{
 const rules=robotsRules.rules.find(r=>r.userAgent==='*');
 assert.ok(rules.allow.includes('/'));for(const {path} of ACADEMY_ROUTES)assert.ok(!rules.disallow.some(p=>path.startsWith(p)),path);
 for(const path of ['/account','/watchlist','/portfolio','/admin','/api/'])assert.ok(rules.disallow.includes(path),path);
});
const sitemapResponse=researchSitemap(),sitemapText=await sitemapResponse.text();
check('served research sitemap contains every public Academy URL once',()=>{
 assert.equal(sitemapResponse.status,200);
 const urls=[...sitemapText.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m=>m[1]);
 for(const {path} of ACADEMY_ROUTES){const url=canonical(path);assert.equal(urls.filter(u=>u===url).length,1,url);if(!path.endsWith('/video'))assert.ok(sitemapText.includes('<loc>'+url+'</loc><lastmod>'+CONTENT_UPDATED+'</lastmod>'),path);}
 assert.deepEqual(urls.filter(u=>u.includes('/learn')).sort(),ACADEMY_ROUTES.map(r=>canonical(r.path)).sort());
});
check('invalid lookup',()=>{assert.equal(getLesson('not-a-lesson'),null);assert.equal(getLesson('../stocks'),null);});
check('video publication contract',()=>{
 const fixture={verifiedChannelMetadata:true,verifiedAnonymousPlayer:true,visibility:'unlisted',youtubeId:'aBcD_ef-Gh1',uploadDate:'2026-12-26',durationSeconds:132,thumbnailUrl:'https://i.ytimg.com/vi/aBcD_ef-Gh1/maxresdefault.jpg',expectedSourceSha256:'a'.repeat(64)};
 assert.equal(normalizePublicVideo(fixture).watchUrl,'https://www.youtube.com/watch?v=aBcD_ef-Gh1');
 for(const bad of [{verifiedChannelMetadata:false},{verifiedAnonymousPlayer:false},{visibility:'private'},{youtubeId:'fake'},{thumbnailUrl:'https://unverified.test/img.jpg'},{durationSeconds:0},{uploadDate:'not-a-date'},{expectedSourceSha256:'bad'}])assert.equal(normalizePublicVideo({...fixture,...bad}),null);
 assert.equal(normalizePublicVideo(fixture).verifiedTranscript,false);
});
check('all 20 unique owner uploads, final media duration and lesson number',()=>{
 assert.equal(new Set(LESSONS.map(l=>getPublishedVideo(l)?.youtubeId)).size,20);
 for(const l of LESSONS){const v=getPublishedVideo(l);assert.ok(v);assert.equal(Number(v.channelTitle.match(/Lesson (\d+)$/)[1]),l.number);assert.equal(v.durationSeconds,l.media.durationSeconds);assert.equal(v.verifiedAnonymousPlayer,true);assert.ok(Math.abs(v.channelDurationSeconds-v.durationSeconds)<=1);assert.equal(v.expectedSourceSha256,l.media.sha256);}
 assert.deepEqual(LESSONS.filter(l=>getPublishedVideo(l).visibility==='public').map(l=>l.number),[1,2]);
});
check('assessment routes, scoring and reader discovery',()=>{
 for(const p of ['/learn/final-exam','/learn/research-project']){assert.ok(routes.has(p));assert.ok(short.includes(canonical(p)));assert.ok(full.includes(canonical(p)));assert.equal(publicReaderContext(p).kind,'education');}
 assert.equal(EXAM_QUESTIONS.length,20);assert.equal(scoreKnowledge({}),0);assert.equal(scoreKnowledge(Object.fromEntries(EXAM_QUESTIONS.map(q=>[q.number,q.answer]))),40);
 assert.equal(EXAM_CASES.length,4);assert.equal(CASE_SOLUTIONS.length,7);assert.equal(PROJECT_PAGES.length,4);
});
console.log('Academy: '+checks+' checks passed across '+LESSONS.length+' lessons, '+courseStats.words+' editorial words and '+courseStats.questions+' knowledge checks.');
