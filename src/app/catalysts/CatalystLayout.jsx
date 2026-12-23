import { BrandStyles, Footer, TopNav } from '../../lib/cp-shared';
export const link = {color:'var(--cp-green)',textDecoration:'underline',textUnderlineOffset:3};
export const panel = {border:'1px solid var(--cp-border)',borderRadius:8,padding:16,margin:'16px 0',background:'var(--cp-white)'};
export default function CatalystLayout({children}) {
  return <><BrandStyles/><TopNav/><main style={{background:'var(--cp-bg)',color:'var(--cp-text)',minHeight:'70vh'}}>
    <div style={{maxWidth:900,margin:'0 auto',padding:'28px 18px',lineHeight:1.6,overflowWrap:'anywhere'}}>{children}</div>
  </main><Footer/></>;
}
