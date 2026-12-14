import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createApp } from '../app.js'
import { accountRequest } from '../client/src/lib/account.js'
import { postFields, publicComment } from '../community.js'

async function setup(t) {
  const players = new Map(
    ['superadmin', 'admin', 'moderator', 'user'].map((role) => [
      'user_' + role,
      { id: 'user_' + role, publicMetadata: { role } },
    ]),
  )
  const uploads = await mkdtemp(path.join(tmpdir(), 'ms-tests-'))
  const provider = {
    async authenticateRequest(request) {
      const userId = request.headers.get('authorization').slice(7)
      return { isAuthenticated: players.has(userId), toAuth: () => ({ userId }) }
    },
    users: {
      async getUser(id) {
        return players.get(id)
      },
      async updateUserMetadata(id, { publicMetadata }) {
        const user = players.get(id)
        user.publicMetadata = publicMetadata
        return user
      },
      async getUserList({ query, offset, limit }) {
        const data = [...players.values()].filter((p) => p.id.includes(query || ''))
        return { data: data.slice(offset, offset + limit), totalCount: data.length }
      },
    },
  }
  const db = { collection: () => ({ countDocuments: async () => 0 }) }
  const server = createApp({ db, provider, uploads }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(async () => {
    server.close()
    await rm(uploads, { recursive: true, force: true })
  })
  function request(route, role, body) {
    return fetch('http://127.0.0.1:' + server.address().port + '/api/' + route, {
      headers: role ? { Authorization: 'Bearer user_' + role, 'Content-Type': 'application/json' } : {},
      method: body ? 'POST' : 'GET',
      body: JSON.stringify(body),
    })
  }
  return { request, provider, players }
}

test('staff endpoints require confirmed roles, independent of signup fields', async (t) => {
  const { request, players } = await setup(t)
  const member = players.get('user_user')
  member.publicMetadata = {}
  member.unsafeMetadata = { role: 'admin' }
  assert.equal((await request('admin/users')).status, 401)
  assert.equal((await request('admin/users', 'user')).status, 403)
  assert.equal((await request('admin/users', 'moderator')).status, 403)
  assert.equal((await request('account', 'user')).headers.get('cache-control'), 'private, no-store')
})

test('role lookup failure stays distinct from permission denial and recovers on refresh', async (t) => {
  const { request, provider } = await setup(t)
  const get = provider.users.getUser
  provider.users.getUser = async () => {
    throw Object.assign(new Error(), { status: 429 })
  }
  assert.equal((await request('admin/users', 'admin')).status, 429)
  provider.users.getUser = get
  assert.equal((await (await request('account', 'admin')).json()).role, 'admin')
})

test('user pages include a total, support server search and mark the signed-in row', async (t) => {
  const { request } = await setup(t)
  const data = await (await request('admin/users?limit=1&offset=1&q=admin', 'admin')).json()
  assert.equal(data.total, 2)
  assert.equal(data.users.length, 1)
  assert.equal(data.users[0].isSelf, true)
})

test('role changes respect scope, reject stale edits and immediately update the target account', async (t) => {
  const { request } = await setup(t)
  const change = (actor, target, role, expectedRole) =>
    request('admin/set-role', actor, { userId: 'user_' + target, role, expectedRole })
  assert.equal((await change('admin', 'user', 'admin')).status, 403)
  assert.equal((await change('superadmin', 'superadmin', 'user')).status, 403)
  assert.equal((await change('admin', 'user', 'moderator', 'user')).status, 200)
  assert.equal((await change('admin', 'user', 'user', 'user')).status, 409)
  assert.equal((await (await request('account', 'user')).json()).role, 'moderator')
  assert.equal((await change('superadmin', 'user', 'admin', 'moderator')).status, 200)
  assert.equal((await request('admin/users', 'user')).status, 200)
  assert.equal((await change('admin', 'user', 'moderator')).status, 403)
})

test('refreshes a rejected session once but never retries a permission failure', async (t) => {
  const calls = []
  const getToken = async ({ skipCache }) => {
    calls.push(skipCache)
    return 'test'
  }
  const mock = t.mock.method(globalThis, 'fetch', async () => Response.json({ role: 'admin' }))
  mock.mock.mockImplementationOnce(async () => Response.json({}, { status: 401 }))
  assert.equal((await accountRequest(getToken, '/api/account')).role, 'admin')
  assert.deepEqual(calls, [false, true])
  mock.mock.mockImplementationOnce(async () =>
    Response.json({ error: 'Moderator required' }, { status: 403 }),
  )
  await assert.rejects(accountRequest(getToken, '/api/admin/users'), /Moderator required/)
  assert.equal(calls.length, 3)
})

test('community input contracts strip unknown fields and redact removed comments', () => {
  assert.equal(postFields({}), null)
  assert.equal(postFields({ title: 'Hi', tags: [{}] }), null)
  assert.equal(postFields({ title: 'Hi', category: [] }), null)
  assert.equal(postFields({ title: 'Hello', isPinned: true }).isPinned, undefined)
  assert.equal(publicComment({ isDeleted: true, content: 'private' }).content, '[Deleted]')
})

test('a backend key problem reports service configuration and hides provider details', async (t) => {
  const { request, provider } = await setup(t)
  t.mock.method(console, 'error', () => {})
  provider.users.getUser = async () => {
    throw Object.assign(new Error('private detail'), { status: 403 })
  }
  const response = await request('account', 'admin')
  assert.equal(response.status, 503)
  const { error } = await response.json()
  assert.match(error, /Clerk settings/)
  assert.doesNotMatch(error, /private detail/)
})

test('simultaneous profile reads share work and later requests recheck permissions', async () => {
  const { accountAccess } = await import('../accounts.js')
  let lookups = 0
  const provider = {
    async authenticateRequest() {
      return { isAuthenticated: true, toAuth: () => ({ userId: 'user_test' }) }
    },
    users: {
      async getUser() {
        lookups++
        return { id: 'user_test', publicMetadata: { role: lookups === 1 ? 'admin' : 'user' } }
      },
    },
  }
  const { requireAuth } = accountAccess(['http://localhost'], provider)
  const check = async () => {
    const req = { get: () => 'Bearer session' }
    await requireAuth(req, { set() {} }, () => {})
    return req.userRole
  }
  assert.deepEqual(await Promise.all([check(), check()]), ['admin', 'admin'])
  assert.equal(lookups, 1)
  assert.equal(await check(), 'user')
})

test('browser builds reject server settings and template keys stay blank', async () => {
  const { validateBrowserEnv } = await import('../client/browser-env.js')
  const { readFile } = await import('node:fs/promises')
  assert.throws(() => validateBrowserEnv({ VITE_CLERK_SECRET_KEY: 'private' }), /private credentials/)
  assert.throws(() => validateBrowserEnv({ VITE_CLERK_PUBLISHABLE_KEY: 'server-value' }), /publishable key/)
  assert.doesNotThrow(() => validateBrowserEnv({ VITE_CLERK_PUBLISHABLE_KEY: 'pk_test_placeholder' }))
  for (const filename of ['../.env.example', '../client/.env.example']) {
    const settings = await readFile(new URL(filename, import.meta.url), 'utf8')
    assert.equal(/^(?:VITE_)?CLERK_(?:SECRET|PUBLISHABLE)_KEY=.+$/m.test(settings), false)
  }
})

test('uploaded images must decode and match their declared format', async (t) => {
  const { request } = await setup(t)
  const url = (await request('account', 'user')).url.replace('/account', '/upload')
  const { default: sharp } = await import('sharp')
  const png = await sharp({ create: { width: 2, height: 2, channels: 3, background: '#ffcc00' } })
    .png()
    .toBuffer()
  for (const bytes of [Buffer.from('invalid image'), png]) {
    const form = new FormData()
    form.append('file', new Blob([bytes], { type: 'image/jpeg' }), 'sample.jpg')
    const response = await fetch(url, {
      method: 'POST',
      headers: { Authorization: 'Bearer user_user' },
      body: form,
    })
    assert.equal(response.status, 400)
    assert.match((await response.json()).error, /image/)
  }
})

test('statusless Clerk failures return 503 for every caller and a later refresh can recover', async (t) => {
  const { request, provider } = await setup(t)
  const log = t.mock.method(console, 'error', () => {})
  const normal = provider.users.getUser
  provider.users.getUser = async () => {
    throw Object.assign(new TypeError('private detail'), { errors: [{ code: 'unexpected_error' }] })
  }
  for (let attempt = 0; attempt < 3; attempt++) {
    const response = await request('account', 'admin')
    assert.equal(response.status, 503)
    assert.doesNotMatch(await response.text(), /private detail|undefined/)
  }
  assert.equal(log.mock.callCount(), 1)
  provider.users.getUser = normal
  assert.equal((await request('account', 'admin')).status, 200)
})
