import { config } from 'dotenv'
import { pathToFileURL } from 'node:url'
import { clerkProblem } from '../clerk-diagnostics.js'

// Opt-in, read-only check. Use the native fetch error before the SDK wraps it as unexpected_error.
export async function checkClerk({ secret, serverKey, browserKey }, fetcher = fetch) {
  if (!secret) return 'Set CLERK_SECRET_KEY in the root .env.'
  if (!serverKey) return 'Set CLERK_PUBLISHABLE_KEY in the root .env.'
  if (!browserKey) return 'Set VITE_CLERK_PUBLISHABLE_KEY in client/.env.'
  if (serverKey !== browserKey) return 'The server and client publishable keys differ. Use one Clerk instance.'
  const mode = /^pk_(test|live)_/.exec(serverKey)?.[1]
  if (!mode || !secret.startsWith('sk_' + mode + '_')) {
    return 'Use a matching Clerk secret and publishable key from the same environment.'
  }

  try {
    // Read a count only. Never print credentials, profile data, counts or response bodies.
    const response = await fetcher('https://api.clerk.com/v1/users/count', {
      headers: { Authorization: 'Bearer ' + secret, Accept: 'application/json' },
      signal: AbortSignal.timeout(10000),
      redirect: 'error',
    })
    if (!response.ok) {
      await response.body?.cancel()
      return clerkProblem({ status: response.status })
    }
    const result = await response.json()
    if (!Number.isInteger(result?.total_count)) return 'Unexpected Clerk response. Check your HTTPS proxy.'
    return null
  } catch (err) {
    if (err instanceof SyntaxError) return 'The Clerk response was not valid JSON. Check your HTTPS proxy.'
    return clerkProblem(err)
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // Read the client first so a legacy root VITE_ variable cannot mask a conflicting client key.
  const { clientKey } = await import('../client/dev.js')
  const browserKey = clientKey()
  config()
  const issue = await checkClerk({
    browserKey: browserKey || process.env.VITE_CLERK_PUBLISHABLE_KEY,
    secret: process.env.CLERK_SECRET_KEY,
    serverKey: process.env.CLERK_PUBLISHABLE_KEY || process.env.VITE_CLERK_PUBLISHABLE_KEY,
  })
  if (issue) {
    console.error('[Clerk] ' + issue)
    process.exitCode = 1
  } else {
    console.log('[Clerk] Publishable keys match. The server can read the Clerk user count.')
  }
}
