import { Outlet, useLocation } from 'react-router-dom'
import { useEffect } from 'react'
import { Helmet } from 'react-helmet-async'
import { useTheme } from '../context/ThemeContext'
import Navbar from './Navbar'
import Footer from './Footer'

export default function Layout() {
  const { pathname, hash, search } = useLocation()
  const { theme } = useTheme()

  useEffect(() => {
    if (!hash) {
      window.scrollTo({ top: 0, behavior: 'instant' })
      return
    }
    let id
    try {
      id = decodeURIComponent(hash.slice(1))
    } catch {
      return
    }
    const scroll = () => {
      const target = document.getElementById(id)
      if (target) {
        target.scrollIntoView()
        return true
      }
      return false
    }
    if (scroll()) return
    const observer = new MutationObserver(() => {
      if (scroll()) observer.disconnect()
    })
    observer.observe(document.body, { childList: true, subtree: true })
    return () => observer.disconnect()
  }, [pathname, hash, search])

  // Apply theme vars to the root html element
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
  }, [theme])

  return (
    <div className="min-h-screen flex flex-col" style={{ background: 'var(--bg)', color: 'var(--text)' }}>
      {/* Site-wide defaults — mirrors index.html so client-side route
          changes (which don't reload index.html) still get sensible
          tags on pages that don't set their own <Helmet>. Any page that
          renders its own <Helmet> (e.g. Article.jsx) overrides these. */}
      <Helmet>
        <title>M S Gaming</title>
        <meta name="description" content="M S Gaming — PUBG Community & Gaming Hub by 【M。S】" />
        <meta property="og:title" content="M S Gaming" />
        <meta property="og:description" content="M S Gaming — PUBG Community & Gaming Hub by 【M。S】" />
        <meta property="og:type" content="website" />
        <meta property="og:image" content="/uploads/social-preview.svg" />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content="M S Gaming" />
        <meta name="twitter:description" content="M S Gaming — PUBG Community & Gaming Hub by 【M。S】" />
      </Helmet>

      <a
        className="skip-link"
        href="#main-content"
        onClick={(e) => {
          e.preventDefault()
          const main = document.getElementById('main-content')
          main?.focus()
          main?.scrollIntoView()
        }}
      >
        Skip to content
      </a>
      <Navbar />
      <main id="main-content" tabIndex={-1} className="flex-1">
        <div key={pathname} className="game-page">
          <Outlet />
        </div>
      </main>
      <Footer />
    </div>
  )
}
