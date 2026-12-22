'use client';

import { useCallback, useEffect, useState } from 'react';
import { useUser } from '@clerk/nextjs';
import { C, BrandStyles, TopNav, Footer } from '../../lib/cp-shared';
import { NO_ADS } from '../../lib/adsense.mjs';
import CPChart from '../../components/chart/CPChart';
import ExpandedChartGrid from './ExpandedChartGrid';
import ChartDiscovery from './ChartDiscovery';
import { useTickerEvidence } from '../../lib/chart/use-ticker-evidence';
import { isValidSymbol, isServable } from '../../lib/chart/chart-source.mjs';
import {
  cleanWorkspace, cleanTemplates, storeTemplate, workspaceFromSearch, workspaceKey,
  WORKSPACE_LAYOUTS, MAX_TEMPLATES, comparisonLink,
} from '../../lib/research/chart-workspace.mjs';

const button = {font:'inherit',minHeight:40,padding:'8px 12px',border:'1px solid '+C.border,borderRadius:6,
  color:C.ink,background:C.white,cursor:'pointer',fontSize:13,fontWeight:600};
const action = {...button,background:C.green,color:'#fff',borderColor:C.green};
const card = {background:C.white,border:'1px solid '+C.border,borderRadius:10,minWidth:0};
function Panel({index,panel,focused,setFocused,updatePanel,layout,revision}) {
  const {symbol,tf} = panel;
  // A new symbol remounts this child immediately: stale evidence and old bars cannot follow it.
  const evidence=useTickerEvidence(symbol);
  const pick=useCallback(s=>{if(isValidSymbol(s))updatePanel(index,{symbol:String(s).toUpperCase().trim()});},[index,updatePanel]);
  const setTf=useCallback(t=>{if(isServable(t))updatePanel(index,{tf:t});},[index,updatePanel]);
  return <section aria-label={symbol+' chart panel '+(index+1)} className="cp-workspace-panel" {...NO_ADS}
    style={{...card,borderColor:focused?C.green:C.border}}>
    <div className="cp-workspace-panel-head">
      <button type="button" aria-pressed={focused} onClick={()=>setFocused(index)}
        style={{...button,minHeight:36,background:focused?C.greenLight:C.white}}>{symbol} · {focused?'Selected':'Select panel'}</button>
      <a href={'/ticker/'+encodeURIComponent(symbol)} style={{color:C.green,fontSize:12,marginLeft:'auto'}}>Stock research</a>
    </div>
    <div className={'cp-workspace-chart-host cp-workspace-layout-'+layout}
      onPointerDown={()=>setFocused(index)} onFocusCapture={()=>setFocused(index)}>
      <CPChart key={revision+':'+symbol} symbol={symbol} initialTimeframe={tf} transparent
        evidence={evidence} preferenceSlot={'workspace-'+(index+1)}
        refreshEnabled={focused} onSymbolPick={pick} onTimeframeChange={setTf} />
    </div>
  </section>;
}

// The body is keyed by resolved account identity. Never show or write the outgoing user's local
// layout while Clerk is loading the next account. Unresolved and signed-out are different states.
function WorkspaceBody({storageKey}) {
  const [workspace,setWorkspace]=useState(()=>cleanWorkspace());
  const [templates,setTemplates]=useState([]);
  const [ready,setReady]=useState(false),[focused,setFocused]=useState(0);
  const [revision,setRevision]=useState(0),[name,setName]=useState(''),[selected,setSelected]=useState('');
  const [notice,setNotice]=useState(''),[storageOK,setStorageOK]=useState(true);

  useEffect(()=>{
    let local=null;
    try {if(storageKey) local=JSON.parse(window.localStorage.getItem(storageKey)||'null');}
    catch {setStorageOK(false);}
    const linked=workspaceFromSearch(window.location.search);
    setWorkspace(linked||cleanWorkspace(local?.workspace));
    setTemplates(cleanTemplates(local?.templates));
    setReady(true);
  },[storageKey]);
  // This stores layout metadata only, never quotes, account holdings or any other personal data.
  useEffect(()=>{
    if(!ready||!storageKey)return;
    try {window.localStorage.setItem(storageKey,JSON.stringify({workspace,templates}));}
    catch {setStorageOK(false);}
  },[storageKey,ready,workspace,templates]);
  const updatePanel=useCallback((index,patch)=>{
    setWorkspace(old=>{
      const p=old.panels[index];
      if(!p||Object.keys(patch).every(k=>p[k]===patch[k]))return old;
      return {...old,panels:old.panels.map((v,i)=>i===index?{...v,...patch}:v)};
    });
  },[]);
  const changeLayout=l=>{setWorkspace(w=>({...w,layout:l}));setFocused(i=>Math.min(i,l-1));};
  const save=e=>{
    e.preventDefault();if(!storageKey)return;
    const next=storeTemplate(templates,name,workspace);
    if(!next){setNotice('Enter a name, or replace an existing layout (maximum '+MAX_TEMPLATES+').');return;}
    setTemplates(next);setSelected(name.trim().slice(0,48));setName('');setNotice('Layout saved on this device.');
  };
  const apply=()=>{
    const t=templates.find(t=>t.name===selected);if(!t)return;
    setWorkspace(cleanWorkspace(t.workspace));setFocused(0);setRevision(n=>n+1);setNotice('Layout loaded.');
  };
  const remove=()=>{
    setTemplates(v=>v.filter(t=>t.name!==selected));setSelected('');setNotice('Saved layout removed.');
  };
  const visible=workspace.panels.slice(0,workspace.layout);
  return <>
    <div className="cp-workspace-controls" style={{...card,padding:12}}>
      <div className="cp-workspace-layouts" role="group" aria-label="Chart layout">
        <span style={{fontSize:12,fontWeight:700,color:C.muted}}>Layout</span>
        {WORKSPACE_LAYOUTS.map(n=><button key={n} type="button" aria-pressed={workspace.layout===n}
          style={workspace.layout===n?action:button} onClick={()=>changeLayout(n)}>{n===1?'Single':n+' charts'}</button>)}
      </div>
      <form onSubmit={save} className="cp-workspace-templates">
        <input aria-label="New layout name" placeholder="Layout name" maxLength={48} value={name} onChange={e=>setName(e.target.value)} />
        <button type="submit" style={button} disabled={!ready||!storageKey||!name.trim()}>Save layout</button>
        <select aria-label="Saved chart layouts" value={selected} onChange={e=>setSelected(e.target.value)}>
          <option value="">Saved layouts</option>{templates.map(t=><option key={t.name}>{t.name}</option>)}
        </select>
        <button type="button" style={button} disabled={!selected} onClick={apply}>Load</button>
        <button type="button" style={button} disabled={!selected} onClick={remove}>Delete</button>
      </form>
    </div>
    <div className="cp-workspace-row">
      <span style={{color:C.muted,fontSize:12}}>Chart tools and settings are saved per panel on this device. Layouts save symbols and timeframes. Only the selected panel auto-refreshes eligible intraday data.</span>
      <a href={comparisonLink(visible.map(p=>p.symbol))} style={{color:C.green,fontWeight:700,fontSize:13}}>Compare visible stocks →</a>
    </div>
    {notice&&<p role="status" style={{fontSize:12,color:C.muted,margin:'4px 0'}}>{notice}</p>}
    {!storageKey&&<p role="status" style={{fontSize:12,color:C.muted}}>Account status is unavailable. Daily charts work, but layouts cannot be saved until your account is resolved.</p>}
    {!storageOK&&<p role="status" style={{fontSize:12,color:C.red}}>Device storage is unavailable. Your layout may not persist.</p>}
    {!ready?<div style={{...card,padding:36}} role="status">Loading chart workspace…</div>:
      workspace.layout>4?<><ExpandedChartGrid panels={visible} focused={focused} onSelect={setFocused} onChange={updatePanel}/>
        <Panel key={revision+':'+focused+':'+visible[focused].symbol} index={focused} panel={visible[focused]} focused setFocused={setFocused} updatePanel={updatePanel} layout={1} revision={revision}/></>:
      <div className={'cp-workspace-grid cp-workspace-grid-'+workspace.layout}>
        {visible.map((panel,index)=><Panel key={revision+':'+index+':'+panel.symbol} index={index} panel={panel}
          focused={focused===index} setFocused={setFocused} updatePanel={updatePanel} layout={workspace.layout} revision={revision}/>)}
      </div>}
    {ready&&<ChartDiscovery key={workspace.panels[focused].symbol} symbol={workspace.panels[focused].symbol} onPick={symbol=>updatePanel(focused,{symbol})}/>}
  </>;
}
export default function ChartsWorkspace() {
  const {isLoaded,user}=useUser();
  const key=workspaceKey(isLoaded,user?.id);
  return <div style={{fontFamily:"'DM Sans',sans-serif",background:C.bg,color:C.ink,minHeight:'100vh'}}>
    <BrandStyles/><TopNav active="Charts"/>
    <main className="cp-workspace-main">
      <header className="cp-workspace-heading">
        <div><h1>Chart workspace</h1><p>Technical analysis, drawing tools and source-linked catalysts in one place.</p></div>
        <a href="/screener" style={{...button,textDecoration:'none'}}>Stock screener</a>
      </header>
      <WorkspaceBody key={key??'unresolved'} storageKey={key}/>
      <footer className="cp-workspace-source">Price history: licensed Tiingo data. Intraday access and freshness follow your existing account tier. Catalyst markers link to disclosed events; drawing or pattern tools are not forecasts.</footer>
    </main>
    <Footer/>
    <style>{`
      .cp-workspace-main{max-width:1760px;padding:20px;margin:0 auto;min-width:0}
      .cp-workspace-heading{display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;margin-bottom:14px}
      .cp-workspace-heading h1{font:600 clamp(26px,4vw,40px)/1.15 'Cormorant Garamond',serif;margin:0 0 4px}
      .cp-workspace-heading p{font-size:14px;color:${C.muted};margin:0;line-height:1.45}
      .cp-workspace-controls,.cp-workspace-templates,.cp-workspace-layouts,.cp-workspace-row,.cp-workspace-panel-head{display:flex;gap:8px;align-items:center;flex-wrap:wrap;min-width:0}
      .cp-workspace-controls,.cp-workspace-row{justify-content:space-between}
      .cp-workspace-templates input,.cp-workspace-templates select{font:inherit;font-size:16px;min-height:40px;background:${C.white};color:${C.ink};border:1px solid ${C.border};border-radius:6px;padding:6px 8px;min-width:0;max-width:100%}
      .cp-workspace-templates input{width:150px}
      .cp-workspace-templates select{width:155px}
      .cp-workspace-row{padding:10px 0}
      .cp-workspace-grid{display:grid;grid-template-columns:minmax(0,1fr);gap:12px;min-width:0}
      .cp-workspace-grid-2,.cp-workspace-grid-4{grid-template-columns:repeat(2,minmax(0,1fr))}
      .cp-workspace-expanded{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:8;margin-bottom:12px}
      .cp-workspace-panel-head{padding:8px;border-bottom:1px solid ${C.border}}
      .cp-workspace-chart-host{display:flex;flex-direction:column;min-width:0;min-height:0;padding:5px;height:clamp(480px,65vh,760px)}
      .cp-workspace-layout-2,.cp-workspace-layout-4{height:clamp(440px,52vh,620px)}
      .cp-workspace-source{font-size:12px;color:${C.muted};line-height:1.5;margin:14px 0}
      .cp-workspace-main button:disabled{opacity:.5;cursor:not-allowed}
      @media(max-width:900px){.cp-workspace-grid-2,.cp-workspace-grid-4{grid-template-columns:minmax(0,1fr)}}
      @media(max-width:600px){.cp-workspace-main{padding:12px}.cp-workspace-chart-host{height:clamp(410px,63dvh,570px);padding:3px}.cp-workspace-templates{width:100%}.cp-workspace-templates input,.cp-workspace-templates select{flex:1;min-width:108px}}
    `}</style>
  </div>;
}

