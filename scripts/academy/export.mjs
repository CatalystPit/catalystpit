// Export the one Academy catalog and scene directions for the offline renderer.
import { LESSONS, courseStats } from '../../src/lib/academy/catalog.mjs';
import { VISUALS } from './visuals.mjs';
import { fullVisuals } from './long-visuals.mjs';
import assert from 'node:assert/strict';
// This offline renderer only supports the legacy scene format; the final master videos are not regenerated.
const legacy=LESSONS.filter(l=>!l.revised);
assert.ok(legacy.every(l=>Object.hasOwn(VISUALS,l.slug)));
for (const l of legacy) assert.equal(VISUALS[l.slug].length,l.previewVideo.length);
console.log(JSON.stringify({courseStats,lessons:legacy.map(l=>({...l,visuals:fullVisuals(l)}))}));
