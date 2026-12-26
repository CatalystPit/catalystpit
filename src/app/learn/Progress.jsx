'use client';
import {useEffect,useState} from 'react';
import Link from 'next/link';
import styles from './academy.module.css';
const KEY='catalystpit-academy-complete-v1';
const CHANGE='catalystpit-academy-complete';
function read() {
  try { const v=JSON.parse(window.localStorage.getItem(KEY)||'[]'); return Array.isArray(v)?new Set(v.filter(s=>typeof s==='string')):new Set(); }
  catch {return new Set();}
}
function write(v) {
  try { window.localStorage.setItem(KEY,JSON.stringify([...v])); } catch { return false; }
  window.dispatchEvent(new Event(CHANGE));return true;
}
export function CourseProgress({slugs}) {
  const [count,setCount]=useState(0),[next,setNext]=useState(slugs[0]);
  useEffect(()=>{
    const sync=()=>{const done=read();setCount(slugs.filter(s=>done.has(s)).length);setNext(slugs.find(s=>!done.has(s))||null);};
    sync();window.addEventListener(CHANGE,sync);window.addEventListener('storage',sync);
    return()=>{window.removeEventListener(CHANGE,sync);window.removeEventListener('storage',sync);};
  },[slugs]);
  return <div><p><Link className={styles.primary} href={next?"/learn/"+next:"/learn/final-exam"}>{count===0?"Start course":next?"Continue learning":"Take the final exam"}</Link></p><label htmlFor="academy-progress">{count} of {slugs.length} lessons completed on this browser</label><br/><progress id="academy-progress" className={styles.progress} max={slugs.length} value={count}/><p className={styles.small}>Progress is optional and stored only in this browser. No sign-in is needed.</p></div>;
}
export function CompleteLesson({slug}) {
  const [completed,setCompleted]=useState(false),[error,setError]=useState(false);
  useEffect(()=>{const sync=()=>setCompleted(read().has(slug));sync();window.addEventListener('storage',sync);window.addEventListener(CHANGE,sync);return()=>{window.removeEventListener('storage',sync);window.removeEventListener(CHANGE,sync);};},[slug]);
  function toggle(){const list=read();if(list.has(slug))list.delete(slug);else list.add(slug);if(write(list)){setCompleted(list.has(slug));setError(false);}else setError(true);}
  return <div><button className={styles.btn} type="button" aria-pressed={completed} onClick={toggle}>{completed?'✓ Lesson completed — mark incomplete':'Mark lesson complete'}</button><div role="status" className={styles.small}>{error?'Your browser is not allowing saved progress.':completed?'Progress saved on this browser.':''}</div></div>;
}
