'use client';
import { useState } from 'react';

export default function ResearchShare({ title, url }) {
  const [status, setStatus] = useState('');
  const address = encodeURIComponent(url);
  const item = {
    display: 'inline-flex', alignItems: 'center', minHeight: 42, fontSize: 14, fontWeight: 600,
    color: 'var(--cp-green)', border: '1px solid var(--cp-border)', borderRadius: 8,
    padding: '0 14px', background: 'var(--cp-white)', cursor: 'pointer', textDecoration: 'none',
  };
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setStatus('Link copied');
    } catch {
      setStatus(url);
    }
  }
  return <div role="group" aria-label="Share this research" style={{ margin: '20px 0', display: 'flex', flexWrap: 'wrap', gap: 8 }}>
    <button type="button" onClick={copy} style={item}>Copy link</button>
    <a href={'https://twitter.com/intent/tweet?text=' + encodeURIComponent(title) + '&url=' + address}
      target="_blank" rel="noopener noreferrer" style={item}>Share on X</a>
    <a href={'https://www.facebook.com/sharer/sharer.php?u=' + address}
      target="_blank" rel="noopener noreferrer" style={item}>Share on Facebook</a>
    <span role="status" style={{ overflowWrap: 'anywhere', alignSelf: 'center', fontSize: 14 }}>{status}</span>
  </div>;
}
