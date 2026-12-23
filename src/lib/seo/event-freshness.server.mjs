import 'server-only';
import { revalidateTag, revalidatePath } from 'next/cache';
import { freshnessPlan } from './event-freshness.mjs';
// Best effort, after committed writes only. Never globally invalidate the ticker universe.
export function refreshDiscovery(changes) {
  const plan = freshnessPlan(changes);
  for (const tag of plan.tags) { try { revalidateTag(tag); } catch(e) { console.warn('[discovery] tag refresh',tag,e?.message); } }
  for (const path of plan.paths) { try { revalidatePath(path); } catch(e) { console.warn('[discovery] path refresh',path,e?.message); } }
}
