import { useAuth } from '@clerk/clerk-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { RoleContext } from '../hooks/useRole'
import { accountRequest } from '../lib/account'

export default function RoleProvider({ children }) {
  const { userId, sessionId, isLoaded, getToken } = useAuth()
  return (
    <Account key={sessionId || userId || 'guest'} userId={userId} ready={isLoaded} getToken={getToken}>
      {children}
    </Account>
  )
}

function Account({ userId, ready, getToken, children }) {
  const [account, setAccount] = useState(null)
  const [error, setError] = useState('')
  const [refreshing, setRefreshing] = useState(false)
  const [revision, setRevision] = useState(0)
  const tokenRef = useRef(getToken)
  tokenRef.current = getToken
  const active = useRef(null)
  const request = useCallback(async (url, options) => {
    try {
      return await accountRequest(tokenRef.current, url, options)
    } catch (err) {
      if (err.status === 403 && err.role) setAccount((previous) => ({ ...previous, role: err.role }))
      if (err.status === 401) {
        setAccount(null)
        setError(err.message)
      }
      throw err
    }
  }, [])

  const refresh = useCallback(
    async (fresh = true) => {
      active.current?.abort()
      const controller = new AbortController()
      active.current = controller
      setRefreshing(true)
      setError('')
      try {
        const next = await request('/api/account', { fresh, signal: controller.signal })
        if (controller.signal.aborted) return
        if (!next.id || next.id !== userId) throw new Error('Account changed. Sign in again.')
        setAccount(next)
        setRevision((v) => v + 1)
        return next
      } catch (err) {
        if (controller.signal.aborted) return
        setAccount(null)
        setError(err.message)
        throw err
      } finally {
        if (!controller.signal.aborted) setRefreshing(false)
      }
    },
    [request, userId],
  )

  useEffect(() => {
    if (ready && userId) refresh(false).catch(() => {})
    return () => active.current?.abort()
  }, [ready, userId, refresh])

  const role = account?.role || 'user'
  const isSuperAdmin = role === 'superadmin'
  const isAdmin = isSuperAdmin || role === 'admin'
  const isModerator = isAdmin || role === 'moderator'
  return (
    <RoleContext.Provider
      value={{
        account,
        userId,
        role,
        isLoaded: ready && Boolean(!userId || account || error),
        isSignedIn: Boolean(userId),
        isSuperAdmin,
        isAdmin,
        isModerator,
        canManageContent: isModerator,
        canManageUsers: isAdmin,
        canGrantAdmin: isSuperAdmin,
        error,
        refreshing,
        refresh,
        request,
        revision,
      }}
    >
      {children}
    </RoleContext.Provider>
  )
}
