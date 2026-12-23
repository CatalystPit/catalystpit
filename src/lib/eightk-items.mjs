// SEC 8-K item codes → short label + whether it's a material catalyst (the wire's default view).
// Reference: SEC Form 8-K General Instructions. Unknown codes fall back to "Item X.XX" / routine.
const ITEM_MAP = {
  '1.01': { label: 'Material agreement', material: true },
  '1.02': { label: 'Agreement terminated', material: true },
  '1.03': { label: 'Bankruptcy', material: true },
  '1.04': { label: 'Mine safety', material: false },
  '1.05': { label: 'Cybersecurity incident', material: true },
  '2.01': { label: 'M&A completed', material: true },
  '2.02': { label: 'Earnings', material: true },
  '2.03': { label: 'New debt obligation', material: true },
  '2.04': { label: 'Debt trigger event', material: true },
  '2.05': { label: 'Restructuring costs', material: true },
  '2.06': { label: 'Material impairment', material: true },
  '3.01': { label: 'Delisting risk', material: true },
  '3.02': { label: 'Equity dilution', material: true },
  // SEC titles this "Material Modification to Rights of Security Holders". Measured over 90 days:
  // 54 filings carry it (2.3%), and promoting it moves the material share 51.4% -> 52.5%.
  '3.03': { label: 'Security-holder rights', material: true },
  '4.01': { label: 'Auditor change', material: true },
  '4.02': { label: 'Financial restatement', material: true },
  '5.01': { label: 'Change in control', material: true },
  '5.02': { label: 'Exec / board change', material: true },
  '5.03': { label: 'Bylaw amendment', material: false },
  '5.04': { label: 'Trading blackout', material: false },
  '5.05': { label: 'Ethics code change', material: false },
  '5.06': { label: 'Shell-status change', material: true },
  '5.07': { label: 'Shareholder vote', material: false },
  '5.08': { label: 'Director nominations', material: false },
  '6.01': { label: 'ABS disclosure', material: false },
  '6.02': { label: 'ABS servicer change', material: false },
  '6.03': { label: 'ABS credit enhancement', material: false },
  '6.04': { label: 'ABS distribution failure', material: false },
  '6.05': { label: 'ABS securities acted upon', material: false },
  '7.01': { label: 'Reg FD disclosure', material: false },
  '8.01': { label: 'Other event', material: false },
  '9.01': { label: 'Exhibits', material: false },
  // Form 25 pseudo-codes. Not 8-K items -- these ride the same table so dedupe, ordering and the
  // evidence path are the ones that already work. See ingestForm25 below.
  '25-NSE': { label: 'Exchange removal from listing', material: true },
  '25': { label: 'Withdrawal from listing', material: true },
};

// "2.02,9.01" (or space/semicolon separated) → { codes, labels, material, primaryLabel }
export function classifyItems(itemsCsv) {
  const codes = String(itemsCsv || '').split(/[,;\s]+/).map((s) => s.trim()).filter(Boolean);
  const seen = new Set();
  const detail = [];
  for (const c of codes) {
    if (seen.has(c)) continue;
    seen.add(c);
    detail.push({ code: c, ...(ITEM_MAP[c] || { label: `Item ${c}`, material: false }) });
  }
  const material = detail.some((d) => d.material);
  // Prefer a material item for the headline label; drop the ubiquitous 9.01 (exhibits) from display.
  const display = detail.filter((d) => d.code !== '9.01');
  const primary = display.find((d) => d.material) || display[0] || detail[0] || null;
  return {
    codes,
    labels: (display.length ? display : detail).map((d) => d.label),
    material,
    primaryLabel: primary ? primary.label : 'Filing',
  };
}

