// Existing guest-safe weekly Form 4 projection only; not a new calculation or feed.
// Explicit public fields, bounded display and an exact dated source link.
export const PURCHASE_WIDGET='/research/market-intelligence/weekly-purchases.svg';
export const PURCHASE_SOURCE='/research/market-intelligence#insider-buying-week';
const esc=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&apos;');
const day=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(Date.parse(s)).toISOString().slice(0,10)===s;
const fmt=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:2});
export function weeklyPurchaseWidget(weekly,canonical){
 if(!day(weekly?.from)||!day(weekly?.to)||Date.parse(weekly.to)-Date.parse(weekly.from)!==6*86400000||
 !Number.isSafeInteger(weekly.symbols)||!Number.isSafeInteger(weekly.rankedSymbols)||weekly.rankedSymbols<0||weekly.symbols<weekly.rankedSymbols||!Array.isArray(weekly.rows))return null;
 const rows=weekly.rows;
 if(rows.some(r=>typeof r.ticker!=='string'||!/^([A-Z0-9][A-Z0-9.-]{0,15})$/.test(r.ticker)||!Number.isFinite(r.value)||r.value<=0)||new Set(rows.map(r=>r.ticker)).size!==rows.length||rows.length>weekly.rankedSymbols)return null;
 const ranked=[...rows].sort((a,b)=>b.value-a.value||a.ticker.localeCompare(b.ticker)).slice(0,5);
 if(!ranked.length)return null;
 const max=ranked[0].value;
 const content=ranked.map((r,i)=>{const y=142+i*42;return '<g><text x="24" y="'+(y+17)+'" font-size="16" font-weight="700">'+esc(r.ticker)+'</text><rect x="175" y="'+y+'" width="'+(275*r.value/max).toFixed(2)+'" height="21" rx="3" fill="#28664B"/><text x="696" y="'+(y+17)+'" text-anchor="end" font-size="17">'+esc(fmt.format(r.value))+'</text></g>';}).join('');
 return '<svg xmlns="http://www.w3.org/2000/svg" width="720" height="440" viewBox="0 0 720 440" role="img" aria-labelledby="title desc"><title id="title">Seven-day Form 4 purchase ranking</title><desc id="desc">'+esc(ranked.map(r=>r.ticker+': '+fmt.format(r.value)).join('; '))+'</desc><rect width="720" height="440" rx="10" fill="#F7F9F5"/><g font-family="system-ui,sans-serif" fill="#152C23"><text x="24" y="33" font-size="20" font-weight="700" fill="#1E5C38">CATALYST PIT</text><text x="24" y="64" font-size="25" font-weight="700">Seven-day Form 4 purchase ranking</text><text x="24" y="91" font-size="15">'+esc(weekly.from+' through '+weekly.to+' · public filing dates')+'</text><text x="24" y="112" font-size="13">'+esc(weekly.symbols+' qualifying symbols · '+weekly.rankedSymbols+' with reconciled values · top '+ranked.length)+'</text>'+content+'<path d="M24 362H696" stroke="#B8CEC0"/><text x="24" y="386" font-size="13">Reconciled disclosed purchases only; incomplete values may be excluded.</text><text x="24" y="405" font-size="13">Source: SEC Form 4 · filing date, not transaction date · not a trading signal.</text><text x="24" y="425" font-size="12" fill="#1E5C38">'+esc(canonical(PURCHASE_SOURCE))+'</text></g></svg>';
}
export function purchaseWidgetEmbed(canonical){
 return '<a href="'+canonical(PURCHASE_SOURCE)+'"><img src="'+canonical(PURCHASE_WIDGET)+'" alt="Seven-day public Form 4 purchase ranking" width="720" height="440" style="max-width:100%;height:auto"></a>';
}
