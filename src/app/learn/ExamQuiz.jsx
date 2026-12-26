'use client';
import {useState} from 'react';
import {EXAM_QUESTIONS,scoreKnowledge} from '../../lib/academy/assessments.mjs';
import styles from './academy.module.css';
export default function ExamQuiz(){
 const [answers,setAnswers]=useState({}),[graded,setGraded]=useState(false);
 return <section><h2>Section A · Knowledge (40 points)</h2><p>Choose one answer per question. Each correct answer earns two points.</p><form onSubmit={e=>{e.preventDefault();setGraded(true);}}>
 {EXAM_QUESTIONS.map(q=><fieldset className={styles.box} key={q.number}><legend>{q.number}. {q.question}</legend><div className={styles.examOptions}>{q.options.map((o,i)=><label key={i}><input name={'q'+q.number} type="radio" checked={answers[q.number]===i} onChange={()=>{setAnswers(a=>({...a,[q.number]:i}));setGraded(false);}} required/>{'ABCD'[i]}. {o}</label>)}</div>{graded&&<p><strong>{answers[q.number]===q.answer?'Correct':'Review'}:</strong> {q.explanation}</p>}</fieldset>)}
 <button type="submit" className={styles.btn}>Grade knowledge questions</button><p role="status">{graded?'Knowledge score: '+scoreKnowledge(answers)+' / 40. Score the applied cases and memo separately.':''}</p>
 </form></section>;
}
