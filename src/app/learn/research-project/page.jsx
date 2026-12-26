import {canonical,pageMeta} from '../../../lib/seo';
import {ASSESSMENT_ROUTES} from '../../../lib/academy/routes.mjs';
import {PROJECT_PAGES} from '../../../lib/academy/assessments.mjs';
import {jsonLd,assessmentSchema} from '../../../lib/academy/schema.mjs';
import AcademyShell from '../AcademyShell';
import styles from '../academy.module.css';
const path='/learn/research-project',info=ASSESSMENT_ROUTES[path];
export const metadata=pageMeta({title:'Applied Equity Research Project | Catalyst Pit Academy',description:info.description,path});
export const dynamic='force-static';
export default function Project(){return <AcademyShell><article className={styles.article}><script type="application/ld+json" dangerouslySetInnerHTML={{__html:jsonLd(assessmentSchema(path,info,canonical))}}/><nav className={styles.bread} aria-label="Breadcrumb"><a href="/">Home</a><span aria-hidden="true">/</span><a href="/learn">Academy</a><span aria-hidden="true">/</span><span aria-current="page">Research project</span></nav><h1>Applied equity research project</h1><p className={styles.lede}>{info.description} No account required.</p>{PROJECT_PAGES.map((p,i)=><section className={styles.box} key={i}><h2>{['Objective and deliverables','Required research workflow','Worked miniature DCF','Capstone scorecard'][i]}</h2><div className={styles.assessmentText}>{p}</div></section>)}<h2>Research resources</h2><ul><li><a className={styles.link} href="/research/stocks">Stock research</a></li><li><a className={styles.link} href="/screener">Stock screener</a></li><li><a className={styles.link} href="/insiders">Insider disclosures</a></li><li><a className={styles.link} href="/politicians">Congressional disclosures</a></li><li><a className={styles.link} href="/institutions">Institutional ownership</a></li><li><a className={styles.link} href="https://www.sec.gov/edgar/search/">SEC EDGAR</a></li></ul><a className={styles.primary} href="/learn">Return to Academy</a></article></AcademyShell>;}
