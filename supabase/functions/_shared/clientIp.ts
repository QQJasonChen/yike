function address(value: string | null): string {
  if (!value || value.length > 45) return 'unknown'
  if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(value)) {
    return value.split('.').every(part => String(Number(part)) === part && Number(part) <= 255)
      ? value : 'unknown'
  }
  if (!value.includes(':') || !/^[a-f\d:.]+$/i.test(value)) return 'unknown'
  try { return new URL(`http://[${value}]/`).hostname.slice(1, -1) }
  catch { return 'unknown' }
}

// The ingress must overwrite CF-Connecting-IP or append the peer to XFF.
export function clientIp(headers: Headers): string {
  const cf = address(headers.get('cf-connecting-ip'))
  if (cf !== 'unknown') return cf
  const chain = headers.get('x-forwarded-for') ?? ''
  const ip = address(chain.slice(chain.lastIndexOf(',') + 1).trim())
  if (ip === 'unknown') console.warn('rate_limit_unknown_ip')
  return ip
}

export const ipCap = (ip: string, known: number, unknown: number) =>
  ip === 'unknown' ? unknown : known
