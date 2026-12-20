import { evidenceMarkerLegend } from '../../lib/chart/evidence-markers.mjs';
import { palette } from '../../lib/chart/chart-theme.mjs';

const arrowShapes = {
  arrowUp: 'polygon(50% 0, 100% 48%, 68% 48%, 68% 100%, 32% 100%, 32% 48%, 0 48%)',
  arrowDown: 'polygon(32% 0, 68% 0, 68% 52%, 100% 52%, 50% 100%, 0 52%, 32% 52%)',
};

// Visible text is a legend, not a set of toggle controls. The actual Evidence
// menu remains the single owner of visibility. Icons come from markerStyleFor
// for both themes instead of re-stating a palette that could drift.
export default function EvidenceMarkerLegend({ theme, inline }) {
  const p = palette(theme);
  return (
    <div role="list" aria-label="Chart evidence legend" data-evidence-legend={inline ? 'inline' : 'wrapped'}
      style={{
        display: 'flex', alignItems: 'center', flexWrap: inline ? 'nowrap' : 'wrap',
        gap: inline ? '6px 12px' : '5px 13px', minWidth: 0, flexShrink: 0,
        ...(inline ? { marginLeft: 'auto', marginRight: 8, padding: '2px 0' }
          : { padding: '3px 2px 8px', marginBottom: 2, borderBottom: `1px solid ${p.border}` }),
      }}>
      {evidenceMarkerLegend(theme).map(({ key, label, detail, color, shape }) => (
        <span role="listitem" key={key} title={detail} style={{
          display: 'inline-flex', alignItems: 'center', gap: 5, flexShrink: 0,
          fontSize: 11, fontWeight: 500, color: p.textStrong, whiteSpace: 'nowrap',
        }}>
          <span aria-hidden="true" style={{
            display: 'inline-block', width: 10, height: 10, flexShrink: 0,
            background: color,
            borderRadius: shape === 'circle' ? '50%' : 0,
            clipPath: arrowShapes[shape],
          }} />
          {label}
        </span>
      ))}
    </div>
  );
}
