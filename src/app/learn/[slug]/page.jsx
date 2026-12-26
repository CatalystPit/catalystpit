import { notFound } from 'next/navigation';
import Link from 'next/link';
import {canonical,pageMeta} from '../../../lib/seo';
import {LESSONS,MODULES,CONTENT_UPDATED,getLesson,lessonPath,lessonNeighbors,relatedLessons,getPublishedVideo} from '../../../lib/academy/catalog.mjs';
import {breadcrumbSchema,lessonSchema,jsonLd} from '../../../lib/academy/schema.mjs';
import {GLOSSARY} from '../../../lib/academy/glossary.mjs';
import {formatRuntime} from '../../../lib/academy/routes.mjs';
import AcademyShell from '../AcademyShell';
import {CompleteLesson} from '../Progress';
import {LessonVideo} from '../Video';
import styles from '../academy.module.css';
export const dynamic='force-static';
export const dynamicParams=false;
export function generateStaticParams(){return LESSONS.map(l=>({slug:l.slug}));}
export async function generateMetadata({params}){
 const l=getLesson((await params).slug);
 if(!l)return {title:'Lesson not found',robots:{index:false,follow:false}};
 const video=getPublishedVideo(l),meta=pageMeta({title:l.title+' | Catalyst Pit Academy',description:l.summary,path:lessonPath(l),ogType:'article'});
 if(video){meta.openGraph.images=[{url:video.thumbnailUrl,alt:l.title}];meta.twitter.images=[video.thumbnailUrl];}
 return meta;
}
function Tools({lesson}){return <p>Research tools: {lesson.tools.map(([label,path],i)=><span key={path}>{i?' · ':''}<a className={styles.link} href={path}>{label}</a></span>)}</p>;}
function RevisedContent({l}){return <>
 {l.chapters.map((chapter,i)=><section key={chapter.title} aria-labelledby={'section-'+(i+1)}><h2 id={'section-'+(i+1)}>{chapter.title}</h2>{chapter.topics.map(t=><section key={t.title}><h3>{t.title}</h3><p>{t.speech}</p><ul className={styles.keypoints}>{t.visual.map((v,j)=><li key={j}>{v}</li>)}</ul></section>)}</section>)}
 <section className={styles.box} aria-labelledby="practice"><h2 id="practice">{l.exercise.prompt.title}</h2><p>{l.exercise.prompt.speech}</p><ul>{l.exercise.prompt.visual.map((v,i)=><li key={i}>{v}</li>)}</ul><details><summary>Reveal solution and scoring rubric</summary><p>{l.exercise.solution.speech}</p><ul>{l.exercise.solution.visual.map((v,i)=><li key={i}>{v}</li>)}</ul></details><Tools lesson={l}/></section>
 </>;}
function FoundationContent({l}){return <>
 {l.sections.map(([title,...paragraphs],i)=><section key={title} aria-labelledby={'section-'+(i+1)}><h2 id={'section-'+(i+1)}>{title}</h2>{paragraphs.map((p,j)=><p key={j}>{p}</p>)}</section>)}
 <section className={styles.box} aria-labelledby="deep-dive"><h2 id="deep-dive">{l.deepDive.title}</h2>{l.deepDive.paragraphs.map((p,i)=><p key={i}>{p}</p>)}<p className={styles.small}>Additional fictional case for applied learning.</p></section>
 <section className={[styles.box,styles.example].join(' ')} aria-labelledby="example"><h2 id="example">Worked example: {l.example.title}</h2><p>{l.example.text}</p><ul>{l.example.steps.map(s=><li key={s}>{s}</li>)}</ul><p className={styles.small}>Fictional scenario for educational purposes.</p></section>
 <h2>Common mistake</h2><p className={styles.warning}>{l.mistake}</p>
 <section className={styles.box} aria-labelledby="practice"><h2 id="practice">Practice with Catalyst Pit</h2><p>{l.practice.prompt}</p><ol>{l.practice.steps.map(s=><li key={s}>{s}</li>)}</ol><Tools lesson={l}/></section>
 </>;}
export default async function LessonPage({params}){
 const l=getLesson((await params).slug);if(!l)notFound();
 const mod=MODULES.find(m=>m.id===l.module),{previous,next}=lessonNeighbors(l),video=getPublishedVideo(l);
 const titles=l.revised?l.chapters.map(c=>c.title):l.sections.map(s=>s[0]);
 return <AcademyShell><article className={styles.article}>
 <script type="application/ld+json" dangerouslySetInnerHTML={{__html:jsonLd([lessonSchema(l,canonical),breadcrumbSchema(canonical,l)])}}/>
 <nav aria-label="Breadcrumb" className={styles.bread}><a href="/">Home</a><span aria-hidden="true">/</span><Link prefetch={false} href="/learn">Academy</Link><span aria-hidden="true">/</span><span aria-current="page">Lesson {l.number}</span></nav>
 <header><div className={styles.kicker}>Lesson {l.number} of {LESSONS.length} · {mod.title}</div><h1>{l.title}</h1><p className={styles.lede}>{l.summary}</p><p className={styles.small}>Updated <time dateTime={CONTENT_UPDATED}>{CONTENT_UPDATED}</time> · {l.readingMinutes} min read · {formatRuntime(video?.durationSeconds??l.media.durationSeconds)} video</p></header>
 <LessonVideo lesson={l} video={video}/>
 <nav className={styles.videoActions} aria-label="Continue course">
  <CompleteLesson key={l.slug} slug={l.slug}/>
  <Link className={styles.primary} href={next?lessonPath(next):'/learn/final-exam'}>{next?'Next lesson: '+next.title:'Next: Final examination'} <span aria-hidden="true"> →</span></Link>
 </nav>
 <section className={styles.box} aria-labelledby="objectives"><h2 id="objectives">What you will learn</h2><ul>{l.objectives.map(x=><li key={x}>{x}</li>)}</ul></section>
 <nav className={styles.toc} aria-label="On this page">{titles.map((title,i)=><a key={i} href={'#section-'+(i+1)}>{title}</a>)}<a href="#practice">Practice</a><a href="#quiz">Knowledge check</a><a href="#sources">Sources</a></nav>
 {l.revised?<RevisedContent l={l}/>:<FoundationContent l={l}/>}
 <section className={styles.box}><h2>Key terminology</h2><dl>{GLOSSARY[l.number-1].map(([term,definition])=><div key={term}><dt><strong>{term}</strong></dt><dd>{definition}</dd></div>)}</dl></section>
 <section aria-labelledby="quiz"><h2 id="quiz">Knowledge check</h2><p>Answer each question before revealing the explanation.</p><div className={styles.quiz}>{l.quiz.map(([q,a,why],i)=><details key={q}><summary>{i+1}. {q}</summary><p><strong>Answer:</strong> {a}</p><p>{why}</p></details>)}</div></section>
 {video?.verifiedTranscript&&<section className={styles.box}><h2>Verified video transcript</h2><p>{video.transcript}</p></section>}
 <section aria-labelledby="sources"><h2 id="sources">Primary and educational sources</h2><ul>{l.sourceLinks.map(s=><li key={s.href}><a className={styles.link} href={s.href} rel="noopener noreferrer">{s.label}</a></li>)}</ul><p className={styles.small}>Educational research only. Worked examples are hypothetical unless explicitly identified as sourced historical figures. <a className={styles.link} href="/research/editorial-standards">Editorial methodology</a> · <a className={styles.link} href="/disclaimer">Disclaimer</a>.</p></section>
 <section className={styles.box}><h2>Finish this lesson</h2><p>Complete the exercise and knowledge check before recording progress.</p><CompleteLesson key={l.slug} slug={l.slug}/></section>
 <nav className={styles.neighbors} aria-label="Previous and next lesson">{previous&&<Link prefetch={false} href={lessonPath(previous)}><span>Previous lesson {previous.number}</span>{previous.title}</Link>}{next?<Link prefetch={false} href={lessonPath(next)}><span>Next lesson {next.number}</span>{next.title}</Link>:<Link prefetch={false} href="/learn/final-exam"><span>Next</span>Final examination</Link>}<Link prefetch={false} href="/learn"><span>All lessons</span>Academy curriculum</Link></nav>
 <section><h2>Related lessons</h2><ul>{relatedLessons(l).map(r=><li key={r.slug}><Link prefetch={false} className={styles.link} href={lessonPath(r)}>{r.title}</Link></li>)}</ul></section>
 </article></AcademyShell>;
}
