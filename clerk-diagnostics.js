// Only render known categories. Clerk errors can contain sensitive headers or user data.
export function clerkProblem(err) {
  const { status } = err
  if (status === 401 || status === 403) {
    return `HTTP ${status}. Check the server secret, Clerk instance and API permissions.`
  }
  if (status === 429) return 'HTTP 429. Clerk is rate limiting requests. Wait and retry.'
  if (Number.isInteger(status) && status >= 400 && status < 600) {
    return `The Clerk API returned HTTP ${status}.`
  }

  const code = err.cause?.code || err.code
  if (['ENOTFOUND', 'EAI_AGAIN'].includes(code)) return 'DNS lookup failed for api.clerk.com.'
  if (err.name === 'TimeoutError' || ['ETIMEDOUT', 'UND_ERR_CONNECT_TIMEOUT'].includes(code)) {
    return 'Connection to api.clerk.com timed out. Check your network and proxy.'
  }
  if (/CERT|TLS|UNABLE_TO_VERIFY|SELF_SIGNED/.test(code || '')) {
    return 'TLS verification failed. Check the system clock, trusted certificates and proxy.'
  }
  if (['ECONNREFUSED', 'ECONNRESET', 'ENETUNREACH', 'EHOSTUNREACH'].includes(code)) {
    return `Connection failed (${code}). Check outbound HTTPS to api.clerk.com.`
  }
  if (err.errors?.[0]?.message === 'fetch failed' || err.message === 'fetch failed') {
    return 'Could not connect to the Clerk API.'
  }
  return 'Clerk request failed without an HTTP status.'
}

// Suppress duplicate log lines only. Every request still checks the account and gets its own response.
export function createClerkReporter(log = (line) => console.error(line), now = Date.now) {
  const last = new Map()
  return (err) => {
    const message = clerkProblem(err)
    const time = now()
    if (time - (last.get(message) ?? -Infinity) < 60_000) return
    last.set(message, time)
    log('[Clerk] ' + message + ' Run npm run check:clerk.')
  }
}
