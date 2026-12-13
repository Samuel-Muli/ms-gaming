// Public editorial requests only. Never cache authenticated responses here.
export function createRequestCache({fetcher = (...args) => fetch(...args), ttl = 60_000, max = 80, timeout = 15_000, now = Date.now} = {}) {
  const entries = new Map()
  return function request(url, {force = false} = {}) {
    const existing = entries.get(url)
    if (!force && existing && (existing.pending || now() < existing.expires)) return existing.promise
    const entry = {pending:true, expires:0}
    entry.promise = Promise.resolve().then(async () => {
      const response = await fetcher(url, {signal: AbortSignal.timeout(timeout)})
      if (response.status === 404 && !url.includes('?')) return null
      if (!response.ok) throw new Error('Unable to load content. Please try again.')
      return response.json()
    }).then(data => {
      entry.pending = false
      entry.expires = now() + ttl
      return data
    }).catch(error => {
      if (entries.get(url) === entry) entries.delete(url)
      if (error.name === 'TimeoutError' || error.name === 'AbortError') throw new Error('The request timed out. Please try again.')
      throw error
    })
    entries.set(url, entry)
    while (entries.size > max) entries.delete(entries.keys().next().value)
    return entry.promise
  }
}
