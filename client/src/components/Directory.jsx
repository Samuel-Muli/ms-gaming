import { useSearchParams, Link, useLocation, useNavigate } from 'react-router-dom'
import { Helmet } from 'react-helmet-async'
import { directories } from '../lib/catalog'
import { useContentList } from '../lib/content'
import ContentState from './ContentState'
import ArticleCard from './ArticleCard'
export default function Directory({ category }) {
  const [params] = useSearchParams()
  const config = directories[category]
  const { hash, pathname } = useLocation()
  const navigate = useNavigate()
  const q = params.get('q') || '',
    filter = params.get('filter') || (category === 'laptop' ? hash.slice(1) : ''),
    sort = params.get('sort') || 'latest',
    page = Math.min(10000, Math.max(1, Math.floor(Number(params.get('page'))) || 1))
  const selected = filter && config && Object.hasOwn(config.filters, filter) ? filter : ''
  const result = useContentList({ category, q, filter: selected, sort, page, limit: 12 })
  const update = (key, value) => {
    const next = new URLSearchParams(params)
    if (key !== 'filter' && selected) next.set('filter', selected)
    if (value) next.set(key, value)
    else next.delete(key)
    if (key !== 'page') next.delete('page')
    navigate({ pathname, search: next.toString(), hash: '' })
  }
  return (
    <div className="editorial-shell">
      <Helmet>
        <title>{config?.title || 'Explore gaming'} | M S Gaming</title>
      </Helmet>
      <header className="directory-heading">
        <span className="eyebrow">M S GAMING / EXPLORE</span>
        <h1>{config?.title || 'Search gaming content'}</h1>
        <p>
          {{
            pubg: 'Browse updates, squad guides and tournament coverage.',
            phone: 'Compare gaming phones by platform, budget and performance.',
            laptop: 'Find laptop reviews, console comparisons and PC builds.',
          }[category] || 'Find stories across PUBG Mobile, hardware and events.'}
        </p>
      </header>
      <form
        className="catalog-tools"
        onSubmit={(e) => {
          e.preventDefault()
          update('q', new FormData(e.currentTarget).get('q').trim())
        }}
      >
        <input
          key={q}
          className="input"
          name="q"
          defaultValue={q}
          placeholder="Search titles, topics and tags"
          aria-label="Search articles"
          maxLength={120}
        />
        <button className="btn btn-primary">Search</button>
        <label className="sort-control">
          Sort{' '}
          <select className="input" value={sort} onChange={(e) => update('sort', e.target.value)}>
            <option value="latest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="title">Title A–Z</option>
          </select>
        </label>
      </form>
      {config ? (
        <div className="filter-bar" aria-label="Article categories">
          {[['', 'All'], ...Object.entries(config.filters).map(([id, [label]]) => [id, label])].map(
            ([id, label]) => (
              <button
                className="filter-chip"
                id={id || undefined}
                key={id}
                aria-pressed={selected === id}
                onClick={() => update('filter', id)}
              >
                {label}
              </button>
            ),
          )}
        </div>
      ) : (
        <div className="filter-bar">
          {Object.entries(directories).map(([id, c]) => (
            <Link key={id} className="filter-chip" to={`${c.path}${q ? `?q=${encodeURIComponent(q)}` : ''}`}>
              {c.title}
            </Link>
          ))}
        </div>
      )}
      {['phone', 'laptop'].includes(category) && (
        <Link className="btn btn-ghost mb-5" to={`/compare?category=${category}`}>
          Compare hardware reviews
        </Link>
      )}
      <p className="result-count" aria-live="polite">
        {!result.loading && !result.error ? `${result.total} results` : ''}
      </p>
      <ContentState {...result} empty={!result.items.length} />
      {!result.loading && !result.error && (
        <div className="editorial-grid">
          {result.items.map((item) => (
            <ArticleCard key={item.slug} article={item} />
          ))}
        </div>
      )}
      {!result.loading && !result.error && (result.pages > 1 || page > 1) && (
        <nav className="pagination" aria-label="Article pagination">
          <button
            className="btn btn-ghost"
            disabled={page <= 1}
            onClick={() => update('page', String(page - 1))}
          >
            Previous
          </button>
          <span>
            Page {page} of {result.pages}
          </span>
          <button
            className="btn btn-ghost"
            disabled={page >= result.pages}
            onClick={() => update('page', String(page + 1))}
          >
            Next
          </button>
        </nav>
      )}
    </div>
  )
}
