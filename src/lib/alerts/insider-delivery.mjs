// Only fixed diagnostic codes cross the public health boundary. Never expose
// provider messages, user IDs, addresses, credentials, payloads or response bodies.
const GLOBAL = new Set(['provider_auth','provider_sender','provider_quota','provider_rate_limit',
  'provider_unavailable','provider_network','provider_unconfirmed','receipt_write','ledger_read','trade_read','identity_unavailable','email_config']);
const CODES = new Set([...GLOBAL,'recipient_email_missing','recipient_rejected','provider_invalid_request','delivery_unknown']);
export function deliveryError(code) {
  const e = new Error(CODES.has(code) ? code : 'delivery_unknown');
  e.deliveryCode = e.message;
  return e;
}
export function deliveryFailure(err) {
  const code = CODES.has(err?.deliveryCode) ? err.deliveryCode : 'delivery_unknown';
  return { code, stop: GLOBAL.has(code) };
}
export async function deliveryStage(code, fn) {
  try { return await fn(); } catch { throw deliveryError(code); }
}
export async function confirmResend(res) {
  let data;
  try { data = await res.json(); } catch {}
  if (res.ok) {
    if (typeof data?.id === 'string' && data.id.trim()) return;
    throw deliveryError('provider_unconfirmed');
  }
  const name = data?.name;
  if (name === 'daily_quota_exceeded' || name === 'monthly_quota_exceeded') throw deliveryError('provider_quota');
  if (res.status === 429) throw deliveryError('provider_rate_limit');
  if (res.status === 401 || ['missing_api_key','invalid_api_key','restricted_api_key'].includes(name)) throw deliveryError('provider_auth');
  if (res.status === 403 || ['invalid_from_address','domain_not_verified'].includes(name)) throw deliveryError('provider_sender');
  if (res.status >= 500) throw deliveryError('provider_unavailable');
  if (['invalid_to_address','invalid_recipient'].includes(name)) throw deliveryError('recipient_rejected');
  throw deliveryError('provider_invalid_request');
}
