'use client';
import {useState,useEffect} from 'react';
import {useAuth} from '@clerk/nextjs';
import {C} from '../lib/cp-shared';
export default function LocalResearchNotes({scope,id}) {
  const {userId,isLoaded}=useAuth();
  const key=userId&&id?'cp:research-notes:'+userId+':'+scope+':'+id:null;
  const [state,setState]=useState({key:null,value:'',message:''});
  useEffect(()=>{if(!key){setState({key:null,value:'',message:''});return;}try{
    setState({key,value:localStorage.getItem(key)||'',message:''});
  }catch{setState({key,value:'',message:'Browser storage unavailable.'});}},[key]);
  if(!isLoaded||!key||state.key!==key)return null;
  return <details style={{padding:12,border:'1px solid '+C.border,borderRadius:8,background:C.white}}>
    <summary style={{cursor:'pointer',fontSize:13,fontWeight:600,color:C.ink}}>Research notes</summary>
    <p style={{fontSize:12,color:C.muted}}>Saved on this browser only, for this signed-in account and selection. Do not store sensitive information.</p>
    <textarea aria-label="Research notes" value={state.value} maxLength={10000} rows={4} onChange={e=>setState({...state,value:e.target.value,message:''})} style={{width:'100%',boxSizing:'border-box',background:C.surface,color:C.ink,border:'1px solid '+C.border,borderRadius:5,padding:8,fontSize:14}}/>
    <button type="button" onClick={()=>{try{localStorage.setItem(key,state.value);setState({...state,message:'Saved on this browser.'});}catch{setState({...state,message:'Could not save notes.'});}}} style={{padding:'8px 12px',border:'1px solid '+C.border,borderRadius:5,background:C.white,color:C.ink}}>Save notes</button>
    <span role="status" style={{fontSize:12,color:C.muted,marginLeft:8}}>{state.message}</span>
  </details>;
}
