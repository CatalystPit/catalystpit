import { eventTitle, stockResearchPath } from '../../lib/seo/catalyst-evidence.mjs';
import {link,panel} from './CatalystLayout';
export default function EventList({events}) {
  if (!events.length) return <p>No qualifying filings available in this window. Consult the <a style={link} href="/filings/material-8k">filing tracker</a> for the broader stream.</p>;
  return <ul style={{listStyle:'none',padding:0}}>{events.map(e=><li key={e.accession} style={panel}>
    <a style={{...link,fontWeight:700}} href={e.path}>{eventTitle(e)}</a>
    <div><a style={link} href={stockResearchPath(e)}>{e.symbol} stock research</a> · <a style={link} href={e.source}>Original SEC document</a></div>
    <div>Report date <time dateTime={e.reportDate}>{e.reportDate}</time> · {e.priorCount} prior material filings found in the preceding 30 days.</div>
  </li>)}</ul>;
}
