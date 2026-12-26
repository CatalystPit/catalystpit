import styles from './academy.module.css';
import {formatRuntime} from '../../lib/academy/routes.mjs';
export function LessonVideo({lesson,video,watch=false}){
 if(!video)return <section className={styles.box}><h2>Video coming soon</h2><p>The written lesson, exercises and sources are available now.</p></section>;
 return <section className={styles.videoBox} aria-label="Lesson video">
 <iframe className={styles.player} src={video.embedUrl} title={lesson.title+' video lesson'} loading="lazy" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin"/>
 <p className={styles.videoCaption}>{formatRuntime(video.durationSeconds)} · <a href={video.watchUrl} className={styles.link} target="_blank" rel="noopener noreferrer">Watch on YouTube</a>{!watch&&video.visibility==='public'&&<> · <a className={styles.link} href={'/learn/'+lesson.slug+'/video'}>Dedicated video page</a></>}</p>
 </section>;
}
