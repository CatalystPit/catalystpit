import Link from 'next/link';
import {lessonActionLinks} from '../../lib/academy/catalog.mjs';
import {CompleteLesson} from './Progress';
import styles from './academy.module.css';

// Server-rendered links keep course navigation accessible before hydration.
// Only the next destination is prefetched; going back normally hits the router cache.
export default function LessonActions({lesson}) {
  const {previous,next}=lessonActionLinks(lesson);
  return <nav className={styles.videoActions} aria-label="Continue course">
    <Link className={styles.previous} prefetch={false} href={previous.href}><span aria-hidden="true">←</span> {previous.label}</Link>
    <CompleteLesson key={lesson.slug} slug={lesson.slug}/>
    <Link className={styles.primary} href={next.href}>{next.label} <span aria-hidden="true">→</span></Link>
  </nav>;
}
