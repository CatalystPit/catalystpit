import { PART_01 } from './lessons-01.mjs';
import { PART_02 } from './lessons-02.mjs';
import { SOURCES } from './sources.mjs';
import { DEEP_DIVES } from './deep-dives.mjs';
import { extendedNarration } from './narration.mjs';
import { REVISED_LESSONS } from './revised-lessons.mjs';
import { FINAL_MEDIA } from './final-media.mjs';
import { LESSON_ANSWERS } from './answers.mjs';
import {ACADEMY_TITLE,ACADEMY_TITLES,ACADEMY_ROUTES,ASSESSMENT_ROUTES,PUBLIC_VIDEOS,normalizePublicVideo,academyVideoForSlug,academyPublicVideoForSlug,academyLessonPath,academyWatchPath} from './routes.mjs';
export {ACADEMY_TITLE,ACADEMY_ROUTES,ASSESSMENT_ROUTES,PUBLIC_VIDEOS,normalizePublicVideo,FINAL_MEDIA};
export const ACADEMY_SUMMARY = 'Free 20-lesson stock market and financial research course, from market foundations through financial statements, valuation, ownership disclosures, technical analysis, portfolio risk and derivatives. Includes practice, a final exam and a research capstone.';
export const CONTENT_UPDATED = '2026-12-26';
export const MODULES = [
  {id:'foundations',title:'Market and investing foundations',description:'Understand ownership, market mechanisms, and informed investing.'},
  {id:'trading',title:'Trading mechanics and risk',description:'Compare trading horizons, execution, liquidity, costs, and limitations.'},
  {id:'products',title:'Securities and equity value',description:'Analyze ETFs, dividends and market capitalization.'},
  {id:'research',title:'Research tools and evidence',description:'Turn a broad question into an auditable research dossier.'},
  {id:'fundamentals',title:'Financial statements, valuation and catalysts',description:'Reconcile financial reports, build valuation ranges and interpret earnings and events.'},
  {id:'disclosures',title:'Insider, congressional and institutional disclosures',description:'Reconstruct dated facts from original filings and assess their limitations.'},
  {id:'technical',title:'Technical analysis and financial markets',description:'Measure price behavior, economic conditions, monetary policy and valuation sensitivity.'},
  {id:'risk',title:'Portfolio construction and advanced instruments',description:'Evaluate portfolio exposures, risk, options, short sales and leverage.'},
];
export const lessonOpening = title => title + (/[.!?]$/.test(title) ? '' : '.') + ' Welcome to Catalyst Pit Academy.';
const wordCount = text => text.trim().split(/\s+/).filter(Boolean).length;
const legacy = [...PART_01,...PART_02].slice(0,10);
export const LESSONS = [...legacy,...REVISED_LESSONS].map((lesson,i) => {
  if(!Object.hasOwn(ACADEMY_TITLES,lesson.slug))throw new Error('Missing Academy route title: '+lesson.slug);
  const answer=LESSON_ANSWERS[lesson.slug];
  if(!answer)throw new Error('Missing Academy answer: '+lesson.slug);
  const base={...lesson,title:ACADEMY_TITLES[lesson.slug],answer,number:i+1,media:FINAL_MEDIA[lesson.slug]};
  if(!base.media||base.media.number!==base.number)throw new Error('Final media mismatch: '+lesson.slug);
  if(lesson.revised){
    const readingWords=wordCount([lesson.summary,...lesson.objectives,...lesson.chapters.flatMap(c=>c.topics.flatMap(t=>[t.title,...t.visual,t.speech])),lesson.exercise.prompt.speech,lesson.exercise.solution.speech,...lesson.quiz.flat()].join(' '));
    return Object.freeze({...base,readingWords,readingMinutes:Math.max(1,Math.ceil(readingWords/165))});
  }
  const deepDive=DEEP_DIVES[lesson.slug];
  const readingWords=wordCount([lesson.summary,...lesson.objectives,...lesson.sections.flat(),lesson.example.text,...lesson.example.steps,deepDive.title,...deepDive.paragraphs,lesson.mistake,lesson.practice.prompt,...lesson.practice.steps,...lesson.quiz.flat()].join(' '));
  return Object.freeze({...base,opening:lessonOpening(base.title),deepDive,previewVideo:lesson.video,video:[...lesson.video,...extendedNarration(lesson,deepDive)],readingWords,readingMinutes:Math.max(1,Math.ceil(readingWords/165)),sourceLinks:lesson.sources.map(key=>({label:SOURCES[key][0],href:SOURCES[key][1]}))});
});
export const lessonPath = lesson => academyLessonPath(lesson.slug);
export const lessonVideoPath = lesson => academyWatchPath(lesson.slug);
export const getLesson = slug => LESSONS.find(lesson=>lesson.slug===slug) || null;
export const moduleLessons = id => LESSONS.filter(lesson=>lesson.module===id);
// Compatibility for the *legacy* offline renderer only. Revised MP4s are separate reviewed assets.
export const videoScript = lesson => lesson.revised ? null : [lesson.opening,...lesson.video].join('\n\n');
export const courseStats = Object.freeze({
  lessons:LESSONS.length,questions:LESSONS.reduce((n,l)=>n+l.quiz.length,0),
  words:LESSONS.reduce((n,l)=>n+l.readingWords,0),
  readingMinutes:LESSONS.reduce((n,l)=>n+l.readingMinutes,0),
  videoSeconds:LESSONS.reduce((n,l)=>n+l.media.durationSeconds,0),
});
export function lessonNeighbors(lesson) {
  const index = LESSONS.findIndex(l=>l.slug===lesson.slug);
  return {previous:index>0?LESSONS[index-1]:null,next:index<LESSONS.length-1?LESSONS[index+1]:null};
}
// All reading and dedicated watch pages use the same ordered navigation destinations.
export function lessonActionLinks(lesson) {
  const {previous,next}=lessonNeighbors(lesson);
  return {
    previous:previous?{href:lessonPath(previous),label:'Previous lesson: '+previous.title}:{href:'/learn',label:'Back to curriculum'},
    next:next?{href:lessonPath(next),label:'Next lesson: '+next.title}:{href:'/learn/final-exam',label:'Next: Final examination'},
  };
}
export const getPublishedVideo = lesson => {
  const v=academyVideoForSlug(lesson.slug);
  // Reject accidental association with a different source revision.
  return v && v.expectedSourceSha256===lesson.media.sha256 && Math.abs(v.durationSeconds-lesson.media.durationSeconds)<=2 ? v : null;
};
export const ACADEMY_DESCRIPTIONS = {
  '/learn':ACADEMY_SUMMARY,
  ...Object.fromEntries(Object.entries(ASSESSMENT_ROUTES).map(([path,a])=>[path,a.description])),
  ...Object.fromEntries(LESSONS.map(l=>[lessonPath(l),l.summary])),
  ...Object.fromEntries(LESSONS.filter(l=>academyPublicVideoForSlug(l.slug)).map(l=>[lessonVideoPath(l),'Narrated lesson: '+l.title+' '+l.summary])),
};
export function relatedLessons(lesson) {
  const adjacent = Object.values(lessonNeighbors(lesson)).filter(Boolean);
  const sameModule = moduleLessons(lesson.module).filter(l=>l.slug!==lesson.slug);
  return [...new Map([...adjacent,...sameModule].map(l=>[l.slug,l])).values()].slice(0,4);
}
