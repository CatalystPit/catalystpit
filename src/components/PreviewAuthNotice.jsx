import { liveAuthHref } from '../lib/auth-return.mjs';

export default function PreviewAuthNotice({ mode, back }) {
  const title = back.startsWith('/watchlist') ? 'Watchlist' : back.startsWith('/portfolio') ? 'Portfolio' : 'Account access';
  return <section style={{width:'100%', maxWidth:420, minWidth:0, boxSizing:'border-box', overflowWrap:'anywhere', border:'1px solid #D6DED3', borderRadius:10,
    padding:24, background:'#fff', textAlign:'center', color:'#17251A'}}>
    <h1 style={{fontSize:21, margin:'0 0 12px'}}>{title}</h1>
    <p style={{fontSize:14, lineHeight:1.6, margin:'0 0 20px'}}>
      This is a review preview. Secure account sign-in is enabled only on the live CatalystPit domain.
      Your account and saved data remain private. The live site does not include unreleased preview changes.
    </p>
    <a href={liveAuthHref(mode, back)} style={{display:'inline-flex', justifyContent:'center', alignItems:'center',
      minHeight:44, padding:'0 20px', borderRadius:6, background:'#1E5C38', color:'#fff', textDecoration:'none', fontWeight:600}}>
      {mode === 'sign-up' ? 'Create account on CatalystPit' : 'Sign in on CatalystPit'}
    </a>
  </section>;
}
