// Threshold and event validation shared by the create endpoint, watchlist controls and evaluator.
export const CUSTOM_ALERT_TYPES=Object.freeze([
 {key:'rsi_above',label:'RSI (14) at or above',unit:'',needsThreshold:true,creatable:true,basis:'Completed daily session'},
 {key:'rsi_below',label:'RSI (14) at or below',unit:'',needsThreshold:true,creatable:true,basis:'Completed daily session'},
 {key:'eod_volume_above',label:'Completed-session volume at or above',unit:'shares',needsThreshold:true,creatable:true,basis:'Completed daily session; not intraday'},
 {key:'earnings_filed',label:'New SEC earnings release',unit:'',needsThreshold:false,creatable:true,basis:'SEC Item 2.02 filing'},
 {key:'insider_evidence',label:'New qualifying insider evidence',unit:'',needsThreshold:false,creatable:true,basis:'Canonical public evidence'},
 {key:'congress_evidence',label:'New qualifying congressional evidence',unit:'',needsThreshold:false,creatable:true,basis:'Canonical public evidence'},
 {key:'institution_evidence',label:'New qualifying institutional disclosure',unit:'',needsThreshold:false,creatable:true,basis:'Canonical quarter-level breadth change, not every 13F'},
]);
export const CUSTOM_KEYS=new Set(CUSTOM_ALERT_TYPES.map(t=>t.key));
export const TECHNICAL_KEYS=new Set(['rsi_above','rsi_below','eod_volume_above']);
export const EVIDENCE_FAMILY=Object.freeze({insider_evidence:'insider',congress_evidence:'congress',institution_evidence:'institution'});
export function validThreshold(type,value){
 if(value==null||typeof value==='boolean'||!['string','number'].includes(typeof value)||typeof value==='string'&&!value.trim())return null;
 const n=Number(value);if(!Number.isFinite(n))return null;
 if(type.startsWith('price_')&&n<=0)return null;
 if(type.startsWith('rsi_')&&(n<0||n>100))return null;
 if(type==='eod_volume_above'&&(n<=0||!Number.isSafeInteger(n)))return null;
 return n;
}
export function armedSince(a){try{const cfg=JSON.parse(a.config||'{}');return Number.isFinite(Date.parse(cfg.armedAt))?cfg.armedAt:a.createdAt;}catch{return a.createdAt;}}
const num=v=>typeof v==='number'&&Number.isFinite(v);
export function evaluateCustomAlert(a,ctx){
 const t=a.symbol,signal=ctx.technical?.[t],since=Date.parse(armedSince(a));
 if(TECHNICAL_KEYS.has(a.type)){
   if(!signal||signal.date!==ctx.completedThrough||!num(a.threshold))return null;
   if(a.type==='rsi_above'||a.type==='rsi_below'){
     const rsi=signal.rsi;if(!num(rsi)||(a.type==='rsi_above'?rsi<a.threshold:rsi>a.threshold))return null;
     return `${t} RSI (14) ${rsi.toFixed(2)} on completed session ${signal.date} (${a.type==='rsi_above'?'≥':'≤'} ${a.threshold})`;
   }
   if(a.type==='eod_volume_above'&&num(signal.volume)&&signal.volume>=a.threshold)return `${t} completed-session volume ${signal.volume.toLocaleString('en-US')} shares on ${signal.date} (≥ ${a.threshold.toLocaleString('en-US')})`;
   return null;
 }
 if(!Number.isFinite(since))return null;
 if(a.type==='earnings_filed'){
   const filed=Date.parse(ctx.earnings?.[t]);return Number.isFinite(filed)&&filed>since&&filed<=ctx.now?`${t} filed a new SEC earnings release (Form 8-K Item 2.02)`:null;
 }
 const family=EVIDENCE_FAMILY[a.type];if(!family)return null;
 const event=(ctx.evidence?.[t]||[]).find(e=>e.family===family&&Number.isFinite(Date.parse(e.publicTime))&&Date.parse(e.publicTime)>since&&Date.parse(e.publicTime)<=ctx.now);
 return event?`${t} ${event.title}: ${event.detail}`.slice(0,500):null;
}
