'use client';
import { Dropdown, MenuItem, MenuLabel } from './ChartUI';
import {
  EVIDENCE_FAMILIES, allFamiliesOn, toggleAll, toggleFamily, visibleFamilyCount,
  CONGRESS_LABEL_MODES, congressLabelMode, setCongressLabelMode,
} from '../../lib/chart/evidence-visibility.mjs';

// The chart-level view controls.
//
// CHART TYPE IS NOT HERE. It has its own compact icon control in the toolbar at every width, and a
// second selector in this menu would be both a duplicate and a worse one — the toggle this replaced
// flipped Candles/Line only, so it could not reach Area at all.
//
// Built on the shared Dropdown, so it is portalled and anchored like every other chart menu. It used
// to be a hand-rolled absolute panel, which the Terminal panel's `overflow: hidden` clipped exactly
// as it clipped the chart-type menu. Aligned right because it sits at the end of the toolbar.

/**
 * The rows, as an array, so the narrow-panel overflow menu can show exactly these controls rather
 * than carrying its own copy that drifts out of step with this one.
 *
 * Toggles keep the menu open: changing the price scale and then the auto-scale is one visit, not
 * two. Reset is a command, so it closes.
 */
/**
 * The evidence-visibility rows.
 *
 * Returned as an array from ONE function so the wide toolbar's dropdown and the narrow overflow menu
 * render identical rows — the same arrangement viewMenuItems uses, and for the same reason: two
 * copies of a menu drift the first time either is edited.
 *
 * Family rows are checkboxes. Congress label density is a separate one-of-many
 * preference; changing it never turns any evidence family on or off.
 */
export function evidenceMenuItems({ theme, vis, onChange }) {
  const all = allFamiliesOn(vis);
  return [
    <MenuLabel key="__lbl" theme={theme}>Evidence markers</MenuLabel>,
    <MenuItem key="__all" theme={theme} role="menuitemcheckbox" active={all} closeOnPick={false}
      onClick={() => onChange(toggleAll(vis))}
      right={all ? 'All' : `${visibleFamilyCount(vis)}/${EVIDENCE_FAMILIES.length}`}>
      All evidence
    </MenuItem>,
    ...EVIDENCE_FAMILIES.map((f) => {
      const on = !!vis?.enabled && vis?.families?.[f.id] !== false;
      return (
        <MenuItem key={f.id} theme={theme} role="menuitemcheckbox" active={on} closeOnPick={false}
          onClick={() => onChange(toggleFamily(vis, f.id))} right={on ? 'On' : 'Off'}>
          {f.label}
        </MenuItem>
      );
    }),
    <MenuLabel key="__congress_labels" theme={theme}>Congress labels</MenuLabel>,
    ...CONGRESS_LABEL_MODES.map(mode => (
      <MenuItem key={`congress-label-${mode.id}`} theme={theme} role="menuitemradio"
        title={mode.detail} active={congressLabelMode(vis?.congressLabels) === mode.id}
        onClick={() => onChange(setCongressLabelMode(vis, mode.id))}>
        {mode.label}
      </MenuItem>
    )),
  ];
}

export function viewMenuItems({ theme, view, canExtend, onPatch, onReset }) {
  const toggle = (label, on, onClick, onText = 'On', offText = 'Off') => (
    <MenuItem key={label} theme={theme} role="menuitemcheckbox" active={on} onClick={onClick}
      closeOnPick={false} right={on ? onText : offText}>{label}</MenuItem>
  );
  return [
    // Extended hours is meaningless on a daily bar, so the row is absent rather than disabled there.
    ...(canExtend ? [toggle('Extended hours', !!view.extended, () => onPatch({ extended: !view.extended }))] : []),
    toggle('Price scale', !!view.logScale, () => onPatch({ logScale: !view.logScale }), 'Log', 'Linear'),
    toggle('Auto scale', !!view.autoScale, () => onPatch({ autoScale: !view.autoScale })),
    <MenuItem key="Reset view" theme={theme} role="menuitem" onClick={onReset}>Reset view</MenuItem>,
  ];
}

export default function ChartMenu({ theme, view, canExtend, onPatch, onReset }) {
  return (
    <Dropdown theme={theme} title="Chart settings" menuLabel="Chart settings" align="right" width={186}
      label="⚙">
      {viewMenuItems({ theme, view, canExtend, onPatch, onReset })}
    </Dropdown>
  );
}
