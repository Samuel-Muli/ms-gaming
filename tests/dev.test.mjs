import assert from 'node:assert/strict'
import test from 'node:test'
import { createClerkReporter } from '../clerk-diagnostics.js'
import { checkClerk } from '../scripts/check-clerk.js'

const settings = { serverKey: 'pk_test_demo', browserKey: 'pk_test_demo', secret: 'sk_test_demo' }

test('Clerk diagnostics reject missing and mismatched settings before any request', async () => {
  const noRequest = () => assert.fail('No network request expected')
  assert.match(await checkClerk({}, noRequest), /CLERK_SECRET_KEY/)
  assert.match(await checkClerk({ ...settings, browserKey: 'pk_test_different' }, noRequest), /differ/)
  assert.match(await checkClerk({ ...settings, secret: 'sk_live_demo' }, noRequest), /same environment/)
})

test('Clerk check distinguishes DNS, TLS, timeout, invalid credentials and invalid responses', async () => {
  for (const [code, expected] of [
    ['ENOTFOUND', /DNS/],
    ['CERT_HAS_EXPIRED', /TLS/],
    ['UND_ERR_CONNECT_TIMEOUT', /timed out/],
  ]) {
    const result = await checkClerk(settings, async () => {
      throw new TypeError('fetch failed', { cause: { code } })
    })
    assert.match(result, expected)
  }
  const rejected = await checkClerk(settings, async () => new Response('sensitive body', { status: 401 }))
  assert.match(rejected, /HTTP 401/)
  assert.doesNotMatch(rejected, /sensitive body/)
  assert.match(await checkClerk(settings, async () => new Response('<html>')), /valid JSON/)
})

test('Clerk check uses one read-only endpoint, refuses redirects and omits the count', async () => {
  let calls = 0
  const result = await checkClerk(settings, async (url, options) => {
    calls++
    assert.equal(url, 'https://api.clerk.com/v1/users/count')
    assert.equal(options.redirect, 'error')
    assert.equal(options.method || 'GET', 'GET')
    return Response.json({ total_count: 42 })
  })
  assert.equal(calls, 1)
  assert.equal(result, null)
})

test('duplicate warnings are limited per cause and never log private provider details', () => {
  let time = 0
  const lines = []
  const report = createClerkReporter((line) => lines.push(line), () => time)
  const error = { errors: [{ code: 'unexpected_error', message: 'private response' }] }
  for (let i = 0; i < 3; i++) report(error)
  assert.equal(lines.length, 1)
  assert.match(lines[0], /npm run check:clerk/)
  report({ status: 403, message: 'private key' })
  assert.equal(lines.length, 2)
  assert.match(lines[1], /HTTP 403/)
  time = 60_000
  report(error)
  assert.equal(lines.length, 3)
  assert.doesNotMatch(lines.join(' '), /undefined|unexpected_error|private/)
})
