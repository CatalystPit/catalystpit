import { notFound } from 'next/navigation';
import {canonical,pageMeta} from '../../../lib/seo';
import {LESSONS,MODULES,CONTENT_UPDATED,getLesson,lessonPath,lessonNeighbors,relatedLessons,getPublishedVideo,lessonVideoPath} from '../../../lib/academy/catalog.mjs';
import {breadcrumbSchema,lessonSchema,jsonLd} from '../../../lib/academy/schema.mjs';
import AcademyShell from '../AcademyShell';
import {CompleteLesson} from '../Progress';
import styles from '../academy.module.css';
export const dynamic='force-static';
export const dynamicParams=false;
export function generateStaticParams(){return LESSONS.map(l=>({slug:l.slug}));}
export async function generateMetadata({params}){
 const l=getLesson((await params).slug);
 if(!l)return {title:'Lesson not found',robots:{index:false,follow:false}};
 return pageMeta({title:l.title+' | Stock Market Education',description:l.summary,path:lessonPath(l),ogType:'article'});
}
export default async function LessonPage({params}){
 const l=getLesson((await params).slug);if(!l)notFound();
 const mod=MODULES.find(m=>m.id===l.module);
 const {previous,next}=lessonNeighbors(l);
 const video=getPublishedVideo(l);
 return <AcademyShell><article className={styles.article}>
  <script type="application/ld+json" dangerouslySetInnerHTML={{__html:jsonLd([lessonSchema(l,canonical),breadcrumbSchema(canonical,l)])}}/>
  <nav aria-label="Breadcrumb" className={styles.bread}><a href="/">Home</a><span aria-hidden="true">/</span><a href="/learn">Academy</a><span aria-hidden="true">/</span><span aria-current="page">Lesson {l.number}</span></nav>
  <header><div className={styles.kicker}>Lesson {l.number} of {LESSONS.length} · {mod.title}</div><h1>{l.title}</h1>
    <p className={styles.lede}>{l.summary}</p>
    <p className={styles.small}>Catalyst Pit Academy editorial · Updated <time dateTime={CONTENT_UPDATED}>December 24, 2026</time> · {l.readingMinutes} min read</p>
    {video&&<p><a className={styles.primary} href={lessonVideoPath(l)}>Watch the narrated lesson</a></p>}</header>
  <section className={styles.box} aria-labelledby="objectives"><h2 id="objectives">What you will learn</h2><ul>{l.objectives.map(x=><li key={x}>{x}</li>)}</ul></section>
  <nav className={styles.toc} aria-label="On this page">{l.sections.map(([title],i)=><a key={title} href={'#section-'+(i+1)}>{title}</a>)}<a href="#deep-dive">Applied deep dive</a><a href="#example">Worked example</a><a href="#practice">Practice</a><a href="#quiz">Knowledge check</a><a href="#sources">Sources</a></nav>
  {l.sections.map(([title,...paragraphs],i)=><section key={title} aria-labelledby={'section-'+(i+1)}><h2 id={'section-'+(i+1)}>{title}</h2>{paragraphs.map((p,j)=><p key={j}>{p}</p>)}</section>)}
  <section className={styles.box} aria-labelledby="deep-dive"><h2 id="deep-dive">{l.deepDive.title}</h2>{l.deepDive.paragraphs.map((p,i)=><p key={i}>{p}</p>)}<p className={styles.small}>Additional fictional case for applied learning.</p></section>
  <section className={[styles.box,styles.example].join(' ')} aria-labelledby="example"><h2 id="example">Worked example: {l.example.title}</h2><p>{l.example.text}</p><ul>{l.example.steps.map(s=><li key={s}>{s}</li>)}</ul><p className={styles.small}>Fictional scenario for educational purposes. Values are not market data, projections, or recommendations.</p></section>
  <section aria-labelledby="mistake"><h2 id="mistake">Common mistake</h2><p className={styles.warning}>{l.mistake}</p></section>
  <section className={styles.box} aria-labelledby="practice"><h2 id="practice">Practice with Catalyst Pit</h2><p>{l.practice.prompt}</p><ol>{l.practice.steps.map(s=><li key={s}>{s}</li>)}</ol><p>Research tools: {l.tools.map(([label,path],i)=><span key={path}>{i>0?' · ':''}<a className={styles.link} href={path}>{label}</a></span>)}</p></section>
  <section aria-labelledby="quiz"><h2 id="quiz">Knowledge check</h2><p>Answer each question before revealing its explanation.</p><div className={styles.quiz}>{l.quiz.map(([q,a,why],i)=><details key={q}><summary>{i+1}. {q}</summary><p><strong>Answer:</strong> {a}</p><p>{why}</p></details>)}</div></section>
  <section className={styles.box} aria-labelledby="narration"><h2 id="narration">{video?'Video transcript':'Narration script'}</h2>
   {video&&<p><a className={styles.link} href={lessonVideoPath(l)}>Watch the full video</a></p>}
   <details><summary>Read the full narrated lesson script</summary>{[l.opening,...l.video].map((p,i)=><p key={i}>{p}</p>)}</details></section>
  <section aria-labelledby="sources"><h2 id="sources">Primary and educational sources</h2><ul>{l.sourceLinks.map(s=><li key={s.href}><a className={styles.link} href={s.href} rel="noopener noreferrer">{s.label}</a></li>)}</ul><p className={styles.small}>Source links support the concepts and definitions. Worked examples are original, hypothetical illustrations. Public data coverage and availability vary. <a className={styles.link} href="/research/editorial-standards">Editorial methodology</a> · <a className={styles.link} href="/disclaimer">Disclaimer</a>.</p></section>
  <section className={styles.box}><h2>Finish this lesson</h2><p>Complete the exercise and knowledge check before recording your progress. All course material remains accessible without an account.</p><CompleteLesson slug={l.slug}/></section>
  <nav className={styles.neighbors} aria-label="Previous and next lesson">{previous&&<a href={lessonPath(previous)}><span>← Previous lesson {previous.number}</span>{previous.title}</a>}{next&&<a href={lessonPath(next)}><span>Next lesson {next.number} →</span>{next.title}</a>}<a href="/learn"><span>All lessons</span>Academy curriculum</a></nav>
  <section aria-label="Related lessons"><h2>Continue learning</h2><ul>{relatedLessons(l).map(r=><li key={r.slug}><a className={styles.link} href={lessonPath(r)}>{r.title}</a></li>)}</ul></section>
 </article></AcademyShell>;
}
