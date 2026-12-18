// ── THE REAL CHART EXPORT, STORED SO A CRAWLER CAN FETCH IT ────────────────
//
// ⚠️ WHY THIS EXISTS AT ALL. The previous share card drew a SERVER-SIDE APPROXIMATION — a line of
// daily closes — because the real picture is a browser canvas and no server has it. Facebook duly
// showed a generic green line with no candlesticks, no volume and no insider markers, next to a
// modal showing the actual export. An approximation of the chart is not the chart, and a preview
// that disagrees with what the sharer is looking at is worse than no preview.
//
// So the composed PNG itself is uploaded when somebody shares, and the share page points
// og:image and twitter:image straight at it. No second rendering exists any more.
//
// ⚠️ EXISTING INFRASTRUCTURE ONLY. Vercel Blob is already a dependency and already used by
// /api/upload and the Instagram publisher; Postgres already holds everything else. Nothing new was
// bought and nothing new was enabled.
//
// ⚠️ CONTENT-ADDRESSED, SO THE IDENTIFIER IS IMMUTABLE. The id is a hash of the image bytes, which
// means re-sharing the same chart returns the same id, the same blob and the same cached card
// rather than filling storage with duplicates of one picture.
import 'server-only';
import { createHash } from 'node:crypto';
import { db } from '../db.js';
import { sql } from 'drizzle-orm';

/** The two frames the share card exports. Anything else is not one of ours. */
export const SHARE_IMAGE_SIZES = Object.freeze([
  { w: 1200, h: 675 },
  { w: 1080, h: 1350 },
]);

/** 3MB. The card is ~70-300KB; this is headroom, not an allowance. */
export const MAX_SHARE_IMAGE_BYTES = 3 * 1024 * 1024;

/** How long a shared card is kept. Long enough for a post to age out of a feed. */
export const SHARE_RETENTION_DAYS = 180;

let ensured = false;
/**
 * ⚠️ CREATE-IF-ABSENT, THE PATTERN social-store.js ALREADY USES. A share must not fail because a
 * migration has not been run, and this table has no dependencies to order against.
 */
export async function ensureChartShareTable() {
  if (ensured) return;
  await db.execute(sql`
    create table if not exists chart_shares (
      id          text primary key,
      symbol      text not null,
      state       text not null,
      image_url   text not null,
      width       int  not null,
      height      int  not null,
      created_at  timestamptz not null default now()
    )`);
  await db.execute(sql`create index if not exists chart_shares_created_idx on chart_shares (created_at desc)`);
  ensured = true;
}

/** The id for a set of bytes. Short enough for a URL, long enough not to collide. */
export const shareIdFor = (buf) => createHash('sha256').update(buf).digest('base64url').slice(0, 22);

/** Only an id we could have issued ever reaches the database. */
export const isShareId = (s) => /^[A-Za-z0-9_-]{22}$/.test(String(s || ''));

/**
 * PNG dimensions from the IHDR chunk, without decoding the image.
 *
 * ⚠️ PARSED RATHER THAN DECODED, DELIBERATELY. A public upload endpoint must not be a way to hand
 * an image decoder arbitrary bytes; reading twenty-four bytes of header costs nothing and cannot
 * be made to allocate. A file that is not a PNG fails here before anything else looks at it.
 */
export function pngSize(buf) {
  if (!buf || buf.length < 24) return null;
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  for (let i = 0; i < 8; i += 1) if (buf[i] !== sig[i]) return null;
  if (buf.toString('ascii', 12, 16) !== 'IHDR') return null;
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
}

/**
 * Is this one of our cards?
 *
 * ⚠️ EXACT DIMENSIONS ARE THE FILTER THAT MATTERS. An upload endpoint reachable without an account
 * is otherwise free image hosting. Our export is exactly 1200x675 or 1080x1350; an arbitrary
 * picture is not, and a caller that wants to abuse this has to produce a PNG at precisely one of
 * two sizes and still only gets 3MB of it.
 */
export function acceptableShareImage(buf) {
  if (!buf || buf.length > MAX_SHARE_IMAGE_BYTES) return null;
  const size = pngSize(buf);
  if (!size) return null;
  return SHARE_IMAGE_SIZES.some((s) => s.w === size.w && s.h === size.h) ? size : null;
}

/** The stored record for a share, or null. One indexed read. */
export async function getChartShare(id) {
  if (!isShareId(id)) return null;
  try {
    await ensureChartShareTable();
    const res = await db.execute(sql`
      select id, symbol, state, image_url, width, height, created_at
        from chart_shares where id = ${id} limit 1`);
    const row = (res.rows ?? res)[0];
    if (!row) return null;
    return {
      id: row.id,
      symbol: row.symbol,
      state: row.state,
      imageUrl: row.image_url,
      width: Number(row.width),
      height: Number(row.height),
      createdAt: row.created_at ? String(row.created_at) : null,
    };
  } catch { return null; }
}

/**
 * Record a share. Idempotent: the same bytes always produce the same row.
 *
 * ⚠️ THE STATE IS STORED, NOT RE-DERIVED. The title and description are built from the chart the
 * sharer actually had, so a card cannot describe a configuration different from the picture beside
 * it — which is the whole failure this replaces.
 */
export async function putChartShare({ id, symbol, state, imageUrl, width, height }) {
  await ensureChartShareTable();
  await db.execute(sql`
    insert into chart_shares (id, symbol, state, image_url, width, height)
    values (${id}, ${symbol}, ${state}, ${imageUrl}, ${width}, ${height})
    on conflict (id) do nothing`);
}
