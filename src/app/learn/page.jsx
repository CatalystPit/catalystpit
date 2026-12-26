import Link from 'next/link';
import { canonical,pageMeta } from '../../lib/seo';
import { ACADEMY_TITLE,ACADEMY_SUMMARY,LESSONS,MODULES,moduleLessons,courseStats,lessonPath,getPublishedVideo } from '../../lib/academy/catalog.mjs';
import { breadcrumbSchema,courseSchema,jsonLd } from '../../lib/academy/schema.mjs';
import AcademyShell from './AcademyShell';
import {formatRuntime} from '../../lib/academy/routes.mjs';
import { CourseProgress } from './Progress';
import styles from './academy.module.css';
export const dynamic='force-static';
export const metadata=pageMeta({title:'Free Stock Market Education & Investing Course | Catalyst Pit Academy',description:ACADEMY_SUMMARY,path:'/learn'});
export default function AcademyPage() {
  const availableVideos=LESSONS.filter(getPublishedVideo).length;
  return <AcademyShell>
   <script type="application/ld+json" dangerouslySetInnerHTML={{__html:jsonLd([courseSchema(canonical),breadcrumbSchema(canonical)])}}/>
   <nav aria-label="Breadcrumb" className={styles.bread}><a href="/">Home</a><span aria-hidden="true">/</span><span aria-current="page">Academy</span></nav>
   <header className={styles.hero}>
    <div className={styles.kicker}>Free stock market education</div><h1>{ACADEMY_TITLE}</h1>
    <p className={styles.lede}>Learn how markets work, how to read public filings and financial statements, and how to evaluate stock research with evidence. Start with the basics or go directly to the topic you need.</p>
    <div className={styles.stats}><span>{courseStats.lessons} lessons</span><span>{courseStats.questions} knowledge checks</span><span>{Math.floor(courseStats.videoSeconds/3600)} hours {Math.floor(courseStats.videoSeconds%3600/60)} minutes of video</span>{availableVideos>0&&<span>{availableVideos} video lessons</span>}</div>
    
    <p className={styles.small}>All 20 lessons, videos, knowledge checks, final examination and research project are free to access without signing in. Examples are hypothetical unless linked to an original public filing. This course does not provide personalized investment advice or promise returns.</p>
    <CourseProgress slugs={LESSONS.map(l=>l.slug)}/><div className={styles.neighbors}><a href="/learn/final-exam">Final examination · 100 points</a><a href="/learn/research-project">Applied equity research project · 100 points</a></div>
   </header>
   <nav aria-label="Course modules" className={styles.nav}>{MODULES.map(m=><a key={m.id} href={'#'+m.id}>{m.title}</a>)}</nav>
   {MODULES.map(m=><section className={styles.module} id={m.id} aria-labelledby={'title-'+m.id} key={m.id}>
     <h2 id={'title-'+m.id}>{m.title}</h2><p>{m.description}</p>
     <div className={styles.grid}>{moduleLessons(m.id).map(l=><Link prefetch={false} className={styles.lesson} key={l.slug} href={lessonPath(l)}>
       {getPublishedVideo(l)&&<img className={styles.thumbnail} src={getPublishedVideo(l).thumbnailUrl} alt={l.title} width="1280" height="720" loading="lazy" decoding="async"/>}<div className={styles.kicker}>Lesson {String(l.number).padStart(2,'0')}</div><h3>{l.title}</h3><p>{l.summary}</p>
       <div className={styles.lessonMeta}>{l.readingMinutes} min read · Practice &amp; quiz · {getPublishedVideo(l)?formatRuntime(getPublishedVideo(l).durationSeconds)+' video':'Video coming soon'}</div>
     </Link>)}</div>
   </section>)}
   <section className={styles.box}><h2>Put the lessons into practice</h2><p>Use the <a className={styles.link} href="/research/stocks">stock directory</a>, <a className={styles.link} href="/screener">screener</a>, <a className={styles.link} href="/etfs">ETF research</a>, <a className={styles.link} href="/insiders">insider disclosures</a>, <a className={styles.link} href="/politicians">congressional disclosures</a>, <a className={styles.link} href="/institutions">institutional holdings</a>, and <a className={styles.link} href="/catalysts">SEC event research</a> for paper-only exercises across covered securities. Coverage and observation dates vary.</p><p>Our <a className={styles.link} href="/research/editorial-standards">research standards</a> explain the source and methodology limits.</p></section>
  </AcademyShell>;
}
