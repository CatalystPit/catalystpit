// Publisher strings are text, never HTML. Decode legacy cached RSS entities for display
// without reclassifying articles, changing URLs or permitting markup interpretation.
const NAMED = Object.freeze({
  amp:'&', lt:'<', gt:'>', quot:'"', apos:"'", nbsp:' ',
  lsquo:'‘', rsquo:'’', ldquo:'“', rdquo:'”', ndash:'–', mdash:'—',
  hellip:'…', middot:'·', cent:'¢', pound:'£', euro:'€', copy:'©', reg:'®', trade:'™',
});
export function decodeNewsText(value) {
  let text = typeof value === 'string' ? value : '';
  for (let pass=0; pass<2; pass++) {
    const next=text.replace(/&(#x[\da-f]+|#\d+|[a-z][a-z\d]*);/gi,(raw,entity)=>{
      if (entity[0] !== '#') return Object.hasOwn(NAMED,entity.toLowerCase()) ? NAMED[entity.toLowerCase()] : raw;
      const hex=entity[1].toLowerCase()==='x';
      const cp=parseInt(entity.slice(hex?2:1),hex?16:10);
      // Invalid Unicode scalars must not crash an SSR regeneration or create control characters.
      return cp>0 && cp<=0x10ffff && !(cp>=0xd800 && cp<=0xdfff) && (cp>=32 || cp===9 || cp===10 || cp===13)
        ? String.fromCodePoint(cp) : raw;
    });
    if (next===text) break;
    text=next;
  }
  return text;
}

// A material SEC filing is identified by actual provenance, not a headline mentioning the SEC.
// Preserve relative order and membership within each section; no ranking or financial logic here.
export function newsSections(articles) {
  const reporting=[], filings=[];
  for (const a of articles || []) {
    if (a.source === 'SEC 8-K' && a.tag === 'SEC') filings.push(a);
    else reporting.push(a);
  }
  return {reporting,filings};
}

// Stable identity for image error state when filters or refresh replace a row.
export const newsStoryKey = (a) => JSON.stringify([a.url || '',a.source || '',a.headline || '',a.published || '']);
