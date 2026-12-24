import { PART_01 } from './lessons-01.mjs';
import { PART_02 } from './lessons-02.mjs';
import { PART_03 } from './lessons-03.mjs';
import { SOURCES } from './sources.mjs';
import { DEEP_DIVES } from './deep-dives.mjs';
import { extendedNarration } from './narration.mjs';

import {ACADEMY_TITLE,ACADEMY_TITLES,ACADEMY_ROUTES,PUBLIC_VIDEOS,normalizePublicVideo,academyVideoForSlug,academyLessonPath,academyWatchPath} from './routes.mjs';
export {ACADEMY_TITLE,ACADEMY_ROUTES,PUBLIC_VIDEOS,normalizePublicVideo};
export const ACADEMY_SUMMARY = 'Free stock market education: 20 in-depth lessons, worked examples, research exercises, and knowledge checks, from investing basics to SEC filings and financial statements.';
export const CONTENT_UPDATED = '2026-12-24';
export const MODULES = [
  {id:'foundations',title:'Market and investing foundations',description:'Understand ownership, market mechanisms, and the research process before interpreting prices.'},
  {id:'trading',title:'Trading mechanics and risk',description:'Compare trading horizons, execution, liquidity, costs, and limitations.'},
  {id:'products',title:'Securities and equity value',description:'Decode ETFs, dividends, capitalization, and what the metrics measure.'},
  {id:'research',title:'Research tools and evidence',description:'Turn a broad question into an auditable research dossier.'},
  {id:'disclosures',title:'Public disclosures and catalysts',description:'Read original insider, congressional, institutional, and company event records.'},
  {id:'technical',title:'Price charts and technical indicators',description:'Understand OHLC, RSI, and moving averages without assuming predictions.'},
  {id:'fundamentals',title:'Valuation, statements and earnings',description:'Interpret the actual filed financial numbers with comparable periods and scope.'},
];
export const lessonOpening = title => title + (/[.!?]$/.test(title) ? '' : '.') + ' Welcome to Catalyst Pit Academy.';
const wordCount = text => text.trim().split(/\s+/).filter(Boolean).length;
export const LESSONS = [...PART_01,...PART_02,...PART_03].map((lesson,i) => {
  const deepDive=DEEP_DIVES[lesson.slug];
  const readingWords = wordCount([
    lesson.summary,...lesson.objectives,...lesson.sections.flat(),lesson.example.text,...lesson.example.steps,
    deepDive.title,...deepDive.paragraphs,lesson.mistake,lesson.practice.prompt,...lesson.practice.steps,...lesson.quiz.flat(),
  ].join(' '));
  if(!Object.hasOwn(ACADEMY_TITLES,lesson.slug))throw new Error('Missing Academy route title: '+lesson.slug);
  return Object.freeze({...lesson,title:ACADEMY_TITLES[lesson.slug],opening:lessonOpening(ACADEMY_TITLES[lesson.slug]),deepDive,previewVideo:lesson.video,video:[...lesson.video,...extendedNarration(lesson,deepDive)],number:i+1,readingWords,readingMinutes:Math.max(1,Math.ceil(readingWords/165)),
    sourceLinks:lesson.sources.map(key=>({label:SOURCES[key][0],href:SOURCES[key][1]})),
  });
});
export const lessonPath = lesson => academyLessonPath(lesson.slug);
export const lessonVideoPath = lesson => academyWatchPath(lesson.slug);
export const getLesson = slug => LESSONS.find(lesson=>lesson.slug===slug) || null;
export const moduleLessons = id => LESSONS.filter(lesson=>lesson.module===id);
export const videoScript = lesson => [lesson.opening,...lesson.video].join('\n\n');
export const courseStats = Object.freeze({
  lessons:LESSONS.length,questions:LESSONS.reduce((n,l)=>n+l.quiz.length,0),
  words:LESSONS.reduce((n,l)=>n+l.readingWords,0),
  readingMinutes:LESSONS.reduce((n,l)=>n+l.readingMinutes,0),
});
export function lessonNeighbors(lesson) {
  const index = LESSONS.findIndex(l=>l.slug===lesson.slug);
  return {previous:index>0?LESSONS[index-1]:null,next:index<LESSONS.length-1?LESSONS[index+1]:null};
}

export const getPublishedVideo = lesson => academyVideoForSlug(lesson.slug);
export const ACADEMY_DESCRIPTIONS = {
  '/learn':ACADEMY_SUMMARY,
  ...Object.fromEntries(LESSONS.map(l=>[lessonPath(l),l.summary])),
  ...Object.fromEntries(LESSONS.filter(l=>getPublishedVideo(l)).map(l=>[lessonVideoPath(l),'Narrated lesson and transcript: '+l.title+' '+l.summary])),
};
export function relatedLessons(lesson) {
  const adjacent = Object.values(lessonNeighbors(lesson)).filter(Boolean);
  const sameModule = moduleLessons(lesson.module).filter(l=>l.slug!==lesson.slug);
  return [...new Map([...adjacent,...sameModule].map(l=>[l.slug,l])).values()].slice(0,4);
}
