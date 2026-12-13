import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, CalendarDays, Clock, Gamepad2, Laptop, Smartphone, Star } from 'lucide-react'
import { articleHref } from '../lib/catalog'
import { coverFor } from '../lib/artwork'

const categories = {
  pubg: ['PUBG Mobile', Gamepad2],
  laptop: ['Hardware', Laptop],
  phone: ['Mobile', Smartphone],
  event: ['Event', CalendarDays],
}

export default function ArticleCard({ article, highlight = false }) {
  const [failed, setFailed] = useState(null)
  const image = coverFor(article)
  const [category, Icon] = categories[article.category] || categories.pubg
  const date = new Date(article.publishedAt)
  const published = Number.isNaN(date.getTime())
    ? article.publishedAt
    : date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
  return (
    <Link to={articleHref(article)} className={'story-link theme-' + article.category}>
      <article className="story-card">
        <div className="story-cover">
          {image && image !== failed ? (
            <img src={image} alt="" loading="lazy" decoding="async" onError={() => setFailed(image)} />
          ) : (
            <div className="cover-symbol" aria-hidden="true">
              <Icon size={72} strokeWidth={1.2} />
            </div>
          )}
          <span className="story-type">{category}</span>
          {highlight && (
            <span className="story-star" aria-label="Featured">
              <Star size={16} fill="currentColor" />
            </span>
          )}
        </div>
        <div className="story-copy">
          <div className="story-meta">
            <time dateTime={article.publishedAt}>{published}</time>
            <span>
              <Clock size={13} />
              {article.readTime} min read
            </span>
          </div>
          <h3>{article.title}</h3>
          <p className="line-clamp-2">{article.excerpt}</p>
          <div className="story-footer">
            <span>{article.tags?.[0] || article.author}</span>
            <ArrowUpRight size={19} />
          </div>
        </div>
      </article>
    </Link>
  )
}
