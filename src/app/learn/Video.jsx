import styles from './academy.module.css';
import VideoPlayer from './VideoPlayer';
import Link from 'next/link';
import {formatRuntime} from '../../lib/academy/routes.mjs';
export function LessonVideo({lesson,video,watch=false}){
 if(!video)return <section className={styles.box}><h2>Video coming soon</h2><p>The written lesson, exercises and sources are available now.</p></section>;
 return <section className={styles.videoBox} aria-label="Lesson video">
 {watch?<iframe className={styles.player} src={video.embedUrl} title={lesson.title+' video lesson'} loading="lazy" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin"/>:<VideoPlayer key={lesson.slug} title={lesson.title} embedUrl={video.embedUrl} thumbnailUrl={video.thumbnailUrl}/>}

 <p className={styles.videoCaption}>{formatRuntime(video.durationSeconds)} · <a href={video.watchUrl} className={styles.link} target="_blank" rel="noopener noreferrer">Watch on YouTube</a>{!watch&&video.visibility==='public'&&<> · <Link className={styles.link} prefetch={false} href={'/learn/'+lesson.slug+'/video'}>Dedicated video page</Link></>}</p>
 </section>;
}
