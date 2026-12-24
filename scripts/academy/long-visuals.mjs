import { VISUALS } from './visuals.mjs';

// Full lecture scene sequence. For the ten individual conceptual paragraphs and the deeper case
// followups, show short authentic takeaways drawn from the source paragraph, not fabricated metrics.
// The introduction uses the six custom diagrams, followed by more explanation, a second original
// scenario with its own diagram, full worked-example arithmetic, the practice steps and quiz answers.
export function paragraphTakeaways(p) {
 // Split only on punctuation followed by an uppercase word, not on decimal figures.
 const sentences=p.trim().split(/(?<=[.!?])\s+(?=[A-Z])/).filter(Boolean);
 if(sentences.length<2)return [p];
 return [sentences[0],sentences.at(-1)];
}
export function fullVisuals(lesson) {
 const l=lesson;
 const base=VISUALS[l.slug];
 const sections=l.sections.flatMap(([title,p1,p2])=>[
   [title,'lecture',paragraphTakeaways(p1)],
   [title+' — details','lecture',paragraphTakeaways(p2)]
 ]);
 const deeper=[l.deepDive.visual,...l.deepDive.paragraphs.slice(1).map(p=>[l.deepDive.title.replace(/^Deep dive: /,''),'lecture',paragraphTakeaways(p)])];
 const example=['Worked example: '+l.example.title,'steps',l.example.steps];
 const mistake=['Common mistake','lecture',[l.mistake]];
 const exercise=['Practice with Catalyst Pit','steps',l.practice.steps];
 const quiz=l.quiz.flatMap(([q,a,why],i)=>[
   ['Knowledge check '+(i+1)+' — pause and think','question',[q]],
   ['Knowledge check '+(i+1)+' — explanation','answer',[a,why]]
 ]);
 const all=[...base,...sections,...deeper,example,mistake,exercise,...quiz];
 if(all.length!==l.video.length)throw new Error('Scene count mismatch '+l.slug);
 return all;
}
