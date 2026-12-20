// Quarterly breadth is a comparison of snapshots, not a single trade or filing.
const day = (v) => {
  if (v == null || v === '') return null;
  const t = new Date(v).getTime();
  return Number.isFinite(t) ? new Date(t).toISOString().slice(0,10) : null;
};
// Both snapshots must have a dated observation. Never bridge an absent quarter
// or place the comparison before the later of the two observed filing dates.
export function institutionComparisonDay(previous, current) {
  const p = day(previous?.quarter), c = day(current?.quarter);
  const pf = day(previous?.filed), cf = day(current?.filed);
  if (!p || !c || !pf || !cf || pf < p || cf < c) return null;
  const idx = (d) => Number(d.slice(0,4))*4 + Math.floor((Number(d.slice(5,7))-1)/3);
  if (idx(c)-idx(p) !== 1) return null;
  return pf > cf ? pf : cf;
}
// A quarter-wide, retrospectively assembled snapshot has no single public
// information event, even when the latest observed filing date is known.
export const isReactionEligible = (e) =>
  e?.family !== 'institution' && e?.type !== 'institution_breadth_change';
