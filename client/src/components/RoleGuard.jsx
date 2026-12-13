import { SignInButton } from '@clerk/clerk-react'
import { useRole } from '../hooks/useRole'
import { PageLoader } from './Loader'

export default function RoleGuard({ children, required = 'moderator' }) {
  const { isLoaded, isSignedIn, isModerator, isAdmin, isSuperAdmin, refresh, error, refreshing } = useRole()
  if (!isLoaded) return <PageLoader label="Verifying access" />
  const allowed = { moderator: isModerator, admin: isAdmin, superadmin: isSuperAdmin }[required]
  if (allowed && !error) return children
  return (
    <section className="editorial-shell">
      <div className="state-panel" role="alert">
        <h1 className="section-label">{error ? 'Account check failed' : 'Staff access required'}</h1>
        <p>
          {error ||
            (isSignedIn
              ? 'This account does not have permission to open the panel.'
              : 'Sign in with a staff account.')}
        </p>
        {isSignedIn ? (
          <button className="btn btn-primary" disabled={refreshing} onClick={() => refresh().catch(() => {})}>
            Refresh account
          </button>
        ) : (
          <SignInButton mode="modal">
            <button className="btn btn-primary">Sign in</button>
          </SignInButton>
        )}
      </div>
    </section>
  )
}
