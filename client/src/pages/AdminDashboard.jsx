import { useEffect, useRef, useState } from 'react'
import {
  Shield,
  Users,
  FileText,
  MessageSquare,
  Trash2,
  Pin,
  RefreshCw,
  LockKeyhole,
  Search,
  X,
  ChevronDown,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import RoleGuard from '../components/RoleGuard'
import { PageLoader } from '../components/Loader'
import { useRole, getRoleBadgeClass, getRoleLabel } from '../hooks/useRole'

const PAGE_SIZE = 15
const roleDetails = [
  ['superadmin', 'Assign staff roles and manage the community. Super Admin accounts are protected.'],
  ['admin', 'Promote members to moderator, remove moderator access and manage posts.'],
  ['moderator', 'Pin posts and moderate community discussions and article comments.'],
  ['user', 'Post, comment, like and save articles.'],
]

function playerName(player) {
  return (
    [player.firstName, player.lastName].filter(Boolean).join(' ') ||
    player.username ||
    player.email ||
    'Player'
  )
}

function RoleEditor({ player, onChanged }) {
  const { isSuperAdmin, request, userId } = useRole()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const modal = useRef(null)
  const locked =
    userId === player.id || player.role === 'superadmin' || (player.role === 'admin' && !isSuperAdmin)
  const badge = 'badge ' + getRoleBadgeClass(player.role)
  if (locked)
    return (
      <span className={badge}>
        <LockKeyhole size={13} />
        {getRoleLabel(player.role)}
      </span>
    )

  async function save(event) {
    event.preventDefault()
    if (saving) return
    const values = new FormData(event.currentTarget)
    setError('')
    setSaving(true)
    try {
      const result = await request('/api/admin/set-role', {
        method: 'POST',
        body: JSON.stringify({
          userId: player.id,
          role: values.get('role'),
          expectedRole: player.role,
          note: values.get('note').trim(),
        }),
      })
      modal.current?.close()
      onChanged(player, result.role)
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <button
        className={badge + ' edit-role'}
        aria-label={'Edit role for ' + playerName(player)}
        onClick={() => {
          setError('')
          modal.current.showModal()
        }}
      >
        {getRoleLabel(player.role)} <ChevronDown size={14} />
      </button>
      <dialog
        ref={modal}
        className="role-dialog"
        aria-label="Change player role"
        onCancel={(event) => {
          if (saving) event.preventDefault()
        }}
      >
        <form onSubmit={save} key={player.role}>
          <div className="section-heading">
            <h2>Change role</h2>
            <button
              type="button"
              disabled={saving}
              className="icon-action"
              aria-label="Close"
              onClick={() => modal.current.close()}
            >
              <X size={18} />
            </button>
          </div>
          <p>
            {playerName(player)} · {getRoleLabel(player.role)}
          </p>
          <label>
            New role
            <select className="input" name="role" required defaultValue="" disabled={saving}>
              <option disabled value="">
                Select a role
              </option>
              {roleDetails
                .filter(
                  ([role]) => role !== player.role && (isSuperAdmin || ['moderator', 'user'].includes(role)),
                )
                .map(([role]) => (
                  <option key={role} value={role}>
                    {getRoleLabel(role)}
                  </option>
                ))}
            </select>
          </label>
          {isSuperAdmin && <small>Super Admin access can only be revoked in Clerk.</small>}
          <label>
            Optional note for this player
            <textarea className="input" name="note" rows="3" maxLength={200} disabled={saving} />
          </label>
          {error && (
            <p role="alert" className="text-g-red">
              {error}
            </p>
          )}
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Saving…' : 'Save role'}
          </button>
        </form>
      </dialog>
    </>
  )
}

function usePanel(url) {
  const { request, revision } = useRole()
  const [state, setState] = useState({})
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!url) return
    const controller = new AbortController()
    const { signal } = controller
    setState({ url, loading: true })
    request(url, { signal })
      .then((data) => {
        if (!signal.aborted) setState({ url, data })
      })
      .catch((error) => {
        if (!signal.aborted) setState({ url, error: error.message })
      })
    return () => controller.abort()
  }, [url, revision, attempt, request])
  return {
    ...(state.url === url ? state : { loading: true }),
    retry: () => setAttempt((n) => n + 1),
    update: (fn) =>
      setState((prev) => (prev.data && prev.url === url ? { ...prev, data: fn(prev.data) } : prev)),
  }
}

function PanelStatus({ panel, label }) {
  if (panel.error)
    return (
      <div className="state-panel" role="alert">
        <p>{panel.error}</p>
        <button className="btn btn-ghost" onClick={panel.retry}>
          Retry
        </button>
      </div>
    )
  return panel.loading ? <PageLoader label={label} /> : null
}

function Dashboard() {
  const { role, isAdmin, refresh, refreshing, request, userId } = useRole()
  const [tab, setTab] = useState('overview')
  const [input, setInput] = useState('')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)
  const [feedback, setFeedback] = useState('')
  const [playerCount, setPlayerCount] = useState(null)
  const [busy, setBusy] = useState(false)
  const stats = usePanel('/api/admin/stats' + (isAdmin ? '?countsOnly=true' : ''))
  const params = new URLSearchParams({ limit: PAGE_SIZE, offset: page * PAGE_SIZE, q: query })
  // Start the first page alongside overview data so switching tabs reuses it.
  const users = usePanel(isAdmin ? '/api/admin/users?' + params : null)
  const posts = usePanel(tab === 'content' ? '/api/admin/recent-posts' : null)

  useEffect(() => {
    const timeout = setTimeout(() => {
      setQuery(input.trim())
      setPage(0)
    }, 300)
    return () => clearTimeout(timeout)
  }, [input])
  useEffect(() => {
    if (!query && users.data) setPlayerCount(users.data.total)
  }, [query, users.data])

  function changed(player, newRole) {
    users.update((data) => ({
      ...data,
      users: data.users.map((p) => (p.id === player.id ? { ...p, role: newRole } : p)),
    }))
    setFeedback(playerName(player) + ' is now ' + getRoleLabel(newRole) + '.')
  }

  async function moderate(post, pin) {
    if (busy || (!pin && !confirm('Delete this post?'))) return
    setBusy(true)
    setFeedback('')
    try {
      const result = await request('/api/posts/' + post._id + (pin ? '/pin' : ''), {
        method: pin ? 'POST' : 'DELETE',
      })
      posts.update((items) =>
        pin
          ? items.map((p) => (p._id === post._id ? { ...p, isPinned: result.isPinned } : p))
          : items.filter((p) => p._id !== post._id),
      )
      if (!pin) stats.retry()
      setFeedback(pin ? 'Pin status updated.' : 'Post deleted.')
    } catch (err) {
      setFeedback(err.message)
    } finally {
      setBusy(false)
    }
  }

  const tabs = [
    ['overview', 'Overview', Shield],
    ...(isAdmin ? [['users', 'Users', Users]] : []),
    ['content', 'Content', FileText],
  ]
  const total = users.data?.total || 0
  const waiting = input.trim() !== query

  return (
    <div className="editorial-shell staff-panel">
      <header className="directory-heading staff-heading">
        <div>
          <span className="eyebrow">
            <Shield size={15} /> {getRoleLabel(role)}
          </span>
          <h1>Admin panel</h1>
        </div>
        <button
          className="btn btn-ghost"
          disabled={refreshing}
          onClick={async () => {
            setFeedback('')
            try {
              if (await refresh()) setFeedback('Account refreshed.')
            } catch (err) {
              setFeedback(err.message)
            }
          }}
        >
          <RefreshCw size={16} className={refreshing ? 'animate-spin' : ''} />
          Refresh account
        </button>
      </header>
      <div className="filter-bar staff-tabs">
        {tabs.map(([id, label, Icon]) => (
          <button
            key={id}
            className="filter-chip"
            aria-pressed={tab === id}
            onClick={() => {
              setFeedback('')
              setTab(id)
            }}
          >
            <Icon size={16} />
            {label}
          </button>
        ))}
      </div>
      {feedback && (
        <div className="staff-feedback" role="status">
          {feedback}
          <button className="icon-action" onClick={() => setFeedback('')} aria-label="Dismiss">
            <X size={16} />
          </button>
        </div>
      )}
      {tab === 'overview' && (
        <>
          <PanelStatus panel={stats} label="Loading overview" />
          {isAdmin && users.error && <PanelStatus panel={users} />}
          <div className="staff-stats">
            {[
              [Users, 'Total users', isAdmin ? playerCount : stats.data?.users],
              [FileText, 'Community posts', stats.data?.posts],
              [MessageSquare, 'Comments', stats.data?.comments],
            ].map(([Icon, label, value]) => (
              <div key={label} className="stat-card">
                <Icon size={22} />
                <strong>{value ?? '—'}</strong>
                <span>{label}</span>
              </div>
            ))}
          </div>
          <section className="gaming-card staff-list">
            <h2>Role permissions</h2>
            {roleDetails.map(([key, desc]) => (
              <div key={key} className="role-line">
                <span className={'badge ' + getRoleBadgeClass(key)}>{getRoleLabel(key)}</span>
                <p>{desc}</p>
              </div>
            ))}
          </section>
        </>
      )}
      {tab === 'users' && isAdmin && (
        <>
          <div className="staff-search">
            <label>
              <Search size={19} />
              <input
                type="search"
                aria-label="Search users"
                placeholder="Search by name, username or email"
                className="input"
                maxLength={128}
                value={input}
                onChange={(event) => setInput(event.target.value)}
              />
            </label>
            <button className="btn btn-ghost" onClick={users.retry} disabled={users.loading || waiting}>
              Refresh list
            </button>
          </div>
          {waiting ? (
            <PageLoader label="Searching users" />
          ) : (
            <PanelStatus panel={users} label="Loading users" />
          )}
          {!waiting && users.data && (
            <>
              <div className="gaming-card staff-list">
                {users.data.users.map((player) => (
                  <div key={player.id} className="player-row">
                    <div className="player-identity">
                      {player.imageUrl ? (
                        <img src={player.imageUrl} loading="lazy" alt="" />
                      ) : (
                        <span>
                          <Users size={18} />
                        </span>
                      )}
                      <div>
                        <strong>
                          {playerName(player)}
                          {player.id === userId && ' (you)'}
                        </strong>
                        <small>{player.email || player.username || 'No email'}</small>
                      </div>
                    </div>
                    <span className="join-date">
                      {player.createdAt ? 'Joined ' + new Date(player.createdAt).toLocaleDateString() : ''}
                    </span>
                    <RoleEditor player={player} onChanged={changed} />
                  </div>
                ))}
                {!users.data.users.length && <p className="py-5">No users found.</p>}
              </div>
              <nav className="pagination" aria-label="User pages">
                <button className="btn btn-ghost" disabled={!page} onClick={() => setPage(page - 1)}>
                  Previous
                </button>
                <span>
                  {total ? page * PAGE_SIZE + 1 : 0}–{Math.min(total, (page + 1) * PAGE_SIZE)} of {total}
                </span>
                <button
                  className="btn btn-ghost"
                  disabled={(page + 1) * PAGE_SIZE >= total}
                  onClick={() => setPage(page + 1)}
                >
                  Next
                </button>
              </nav>
            </>
          )}
        </>
      )}
      {tab === 'content' && (
        <>
          <PanelStatus panel={posts} label="Loading posts" />
          {posts.data && (
            <div className="gaming-card staff-list">
              <h2>Recent posts</h2>
              {posts.data.map((post) => (
                <div key={post._id} className="staff-post">
                  <Link to={'/community/' + post._id}>
                    <strong>{post.title || post.content?.slice(0, 100) || 'Media post'}</strong>
                    <small>
                      {post.authorName} · {post.category} · {new Date(post.createdAt).toLocaleDateString()}
                    </small>
                  </Link>
                  <button
                    className="icon-action"
                    aria-label={post.isPinned ? 'Unpin' : 'Pin'}
                    aria-pressed={post.isPinned}
                    disabled={busy}
                    onClick={() => moderate(post, true)}
                  >
                    <Pin size={18} />
                  </button>
                  <button
                    className="icon-action"
                    aria-label="Delete post"
                    disabled={busy}
                    onClick={() => moderate(post, false)}
                  >
                    <Trash2 size={18} />
                  </button>
                </div>
              ))}
              {!posts.data.length && <p>No posts to display.</p>}
            </div>
          )}
        </>
      )}
    </div>
  )
}

export default function AdminDashboard() {
  const { role } = useRole()
  return (
    <RoleGuard required="moderator">
      <Dashboard key={role} />
    </RoleGuard>
  )
}
