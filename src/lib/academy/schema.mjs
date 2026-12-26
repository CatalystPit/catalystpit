import { ACADEMY_TITLE, ACADEMY_SUMMARY, CONTENT_UPDATED, LESSONS, ASSESSMENT_ROUTES, lessonPath, lessonVideoPath, getPublishedVideo } from './catalog.mjs';

const org = canonical => ({'@type':'Organization','@id':canonical('/')+'#organization',name:'CatalystPit',url:canonical('/')});
export function breadcrumbSchema(canonical,lesson=null,watch=false) {
  const pieces=[['Home','/'],[ACADEMY_TITLE,'/learn']];
  if(lesson) pieces.push([lesson.title,lessonPath(lesson)]);
  if(watch) pieces.push(['Video',lessonVideoPath(lesson)]);
  return {'@context':'https://schema.org','@type':'BreadcrumbList',itemListElement:pieces.map(([name,url],i)=>({'@type':'ListItem',position:i+1,name,item:canonical(url)}))};
}
export function courseSchema(canonical) {
  return {'@context':'https://schema.org','@type':'Course','@id':canonical('/learn')+'#course',
    name:ACADEMY_TITLE,description:ACADEMY_SUMMARY,url:canonical('/learn'),inLanguage:'en-US',
    isAccessibleForFree:true,provider:org(canonical),educationalLevel:'Beginner to advanced',
    dateModified:CONTENT_UPDATED,hasPart:[...LESSONS.map(l=>({'@type':'LearningResource','@id':canonical(lessonPath(l))+'#lesson',name:l.title,url:canonical(lessonPath(l)),description:l.summary,position:l.number,isAccessibleForFree:true})),...Object.entries(ASSESSMENT_ROUTES).map(([path,info])=>({'@type':'LearningResource','@id':canonical(path)+'#assessment',name:info.title,url:canonical(path),learningResourceType:'Assessment',isAccessibleForFree:true}))]};
}
export function lessonSchema(lesson,canonical) {
  return {'@context':'https://schema.org','@type':['Article','LearningResource'],'@id':canonical(lessonPath(lesson))+'#lesson',
    headline:lesson.title,name:lesson.title,description:lesson.summary,abstract:lesson.answer,url:canonical(lessonPath(lesson)),
    mainEntityOfPage:canonical(lessonPath(lesson)),author:org(canonical),publisher:org(canonical),
    isPartOf:{'@id':canonical('/learn')+'#course'},position:lesson.number,
    dateModified:CONTENT_UPDATED,wordCount:lesson.readingWords,educationalLevel:'Beginner to advanced',
    learningResourceType:'Lesson',inLanguage:'en-US',isAccessibleForFree:true,teaches:lesson.objectives,
    citation:lesson.sourceLinks.map(s=>s.href)};
}
export function videoSchema(lesson,canonical) {
  const video=getPublishedVideo(lesson);
  if(!video || video.visibility!=='public') return null;
  return {'@context':'https://schema.org','@type':'VideoObject',name:lesson.title,
    description:lesson.summary,thumbnailUrl:[video.thumbnailUrl],uploadDate:video.uploadDate,
    duration:'PT'+video.durationSeconds+'S',embedUrl:video.embedUrl,url:canonical(lessonVideoPath(lesson)),
    publisher:org(canonical),inLanguage:'en-US',...(video.verifiedTranscript?{transcript:video.transcript}:{}),isAccessibleForFree:true};
}
// Content is authored, not user-provided, but escaping also prevents unexpected script markup.
export const jsonLd = schema => JSON.stringify(schema).replace(/</g,'\\u003c');
export function assessmentSchema(path,info,canonical){
 const crumbs=breadcrumbSchema(canonical);crumbs.itemListElement.push({'@type':'ListItem',position:3,name:info.title,item:canonical(path)});
 return [{'@context':'https://schema.org','@type':'LearningResource','@id':canonical(path)+'#assessment',name:info.title,description:info.description,url:canonical(path),dateModified:CONTENT_UPDATED,provider:org(canonical),isAccessibleForFree:true,isPartOf:{'@id':canonical('/learn')+'#course'},learningResourceType:'Assessment',inLanguage:'en-US'},crumbs];
}
