// Export the one Academy catalog and scene directions for the offline renderer.
import { LESSONS, courseStats } from '../../src/lib/academy/catalog.mjs';
import { VISUALS } from './visuals.mjs';
import { fullVisuals } from './long-visuals.mjs';
import assert from 'node:assert/strict';
assert.deepEqual(Object.keys(VISUALS), LESSONS.map(l=>l.slug));
for (const l of LESSONS) assert.equal(VISUALS[l.slug].length,l.previewVideo.length);
console.log(JSON.stringify({courseStats,lessons:LESSONS.map(l=>({...l,visuals:fullVisuals(l)}))}));
