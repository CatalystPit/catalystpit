'use client';
import { useState } from 'react';
import { researchShareTargets } from '../../lib/seo/share-links.mjs';

export default function ResearchShare({ title, url }) {
  const [status, setStatus] = useState('');
  const targets = researchShareTargets(url, title);
  const item = {
    display: 'inline-flex', alignItems: 'center', minHeight: 44, fontSize: 14, fontWeight: 600,
    color: 'var(--cp-green)', border: '1px solid var(--cp-border)', borderRadius: 8,
    padding: '0 14px', background: 'var(--cp-white)', cursor: 'pointer', textDecoration: 'none',
  };
  async function copy() {
    try {
      await navigator.clipboard.writeText(targets.copy);
      setStatus('Link copied');
    } catch {
      setStatus(targets.copy);
    }
  }
  return <div role="group" aria-label="Share this research" style={{ margin: '20px 0', display: 'flex', flexWrap: 'wrap', gap: 8 }}>
    <button type="button" onClick={copy} style={item}>Copy link</button>
    <a data-google-vignette="false" href={targets.x}
      target="_blank" rel="noopener noreferrer" style={item}>Share on X</a>
    <a data-google-vignette="false" href={targets.facebook}
      target="_blank" rel="noopener noreferrer" style={item}>Share on Facebook</a>
    <span role="status" style={{ overflowWrap: 'anywhere', alignSelf: 'center', fontSize: 14 }}>{status}</span>
  </div>;
}
