import {buildHomeModel} from './home-model.mjs';

// These are the existing requests, not an additional endpoint or poll.
// Start all immediately but never let a slow filing/feed delay an already returned tape.
export async function loadHomeStreams({fetchKey,fetchFilings,fetchNews,fetchInsiders,fetchPoliticians,fetchClusters,onTape,onTapeSettled=()=>{}}) {
  const tapeTask=Promise.resolve().then(()=>fetchKey('ticker_tape')).then(tape=>{
    const model=buildHomeModel({tape});
    if(model.tickers.length)onTape(model.tickers);
    return tape;
  }).catch(()=>null).finally(onTapeSettled);
  // market_snapshot was fetched only for spy_chg, which has no homepage consumer.
  const snapTask=Promise.resolve().then(()=>fetchKey('pit_snapshot')).catch(()=>null);
  const filingsTask=Promise.resolve().then(fetchFilings).catch(()=>[]);
  const snap=await snapTask;
  const usingSnapshot=!!snap&&(Array.isArray(snap.insiders)||Array.isArray(snap.stories));
  let stories,insiderData,politicianData,clusterData;
  if(usingSnapshot){
    stories=snap.stories||[];insiderData={trades:snap.insiders||[]};politicianData={trades:snap.congress||[]};
  }else{
    [stories,insiderData,politicianData,clusterData]=await Promise.all([fetchNews(),fetchInsiders(),fetchPoliticians(),fetchClusters()]);
  }
  const filings=await filingsTask;
  // Research is independent of the market tape. Its model is server/public shaped and the
  // entitlement-aware quote overlay remains a separate per-viewer concern.
  const research=buildHomeModel({stories,insiderData,politicianData,clusterData,
    snapCatalysts:usingSnapshot?snap.catalysts:null,usingSnapshot,filings});
  // Observe the tape task without delaying research or blocking the next render.
  void tapeTask;
  return research;
}
