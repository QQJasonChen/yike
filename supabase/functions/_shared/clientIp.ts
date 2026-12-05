// Supabase lists request.headers.cf_connecting_ip in gateway logs:
// https://supabase.com/docs/guides/observability/log-field-reference
// Cloudflare documents CF-Connecting-IP on requests from its edge to an origin:
// https://developers.cloudflare.com/fundamentals/reference/http-headers/
// 推測：代管 Edge Function 的直接入口保留此平台標頭；未連正式站實測。
// Missing/invalid headers share one bucket. Never use a caller's forwarding chain.
export function clientIp(headers: Headers): string {
  const value = headers.get('cf-connecting-ip')
  if (!value || value.length > 45) return 'unknown'
  if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(value)) {
    return value.split('.').every(part => String(Number(part)) === part && Number(part) <= 255)
      ? value : 'unknown'
  }
  if (!value.includes(':') || !/^[a-f\d:.]+$/i.test(value)) return 'unknown'
  try { return new URL(`http://[${value}]/`).hostname.slice(1, -1) }
  catch { return 'unknown' }
}
