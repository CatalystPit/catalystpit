import { put } from '@vercel/blob';
import { headers } from 'next/headers';
import {
  acceptableShareImage, shareIdFor, putChartShare, getChartShare,
  MAX_SHARE_IMAGE_BYTES,
} from '../../../../lib/chart/chart-share-store.server.mjs';
import { decodeChartState, isShareSymbol, chartSharePath } from '../../../../lib/chart/chart-share-link.mjs';
import { TIMEFRAMES } from '../../../../lib/chart/chart-source.mjs';
import { CHART_TYPE_IDS } from '../../../../lib/chart/chart-types.mjs';
import { INDICATORS } from '../../../../lib/chart/chart-indicators.mjs';
import { SITE_URL } from '../../../../lib/seo';

// ── THE REAL EXPORT, ON ITS WAY TO A SOCIAL CRAWLER ────────────────────────
//
// Takes the composed PNG the share modal just drew — candlesticks, volume, the reader's
// indicators, the insider buy and sell labels with their amounts, the evidence markers, the
// branding — and stores it so Facebook and X can fetch it. The share page then points og:image and
// twitter:image at this exact file. There is no second rendering.
//
// ⚠️ IT IS REACHABLE WITHOUT AN ACCOUNT, BECAUSE SHARING IS, so every limit below is load-bearing
// rather than decorative:
//
//   PNG ONLY, PARSED NOT DECODED  the signature and IHDR are read as twenty-four bytes; a decoder
//                                 never sees an untrusted file.
//   EXACTLY OUR TWO SIZES         1200x675 or 1080x1350. This is the filter that stops the route
//                                 being free image hosting: an arbitrary picture is not exactly
//                                 one of two sizes.
//   3MB                           the card is 70-300KB.
//   SAME-ORIGIN                   a browser sends Origin on a cross-origin POST; one from
//                                 somewhere else is refused.
//   CONTENT-ADDRESSED             the id is a hash of the bytes, so re-sharing one chart reuses
//                                 one blob instead of filling storage with copies.
//   A VALID STATE TOKEN           the chart configuration has to decode against the registries,
//                                 which is the same gate the share page applies.
export const runtime = 'nodejs';
export const maxDuration = 30;
const NO_STORE = { 'Cache-Control': 'private, no-store' };
const fail = (error, status = 400) => Response.json({ error }, { status, headers: NO_STORE });

const ALLOWED = () => ({
  allowedTf: TIMEFRAMES.map((t) => t.id),
  allowedChartTypes: CHART_TYPE_IDS,
  allowedIndicators: Object.keys(INDICATORS),
});

export async function POST(request) {
  try {
    // ⚠️ SAME-ORIGIN ONLY. Not a security boundary on its own — a non-browser client can send any
    // header — but it costs nothing and removes the casual case, and the real limits are the size
    // and dimension checks below.
    const h = await headers();
    const origin = h.get('origin');
    if (origin && !origin.startsWith(SITE_URL) && !origin.startsWith('http://localhost')) {
      return fail('bad_origin', 403);
    }
    if (!process.env.BLOB_READ_WRITE_TOKEN) return fail('share_storage_not_configured', 503);

    const form = await request.formData();
    const file = form.get('file');
    const symbol = String(form.get('symbol') || '').toUpperCase();
    const state = String(form.get('state') || '');

    if (!file || typeof file === 'string') return fail('no_file');
    if (file.size > MAX_SHARE_IMAGE_BYTES) return fail('too_large');
    if (!isShareSymbol(symbol)) return fail('bad_symbol');
    if (!decodeChartState(state, ALLOWED())) return fail('bad_state');

    const buf = Buffer.from(await file.arrayBuffer());
    const size = acceptableShareImage(buf);
    // ⚠️ THE DIMENSIONS ARE THE GATE, so the refusal says which dimensions were seen rather than a
    // bare "no": a card that silently fails to upload is a preview that silently goes back to the
    // generic one.
    if (!size) return fail('not_a_share_card');

    const id = shareIdFor(buf);
    const existing = await getChartShare(id);
    const url = `${SITE_URL}${chartSharePath(symbol, id)}`;
    // ⚠️ IDEMPOTENT. The same chart shared twice is one blob, one row and one cached card.
    if (existing) return Response.json({ id, url, imageUrl: existing.imageUrl }, { headers: NO_STORE });

    const blob = await put(`chart-share/${id}.png`, buf, {
      access: 'public',
      contentType: 'image/png',
      // The id is the content hash, so the file at this path can never change.
      addRandomSuffix: false,
      cacheControlMaxAge: 31536000,
    });
    await putChartShare({ id, symbol, state, imageUrl: blob.url, width: size.w, height: size.h });
    return Response.json({ id, url, imageUrl: blob.url }, { headers: NO_STORE });
  } catch (e) {
    console.log(`[share_chart] failed: ${e.message}`);
    return fail('share_failed', 500);
  }
}
