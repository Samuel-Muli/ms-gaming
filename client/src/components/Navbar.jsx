import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import { SignInButton, SignedIn, SignedOut, UserButton } from '@clerk/clerk-react'
import { Gamepad2, RefreshCw, Menu, X, Sun, Moon, Search, ChevronDown } from 'lucide-react'
import { useTheme } from '../context/ThemeContext'
import { useRole, getRoleLabel } from '../hooks/useRole'
import { directories } from '../lib/catalog'
const groups = [
  { title: 'PUBG', category: 'pubg' },
  {
    title: 'Hardware',
    links: [
      ['Gaming phones', '/gaming-phones'],
      ['Laptops & consoles', '/laptops-consoles'],
      ['Compare reviews', '/compare'],
    ],
  },
  { title: 'Events', category: 'event' },
  {
    title: 'Community',
    links: [
      ['All discussions', '/community'],
      ['PUBG strategies', '/community?cat=pubg-strategy'],
      ['Hardware talk', '/community?cat=hardware'],
    ],
  },
]
function links(group) {
  const c = directories[group.category]
  return c
    ? [
        [`All ${group.title}`, c.path],
        ...Object.entries(c.filters).map(([id, [name]]) => [name, `${c.path}?filter=${id}`]),
      ]
    : group.links
}
function Group({ group, onNavigate }) {
  const [open, setOpen] = useState(false)
  const root = useRef(null),
    trigger = useRef(null)
  const location = useLocation()
  useEffect(() => setOpen(false), [location])
  useEffect(() => {
    if (!open) return
    const close = (e) => {
      if (!root.current?.contains(e.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [open])
  return (
    <div
      className="nav-group"
      ref={root}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          setOpen(false)
          trigger.current?.focus()
        }
      }}
    >
      <button className="nav-trigger" ref={trigger} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {group.title}
        <ChevronDown size={14} />
      </button>
      {open && (
        <div className="nav-dropdown">
          {links(group).map(([name, path]) => (
            <Link
              key={path}
              to={path}
              onClick={() => {
                setOpen(false)
                onNavigate?.()
              }}
            >
              {name}
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
export default function Navbar() {
  const dialog = useRef(null),
    menu = useRef(null)
  const { isDark, toggle } = useTheme()
  const { isModerator, refresh, refreshing } = useRole()
  const [roleMessage, setRoleMessage] = useState('')
  const refreshRole = async () => {
    if (dialog.current?.open) dialog.current.close()
    setRoleMessage('')
    try {
      const account = await refresh()
      if (account) setRoleMessage('Account refreshed · ' + getRoleLabel(account.role))
    } catch (error) {
      setRoleMessage(error.message)
    }
  }
  const navigate = useNavigate(),
    location = useLocation()
  const [open, setOpen] = useState(false)
  const close = () => {
    dialog.current?.close()
    setOpen(false)
  }
  useEffect(() => {
    close()
  }, [location])
  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [open])
  const search = (e) => {
    e.preventDefault()
    const q = new FormData(e.currentTarget).get('q').trim()
    navigate(`/search${q ? '?q=' + encodeURIComponent(q) : ''}`)
    close()
  }
  const auth = (
    <>
      <SignedOut>
        <SignInButton mode="modal">
          <button className="btn btn-primary">Sign in</button>
        </SignInButton>
      </SignedOut>
      <SignedIn>
        <UserButton />
        <button
          className="icon-action"
          aria-label="Refresh account role"
          title="Refresh account role"
          disabled={refreshing}
          onClick={refreshRole}
        >
          <RefreshCw size={17} className={refreshing ? 'animate-spin' : ''} />
        </button>
      </SignedIn>
    </>
  )
  const admin = isModerator && (
    <NavLink to={`/${import.meta.env.VITE_ADMIN_PATH || 'ctrl-panel-x9m2f7'}`}>Admin</NavLink>
  )
  return (
    <header className="site-header">
      <div className="nav-shell">
        <Link className="brand" to="/">
          <span className="brand-emblem">
            <Gamepad2 size={25} strokeWidth={2.5} />
          </span>
          <span>
            MS <b>GAMING</b>
          </span>
        </Link>
        <nav className="desktop-nav" aria-label="Main navigation">
          <NavLink to="/" end>
            Home
          </NavLink>
          {groups.map((g) => (
            <Group key={g.title} group={g} />
          ))}
          <NavLink to="/bookmarks">Saved</NavLink>
          {admin}
        </nav>
        <div className="nav-actions">
          <Link className="icon-action" to="/search" aria-label="Search">
            <Search size={20} />
          </Link>
          <button
            className="icon-action"
            aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
            onClick={toggle}
          >
            {isDark ? <Sun size={20} /> : <Moon size={20} />}
          </button>
          <div className="desktop-auth">{auth}</div>
          <button
            ref={menu}
            className="icon-action mobile-trigger"
            aria-label="Open navigation"
            aria-expanded={open}
            onClick={() => {
              dialog.current.showModal()
              setOpen(true)
            }}
          >
            <Menu size={22} />
          </button>
        </div>
      </div>
      <dialog
        className="mobile-drawer"
        ref={dialog}
        aria-label="Navigation menu"
        onClose={() => {
          setOpen(false)
          menu.current?.focus()
        }}
        onClick={(e) => {
          if (e.target === dialog.current) {
            const r = e.currentTarget.getBoundingClientRect()
            if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
              close()
          }
        }}
      >
        <div className="drawer-header">
          <strong>M S GAMING</strong>
          <button className="icon-action" aria-label="Close navigation" onClick={close}>
            <X />
          </button>
        </div>
        <form className="drawer-search" onSubmit={search}>
          <input className="input" name="q" aria-label="Search gaming content" placeholder="Search…" />
          <button className="icon-action" aria-label="Submit search">
            <Search />
          </button>
        </form>
        <nav aria-label="Mobile navigation">
          <NavLink to="/" end>
            Home
          </NavLink>
          {groups.map((g) => (
            <Group key={g.title} group={g} onNavigate={close} />
          ))}
          <Link to="/bookmarks">Saved articles</Link>
          {admin}
        </nav>
        <div className="drawer-header">{auth}</div>
      </dialog>
      {roleMessage && (
        <div className="role-feedback" role="status">
          {roleMessage}
          <button onClick={() => setRoleMessage('')} aria-label="Dismiss account message">
            ×
          </button>
        </div>
      )}
    </header>
  )
}
