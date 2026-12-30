// Only an IPv4 host is configurable. The protocol, port and path are fixed.
export function serverIP(input: string): string | undefined {
  const host = input
    .trim()
    .replace(/^https:\/\//i, '')
    .replace(/\/$/, '')
  const parts = host.split('.')
  if (parts.length !== 4 || parts.some((p) => !/^(?:0|[1-9]\d{0,2})$/.test(p) || Number(p) > 255)) return
  const [a, b] = parts.map(Number)
  if (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 100 && b >= 64 && b < 128) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b < 32) ||
    (a === 192 && b === 168)
  )
    return
  return host
}

export async function checkServer(ip: string) {
  if (serverIP(ip) !== ip) throw new Error('Invalid host')
  const url = `https://${ip}/mobile/api/v1/demo/statement`
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 12000)
  try {
    const response = await fetch(url, { signal: controller.signal, credentials: 'omit' })
    if (!response.ok || response.url !== url) throw new Error('Unexpected response')
    const data = await response.json()
    if (data?.demo !== true || typeof data.balance !== 'string' || !Array.isArray(data.operations))
      throw new Error('Unexpected statement')
  } finally {
    clearTimeout(timeout)
  }
}
