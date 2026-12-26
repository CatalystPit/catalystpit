'use client';
import { useState } from 'react';
import { canonical } from '../../lib/seo';
import { publicReaderContext, newsletterLink, citationText } from '../../lib/seo/public-growth.mjs';
import { relatedResearch } from '../../lib/seo/sitewide-growth.mjs';
import { researchShareTargets } from '../../lib/seo/share-links.mjs';
const linkStyle={color:'#fff',textDecoration:'underline',display:'inline-flex',alignItems:'center',minHeight:44,fontSize:13};
export default function PublicGrowthLinks({pathname}){
 const c=publicReaderContext(pathname);
 const [status,setStatus]=useState('');
 // Ticker answer pages already render the ticker-specific RSS, alert and share controls.
 if(!c||c.kind==='ticker')return null;
 const url=c.kind==='feature'||c.kind==='education'?canonical(c.path):null;
 const targets=url?researchShareTargets(url,c.title):null;
 async function copy(){const text=citationText(url,c.title);try{await navigator.clipboard.writeText(text);setStatus('Citation copied');}catch{setStatus(text);}}
 return <section key={pathname} aria-label="Follow and cite public research" style={{maxWidth:850,color:'rgba(255,255,255,0.86)',fontSize:13,lineHeight:1.5}}>
   <div style={{display:'flex',flexWrap:'wrap',gap:'0 18px',alignItems:'center'}}>
     <a style={linkStyle} data-google-vignette="false" href={newsletterLink(c)}>Get the free market brief</a>
     <a style={linkStyle} data-google-vignette="false" href="/research/feed.xml">Follow original research RSS</a>
     <a style={linkStyle} href="/research/editorial-standards#cite-research">How to cite our research</a>
     {c.landing&&<a style={linkStyle} href={c.landing}>Public research guide</a>}
     {targets&&<><button type="button" onClick={copy} style={{...linkStyle,border:0,background:'none',padding:0,cursor:'pointer'}}>Copy citation</button>
       <a style={linkStyle} data-google-vignette="false" href={targets.x} target="_blank" rel="noopener noreferrer">Share on X</a>
       <a style={linkStyle} data-google-vignette="false" href={targets.facebook} target="_blank" rel="noopener noreferrer">Share on Facebook</a></>}
   </div>
   <nav aria-label="Related public research" style={{display:'flex',flexWrap:'wrap',gap:'0 18px'}}>{relatedResearch(pathname).map(([label,href])=><a key={href} style={linkStyle} href={href}>{label}</a>)}</nav>
   {targets&&<span role="status" style={{overflowWrap:'anywhere'}}>{status}</span>}
 </section>;
}
