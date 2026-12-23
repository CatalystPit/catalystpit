import 'server-only';
import { cache } from 'react';
import { recentEventDossiers } from './catalyst-event.server.mjs';
import { filingDataset } from './growth-assets.mjs';
export const readFilingDataset=cache(async()=>{
  try{return filingDataset(await recentEventDossiers());}
  catch(e){console.error('[filing dataset]',e.message);return null;}
});
