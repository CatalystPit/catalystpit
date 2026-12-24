'use client';
import { useState } from 'react';

// Client-side render on demand: no additional request, image service, storage or
// per-symbol prerender. The server passes only the public, dated disclosure text.
function wrap(ctx,text,maxWidth){
  const lines=[];let line='';
  for(const word of text.split(/\s+/)){
    const next=line?line+' '+word:word;
    if(line&&ctx.measureText(next).width>maxWidth){lines.push(line);line=word;}else line=next;
    // Break exceptionally long tokens without clipping them.
    while(ctx.measureText(line).width>maxWidth&&line.length>1){
      let end=line.length-1;while(end>1&&ctx.measureText(line.slice(0,end)).width>maxWidth)end--;
      lines.push(line.slice(0,end));line=line.slice(end);
    }
  }
  if(line)lines.push(line);return lines;
}
export default function DisclosureCard({symbol,cards,url}){
  const [selected,setSelected]=useState('research'),[status,setStatus]=useState('');
  const card=cards.find(c=>c.id===selected)||cards[0];
  if(!card)return null;
  const style={color:'var(--cp-green)',border:'1px solid var(--cp-border)',borderRadius:8,padding:'10px 12px',background:'var(--cp-white)',maxWidth:'100%',minHeight:44};
  async function download(){
    try{
      const canvas=document.createElement('canvas');canvas.width=1080;canvas.height=1350;
      let ctx=canvas.getContext('2d');if(!ctx)throw Error('Canvas unavailable');
      ctx.font='38px system-ui,sans-serif';const body=wrap(ctx,card.body,900);
      // Extend the canvas instead of truncating an evidence sentence or date.
      canvas.height=Math.max(1350,445+body.length*58+260);ctx=canvas.getContext('2d');
      ctx.fillStyle='#F2F4EB';ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.fillStyle='#1E5C38';ctx.fillRect(0,0,1080,225);ctx.fillStyle='#FFFFFF';
      ctx.font='700 35px system-ui,sans-serif';ctx.fillText('CATALYST PIT',80,74);
      ctx.font='700 80px system-ui,sans-serif';ctx.fillText('$'+symbol,80,174);
      ctx.fillStyle='#173D2A';ctx.font='700 43px system-ui,sans-serif';ctx.fillText(card.label,80,315);
      ctx.fillStyle='#213029';ctx.font='38px system-ui,sans-serif';
      body.forEach((line,i)=>ctx.fillText(line,80,410+i*58));
      const bottom=canvas.height-180;
      ctx.fillStyle='#1E5C38';ctx.fillRect(0,bottom-42,1080,222);
      ctx.fillStyle='#FFFFFF';ctx.font='700 28px system-ui,sans-serif';ctx.fillText('Source-linked public research • Not investment advice',80,bottom+7);
      ctx.font='28px system-ui,sans-serif';ctx.fillText(url,80,bottom+60);
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));if(!blob)throw Error('PNG unavailable');
      const obj=URL.createObjectURL(blob),a=document.createElement('a');a.href=obj;a.setAttribute('data-google-vignette','false');a.download='CatalystPit-'+symbol+'-'+card.id+'.png';a.click();
      setTimeout(()=>URL.revokeObjectURL(obj),1000);setStatus('PNG prepared for download');
    }catch{setStatus('Image download unavailable; copy the research link instead.');}
  }
  return <div style={{margin:'14px 0',display:'flex',flexWrap:'wrap',gap:8,alignItems:'center'}}>
    <label htmlFor="cp-disclosure-card" style={{fontSize:14,fontWeight:600}}>Share graphic</label>
    <select id="cp-disclosure-card" value={selected} onChange={e=>{setSelected(e.target.value);setStatus('');}} style={style}>{cards.map(c=><option key={c.id} value={c.id}>{c.label}</option>)}</select>
    <button style={{...style,cursor:'pointer',fontWeight:600}} type="button" onClick={download}>Download PNG</button>
    <span style={{fontSize:13}} role="status">{status}</span>
  </div>;
}
