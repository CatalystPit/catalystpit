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

// This is a market-wide quarterly comparison, not a single-manager sample.
// The audited mature quarters contain 7,522–8,968 filers; early partial
// quarters held just one. Suppress comparisons with materially unequal
// coverage rather than misrepresenting a change in reporting as positioning.
export function comparableInstitutionCoverage(previous,current) {
  const a=Number(previous?.filers), b=Number(current?.filers);
  return Number.isFinite(a)&&Number.isFinite(b)&&Math.min(a,b)>=1000&&Math.min(a,b)/Math.max(a,b)>=0.8;
}
export function comparableInstitutionDay(previous,current) {
  return comparableInstitutionCoverage(previous,current) ? institutionComparisonDay(previous,current) : null;
}
