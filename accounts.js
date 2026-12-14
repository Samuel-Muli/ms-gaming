import { createClerkClient } from '@clerk/backend'
import { createClerkReporter } from './clerk-diagnostics.js'

const reportClerkError = createClerkReporter()

export const roles = ['user', 'moderator', 'admin', 'superadmin']
export const isAdminPlus = (role) => role === 'admin' || role === 'superadmin'
export const isModPlus = (role) => role === 'moderator' || isAdminPlus(role)

function roleOf(user) {
  const role = user.publicMetadata?.role
  return roles.includes(role) ? role : 'user'
}

export function accountError(res, err) {
  if (err.status === 429) {
    return res.status(429).json({ error: 'The account service is busy. Wait a moment and retry.' })
  }
  if (err.status === 404) {
    return res.status(404).json({ error: 'Account unavailable. Refresh the user list.' })
  }
  // Never echo provider messages, bearer tokens or user records into logs.
  reportClerkError(err)
  const config = err.status === 401 || err.status === 403
  return res.status(503).json({
    error: config
      ? 'Account service access failed. Check the server’s Clerk settings.'
      : 'Could not reach the account service. Please retry.',
  })
}

// Only coalesce simultaneous reads. A completed request cannot grant access on a later one.
export function accountAccess(origins, provider) {
  const secretKey = process.env.CLERK_SECRET_KEY
  const publishableKey = process.env.CLERK_PUBLISHABLE_KEY || process.env.VITE_CLERK_PUBLISHABLE_KEY
  const clerk = provider || (secretKey && publishableKey && createClerkClient({ secretKey, publishableKey }))
  const pending = new Map()
  async function requireAuth(req, res, next) {
    res.set('Cache-Control', 'private, no-store')
    const authorization = req.get('authorization')
    if (!/^Bearer [^\s]+$/i.test(authorization || '')) {
      return res.status(401).json({ error: 'Sign in to continue.' })
    }
    if (!clerk) {
      return res
        .status(503)
        .json({ error: 'Account service is not configured. Check the server’s Clerk keys.' })
    }
    try {
      const request = new Request(new URL('/api', origins[0]), { headers: { authorization } })
      const state = await clerk.authenticateRequest(request, {
        authorizedParties: origins,
        acceptsToken: 'session_token',
      })
      const id = state.isAuthenticated && state.toAuth().userId
      if (!id) return res.status(401).json({ error: 'Session expired or invalid. Sign in again.' })

      if (!pending.has(id)) {
        const lookup = clerk.users.getUser(id).finally(() => pending.delete(id))
        pending.set(id, lookup)
      }
      const user = await pending.get(id)
      if (user.id !== id) return res.status(401).json({ error: 'Account changed. Sign in again.' })
      req.userId = id
      req.userRole = roleOf(user)
      req.displayName = user.firstName || user.username || 'Player'
      req.imageUrl = user.imageUrl
      req.account = {
        id,
        role: req.userRole,
        roleNote: typeof user.publicMetadata?.roleNote === 'string' ? user.publicMetadata.roleNote : '',
        roleChangedAt:
          typeof user.publicMetadata?.roleChangedAt === 'string' ? user.publicMetadata.roleChangedAt : '',
      }
      next()
    } catch (error) {
      accountError(res, error)
    }
  }

  const changing = new Set()
  async function changeRole(req, res) {
    const { userId, role, note = '', expectedRole } = req.body || {}
    if (
      typeof userId !== 'string' ||
      !/^user_[A-Za-z0-9_-]{1,128}$/.test(userId) ||
      !roles.includes(role) ||
      typeof note !== 'string' ||
      note.length > 200
    ) {
      return res.status(400).json({ error: 'Choose a valid account, role and note of up to 200 characters.' })
    }
    if (req.userId === userId) return res.status(403).json({ error: 'You cannot change your own role.' })
    if (changing.has(userId))
      return res.status(409).json({ error: 'A role change is in progress. Refresh the user list.' })
    changing.add(userId)
    try {
      const target = await clerk.users.getUser(userId)
      const current = roleOf(target)
      if (current === 'superadmin')
        return res.status(403).json({ error: 'Super Admin accounts are protected.' })
      if (req.userRole !== 'superadmin' && (isAdminPlus(role) || isAdminPlus(current))) {
        return res.status(403).json({ error: 'Only a Super Admin can grant or change Admin access.' })
      }
      if (current === role) return res.json({ success: true, role })
      if (expectedRole !== undefined && current !== expectedRole) {
        return res.status(409).json({ error: 'This role has already changed. Refresh the user list.' })
      }
      const updated = await clerk.users.updateUserMetadata(userId, {
        publicMetadata: { role, roleChangedAt: new Date().toISOString(), roleNote: note.trim() },
      })
      if (updated.publicMetadata?.role !== role) {
        return res.status(502).json({ error: 'Role change could not be confirmed. Refresh the user list.' })
      }
      res.json({ success: true, role, message: 'Role updated.' })
    } catch (error) {
      accountError(res, error)
    } finally {
      changing.delete(userId)
    }
  }

  async function listUsers(req, res) {
    if (
      ['q', 'limit', 'offset'].some((k) => req.query[k] !== undefined && typeof req.query[k] !== 'string')
    ) {
      return res.status(400).json({ error: 'Enter a single search and page.' })
    }
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 15))
    const offset = Math.max(0, parseInt(req.query.offset, 10) || 0)
    const query = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 128) : ''
    if (!Number.isSafeInteger(offset)) return res.status(400).json({ error: 'Invalid page.' })
    try {
      const result = await clerk.users.getUserList({
        limit,
        offset,
        orderBy: '-created_at',
        query: query || undefined,
      })
      const users = result.data.map((user) => ({
        id: user.id,
        isSelf: user.id === req.userId,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.primaryEmailAddress?.emailAddress || user.emailAddresses?.[0]?.emailAddress,
        username: user.username,
        imageUrl: user.imageUrl,
        role: roleOf(user),
        createdAt: user.createdAt,
        lastSignInAt: user.lastSignInAt,
      }))
      res.json({ users, total: result.totalCount })
    } catch (error) {
      accountError(res, error)
    }
  }

  return { requireAuth, changeRole, listUsers, clerk }
}

function guard(predicate, error) {
  return (req, res, next) =>
    predicate(req.userRole) ? next() : res.status(403).json({ error, role: req.userRole })
}

export const requireMod = guard(isModPlus, 'Moderator access is required.')
export const requireAdmin = guard(isAdminPlus, 'Admin access is required to manage users.')
