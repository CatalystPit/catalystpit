import {notFound} from 'next/navigation';
import Link from 'next/link';
import {CompleteLesson} from '../../Progress';
import {canonical,pageMeta} from '../../../../lib/seo';
import {LESSONS,getLesson,getPublishedVideo,lessonPath,lessonVideoPath,lessonNeighbors} from '../../../../lib/academy/catalog.mjs';
import {breadcrumbSchema,videoSchema,jsonLd} from '../../../../lib/academy/schema.mjs';
import AcademyShell from '../../AcademyShell';
import styles from '../../academy.module.css';
import {LessonVideo} from '../../Video';
// A watch page exists only after an independently verified public video is registered.
// Do not ship placeholder watch pages, invented IDs, or VideoObject for files unavailable to crawlers.
export const dynamic='force-static';
export const dynamicParams=false;
export function generateStaticParams(){return LESSONS.filter(l=>getPublishedVideo(l)?.visibility==='public').map(l=>({slug:l.slug}));}
export async function generateMetadata({params}){
 const lesson=getLesson((await params).slug);
 if(!lesson||getPublishedVideo(lesson)?.visibility!=='public')return {title:'Video not available',robots:{index:false,follow:false}};
 const v=getPublishedVideo(lesson),meta=pageMeta({title:lesson.title+' — narrated video lesson',description:lesson.summary,path:lessonVideoPath(lesson)});meta.openGraph.images=[{url:v.thumbnailUrl,alt:lesson.title}];meta.twitter.images=[v.thumbnailUrl];return meta;
}
export default async function WatchPage({params}){
 const lesson=getLesson((await params).slug),video=lesson&&getPublishedVideo(lesson);
 if(!video||video.visibility!=='public')notFound();
 const {next}=lessonNeighbors(lesson);
 return <AcademyShell><article className={styles.article}>
   <script type="application/ld+json" dangerouslySetInnerHTML={{__html:jsonLd([videoSchema(lesson,canonical),breadcrumbSchema(canonical,lesson,true)])}}/>
   <nav className={styles.bread} aria-label="Breadcrumb"><a href="/learn">Academy</a><span aria-hidden="true">/</span><a href={lessonPath(lesson)}>{lesson.title}</a><span aria-hidden="true">/</span><span aria-current="page">Video</span></nav>
   <h1>{lesson.title} — video lesson</h1>
   <LessonVideo lesson={lesson} video={video} watch/>
   <nav className={styles.videoActions} aria-label="Continue course"><CompleteLesson key={lesson.slug} slug={lesson.slug}/><Link className={styles.primary} href={next?lessonPath(next):'/learn/final-exam'}>{next?'Next lesson: '+next.title:'Next: Final examination'} <span aria-hidden="true"> →</span></Link></nav>
   <p>{lesson.summary}</p>
   {video.verifiedTranscript&&<><h2>Verified video transcript</h2><p>{video.transcript}</p></>}
   <p><a className={styles.primary} href={lessonPath(lesson)}>Read the detailed lesson and complete the practice</a></p>
   <h2>Sources</h2><ul>{lesson.sourceLinks.map(s=><li key={s.href}><a className={styles.link} href={s.href}>{s.label}</a></li>)}</ul>
 </article></AcademyShell>;
}
