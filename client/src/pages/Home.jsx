import { Link } from 'react-router-dom'
import { Helmet } from 'react-helmet-async'
import {
  ArrowRight,
  ChevronRight,
  Users,
  Crosshair,
  CalendarDays,
  Smartphone,
  Monitor,
  Radio,
} from 'lucide-react'
import ArticleCard from '../components/ArticleCard'
import ContentState from '../components/ContentState'
import PlayerCard from '../components/PlayerCard'
import { useContentList } from '../lib/content'

function Stories({ title, icon: Icon, path, result, items = result.items }) {
  return (
    <section className="home-section">
      <div className="section-heading">
        <h2>
          <Icon size={23} aria-hidden="true" />
          {title}
        </h2>
        <Link to={path}>
          View all <ChevronRight size={16} />
        </Link>
      </div>
      <ContentState {...result} empty={!items.length} />
      <div className="editorial-grid">
        {items.map((article) => (
          <ArticleCard key={article.slug} article={article} highlight={article.featured} />
        ))}
      </div>
    </section>
  )
}

export default function Home() {
  const latest = useContentList({ limit: 6 })
  const phones = useContentList({ category: 'phone', limit: 3 })
  const gear = useContentList({ category: 'laptop', limit: 3 })
  const events = useContentList({ category: 'event', limit: 9 })
  const latestSlugs = new Set(latest.items.map((a) => a.slug))
  const moreEvents = events.items.filter((a) => !latestSlugs.has(a.slug)).slice(0, 3)
  return (
    <div className="editorial-shell home-shell">
      <Helmet>
        <title>MS Gaming — PUBG Mobile, gear and community</title>
      </Helmet>
      <section className="drop-zone">
        <img
          src="/art/drop.webp"
          srcSet="/art/drop-small.webp 920w, /art/drop.webp 1840w"
          sizes="(max-width: 720px) 900px, 1240px"
          fetchPriority="high"
          alt=""
          className="drop-art"
        />
        <div className="drop-copy">
          <span className="eyebrow">
            <Crosshair size={15} /> PUBG Mobile community
          </span>
          <h1>
            Drop in.
            <br />
            <em>Stay ahead.</em>
          </h1>
          <p>Catch the latest events, compare gaming gear and find your next squad.</p>
          <div className="drop-actions">
            <Link className="btn btn-primary" to="/pubg-articles">
              Explore PUBG <ArrowRight size={17} />
            </Link>
            <Link className="btn btn-ghost" to="/community">
              <Users size={17} />
              Community
            </Link>
          </div>
        </div>
      </section>
      <Stories title="Latest drops" icon={Radio} path="/search" result={latest} />
      <Stories title="Gaming phones" icon={Smartphone} path="/gaming-phones" result={phones} />
      <Stories title="Laptops & consoles" icon={Monitor} path="/laptops-consoles" result={gear} />
      <Stories
        title="More events"
        icon={CalendarDays}
        path="/upcoming-games"
        result={events}
        items={moreEvents.length ? moreEvents : events.items.slice(0, 3)}
      />
      <section className="founder-panel gaming-card">
        <PlayerCard />
        <div>
          <span className="eyebrow">Meet the founder</span>
          <h2>【M。S】</h2>
          <p>
            Active PUBG player, squad leader and founder of MS Gaming. Whether you’re pushing ranked or just
            getting started, you’re welcome here.
          </p>
          <Link className="btn btn-primary" to="/community">
            Join the squad <ArrowRight size={17} />
          </Link>
        </div>
      </section>
    </div>
  )
}
