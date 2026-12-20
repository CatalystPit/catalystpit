'use client';

import { useState } from 'react';
import { C, StoryAge } from '../lib/cp-shared';
import { impactOf, IMPACT_STYLE } from '../lib/impact';
import { isRenderableTicker } from '../lib/security-identity.mjs';
import TickerLink from './TickerLink';

// No stock illustrations or logo lookalikes in editorial cards. A missing photo simply
// gets a text layout; a broken publisher image falls back to the same layout.
export default function NewsStoryCard({ n, featured = false, filing = false, bindTicker }) {
  const [imageFailed,setImageFailed] = useState(false);
  const photo = !filing && Boolean(n.imageUrl) && !imageFailed;
  const ticker = isRenderableTicker(n.sym);
  const impact = IMPACT_STYLE[impactOf({title:n.headline,category:n.tag,source:n.source,ticker:n.sym})];
  const Title = featured ? 'h2' : 'h3';
  return <article className={`cp-news-story${featured?' cp-news-featured':''}${filing?' cp-news-filing':''}${photo?' cp-news-has-photo':''}`}>
    <div className="cp-news-story-copy">
      <div className="cp-news-meta">
        <span className="cp-news-source">{n.source}</span>
        {n.mins != null && <><span aria-hidden="true">·</span><StoryAge n={n} className="cp-num" /></>}
        {n.tag && !filing && <span className="cp-news-topic">{n.tag}</span>}
        {impact && <span style={{fontSize:10,fontWeight:700,color:impact.fg,background:impact.bg,borderRadius:4,padding:'2px 5px'}}>{impact.label}</span>}
      </div>
      <Title className="cp-news-headline">
        {n.url ? <a href={n.url} target="_blank" rel="noopener noreferrer">{n.headline}</a> : n.headline}
      </Title>
      {n.summary && n.summary!==n.headline && <p className="cp-news-summary">{n.summary}</p>}
      {ticker && <span {...(bindTicker?bindTicker(n.sym):{})} style={{display:"inline-block"}}><TickerLink symbol={n.sym} stopPropagation={false}
        style={{display:'inline-flex',color:C.green,fontSize:12,fontWeight:700,textDecoration:'none',padding:'4px 0',width:'fit-content'}}>
        {String(n.sym).toUpperCase()} research →
      </TickerLink></span>}
    </div>
    {photo && <div className="cp-news-photo">
      <img src={n.imageUrl} alt="" width={featured?560:160} height={featured?350:104}
        loading={featured?'eager':'lazy'} decoding="async" onError={()=>setImageFailed(true)} />
    </div>}
  </article>;
}
