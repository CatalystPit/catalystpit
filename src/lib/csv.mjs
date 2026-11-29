// ── SERIALISING A RESULT SET AS CSV ─────────────────────────────────────────
//
// ⚠️ EXTRACTED SO IT CAN BE TESTED. This was six lines inline in the screener route, and the two
// defects below were only visible by downloading a file and opening it — which is exactly the kind
// of thing nobody does twice. Both are now assertions.

/**
 * ⚠️ TWO RULES THAT PULL IN OPPOSITE DIRECTIONS, WHICH IS WHY THE ORDER MATTERS.
 *
 * A spreadsheet executes a cell beginning `=`, `+`, `@` or `-` as a formula, so a value from a
 * database that starts with one is a CSV injection — the classic case is a company name field
 * someone controls. Prefixing an apostrophe neutralises it.
 *
 * But a NEGATIVE NUMBER also starts with `-`, and there are thousands of them in a screener export:
 * the first version of this prefixed every one, so a day's change of -0.21 exported as `'-0.21` and
 * the column could not be summed. The export was safe and useless.
 *
 * So numbers are emitted bare and unquoted, and the guard applies only to a leading `-` that is NOT
 * followed by a digit. Everything else is quoted with its quotes doubled, because company names
 * carry commas — "Agilent Technologies, Inc." — and an unquoted CSV of those opens silently
 * misaligned, which is worse than failing to open.
 */
const NUMERIC = /^-?\d+(\.\d+)?([eE][-+]?\d+)?$/;

export function csvCell(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '';
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  const s = String(v);
  if (NUMERIC.test(s)) return s;
  const risky = /^[=+@\t\r]/.test(s) || /^-[^\d]/.test(s);
  return `"${(risky ? `'${s}` : s).replace(/"/g, '""')}"`;
}

/**
 * Rows to CSV text, with CRLF line endings — the separator Excel expects from a downloaded file.
 *
 * @param {object[]} rows
 * @param {string[]} [cols]  column order; defaults to the first row's own key order
 * @param {string} [note]    one trailing line describing the file
 */
export function toCsv(rows, cols = null, note = '') {
  const columns = cols || Object.keys(rows[0] || {});
  const head = columns.join(',');
  const body = rows.map((r) => columns.map((c) => csvCell(r[c])).join(',')).join('\r\n');
  const tail = note ? `\r\n${csvCell(note)}` : '';
  return `${head}\r\n${body}${tail}\r\n`;
}
