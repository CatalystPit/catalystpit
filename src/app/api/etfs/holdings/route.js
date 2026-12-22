import { apiRateLimit } from '../../../../lib/api-guard.mjs';
import { licensedFetch } from '../../../../lib/licensing/providers.mjs';
import { accessionInput,tickerInput,fundIdentity,nportReport,nportCandidates } from '../../../../lib/research/nport.mjs';
export const runtime='nodejs';
export const maxDuration=30;
const CACHED={'Cache-Control':'public, s-maxage=21600, stale-while-revalidate=86400'};
const NO_STORE={'Cache-Control':'no-store'};
const KV_URL=process.env.KV_REST_API_URL, KV_TOKEN=process.env.KV_REST_API_TOKEN;
const key='sec:financials:backoff'; // respect the existing SEC pause across both research surfaces
let pause=0, busy=false;
async function paused(){
  if(Date.now()<pause)return true;
  if(!KV_URL||!KV_TOKEN)return false;
  try{const r=await fetch(KV_URL+'/get/'+encodeURIComponent(key),{headers:{Authorization:'Bearer '+KV_TOKEN},cache:'no-store'});const o=await r.json();return Number(o.result)>Date.now();}catch{return false;}
}
async function backoff(){
  pause=Date.now()+900000;
  if(KV_URL&&KV_TOKEN)try{await fetch(KV_URL+'/set/'+encodeURIComponent(key)+'?ex=900',{method:'POST',headers:{Authorization:'Bearer '+KV_TOKEN,'Content-Type':'text/plain'},body:String(pause)});}catch{}
}
async function sec(url,ttl,signal){
  const r=await licensedFetch(url,{headers:{'User-Agent':'CatalystPit contact@catalystpit.com','Accept':'application/json, application/xml, text/xml, */*'},redirect:'error',next:{revalidate:ttl},signal});
  if([403,429,503].includes(r.status)){await backoff();throw Error('SEC temporarily unavailable');}
  if(!r.ok)return null;
  // A bounded response even when content-length is not supplied.
  const reader=r.body?.getReader();if(!reader)return null;let size=0,text='';const dec=new TextDecoder();
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>8_000_000){await reader.cancel();return null;}text+=dec.decode(value,{stream:true});}
  return text+dec.decode();
}
export async function GET(request){
  const params=new URL(request.url).searchParams,ticker=tickerInput(params.get('ticker'));
  const raw=params.get('accession'),accession=raw?accessionInput(raw):null;
  if(!ticker||(raw&&!accession))return Response.json({error:'Invalid ticker or accession'},{status:400,headers:NO_STORE});
  const limited=await apiRateLimit(request,'nport-holdings','provider');if(limited)return limited;
  if(await paused()||busy)return Response.json({error:'SEC research is temporarily paused; try again later.'},{status:503,headers:NO_STORE});
  busy=true;
  try{
    const signal=AbortSignal.timeout(23000);
    const map=await sec('https://www.sec.gov/files/company_tickers_mf.json',86400,signal);
    if(!map)throw Error('SEC fund mapping unavailable');
    const identity=fundIdentity(JSON.parse(map),ticker);
    if(!identity)return Response.json({ticker,report:null,reason:'No unambiguous SEC fund series mapped to this ticker.'},{headers:CACHED});
    const source='https://www.sec.gov/edgar/browse/?CIK='+identity.cik;
    const submission=await sec('https://data.sec.gov/submissions/CIK'+identity.cik.padStart(10,'0')+'.json',21600,signal);
    if(!submission)throw Error('SEC filings unavailable');
    const doc=JSON.parse(submission);
    // The exact accession override must still be in the trust's submissions and its XML must
    // affirmatively match the ticker's mapped series. Never accept an arbitrary external URL.
    let candidates=nportCandidates(doc,accession?10000:8);
    if(accession)candidates=candidates.filter(c=>c.accession===accession);
    for(const c of candidates){
      if(signal.aborted)break;
      const xml=await sec('https://www.sec.gov/Archives/edgar/data/'+identity.cik+'/'+c.accession.replaceAll('-','')+'/'+c.doc,86400,signal);
      const report=nportReport(xml,identity,c.accession,c.filed);
      if(report)return Response.json({ticker,identity,report,source,scope:accession?'selected SEC accession':'latest matched among eight recent trust reports'},{headers:CACHED});
    }
    return Response.json({ticker,identity,source,report:null,reason:accession?'No matching public N-PORT report for this series and accession.':'No matching series among the eight most recent public trust reports. Select a matching N-PORT accession from EDGAR to research it.'},{headers:CACHED});
  }catch{return Response.json({error:'SEC holdings temporarily unavailable; no holdings are inferred.'},{status:503,headers:NO_STORE});}
  finally{busy=false;}
}
