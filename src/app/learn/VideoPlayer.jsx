'use client';
import {useState} from 'react';
import styles from './academy.module.css';

// Never boot the third-party player before the learner asks to watch.
// The image and the player occupy the same fixed-ratio box, preventing layout shift.
export default function VideoPlayer({title,embedUrl,thumbnailUrl}) {
  const [playing,setPlaying]=useState(false);
  if(playing) return <iframe className={styles.player} src={embedUrl+'?autoplay=1'}
    title={title+' video lesson'} allow="autoplay; accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen"
    allowFullScreen referrerPolicy="strict-origin-when-cross-origin"/>;
  return <button type="button" className={styles.videoPoster} aria-label={'Play '+title+' video'}
    onClick={()=>setPlaying(true)}>
    <img src={thumbnailUrl} alt="" width="1280" height="720" decoding="async" />
    <span className={styles.playIcon} aria-hidden="true">▶</span>
    <span className={styles.playLabel}>Play lesson video</span>
  </button>;
}
