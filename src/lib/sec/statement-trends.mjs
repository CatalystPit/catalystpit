// Display-only selection: never merge revenue scopes or manufacture missing values.
// User selection takes priority. Otherwise choose the revenue scope with the most
// finite reported/calculated periods; ties favor broad reported revenue.
export function selectStatementTrend(entries, chosen='') {
  const requested=entries.find(entry=>entry.row.key===chosen);
  if (requested) return requested;
  const coverage=entry=>entry
    ? entry.columns.reduce((n,_,i)=>n+Number(Number.isFinite(entry.row.values[i])),0)
    : 0;
  const broad=entries.find(entry=>entry.row.key==='revenue');
  const contract=entries.find(entry=>entry.row.key==='contractRevenue');
  const broadCount=coverage(broad),contractCount=coverage(contract);
  if (contractCount>broadCount) return contract;
  if (broadCount>0) return broad;
  // Some statements may not disclose either revenue scope: keep other
  // supported trends accessible when they have evidence-backed values.
  return entries.find(entry=>coverage(entry)>0) || entries[0];
}
