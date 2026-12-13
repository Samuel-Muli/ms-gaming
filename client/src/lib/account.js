// Renew once only when the server rejected the session before handling the request.
export async function accountRequest(getToken, url, { fresh = false, signal, ...options } = {}) {
  const controller = new AbortController()
  const cancel = () => controller.abort()
  const timer = setTimeout(cancel, 15000)
  signal?.addEventListener('abort', cancel, { once: true })
  if (signal?.aborted) cancel()
  try {
    for (let attempt = 0; attempt < 2; attempt++) {
      const token = await Promise.race([
        getToken({ skipCache: fresh || attempt > 0 }),
        new Promise((_, reject) => {
          if (controller.signal.aborted) reject(controller.signal.reason)
          else
            controller.signal.addEventListener('abort', () => reject(controller.signal.reason), {
              once: true,
            })
        }),
      ])
      if (!token) throw new Error('Session unavailable. Sign in again.')
      const response = await fetch(url, {
        ...options,
        signal: controller.signal,
        cache: 'no-store',
        headers: {
          ...(options.body ? { 'Content-Type': 'application/json' } : {}),
          Authorization: 'Bearer ' + token,
        },
      })
      if (response.status === 401 && !fresh && !attempt) continue
      const data = await response.json().catch(() => null)
      if (response.ok && data) return data
      const error = new Error(data?.error || 'Account request failed. Check the connection and retry.')
      error.status = response.status
      error.role = data?.role
      throw error
    }
  } catch (error) {
    if (signal?.aborted) throw error
    if (controller.signal.aborted)
      throw new Error(
        options.body
          ? 'The request timed out. Refresh the list to confirm the change.'
          : 'Account service timed out. Please retry.',
      )
    if (error instanceof TypeError)
      throw new Error('Could not reach the account service. Check your connection.')
    throw error
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', cancel)
  }
}
