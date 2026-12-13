export const directories = {
  pubg: {
    title: 'PUBG articles',
    path: '/pubg-articles',
    articlePath: '/articles',
    filters: {
      updates: ['Updates', ['update', 'version', 'season', 'anniversary']],
      weapons: ['Weapons & meta', ['weapon', 'meta', 'loadout']],
      strategy: [
        'Strategy & guides',
        ['strategy', 'guide', 'tips', 'gyroscope', 'settings', 'fps', 'controller', 'metro royale'],
      ],
      events: ['Events & esports', ['event', 'esports', 'pmgc', 'pmwc', 'tournament']],
      pass: ['Royale & Bonus Pass', ['royale pass', 'bonus pass']],
      collabs: ['Collaborations', ['collaboration', 'godzilla', 'aespa', 'pownin']],
      spins: ['Gilt spins & crates', ['gilt', 'spin', 'crate', 'lucky draw']],
      suits: ['X-Suits', ['x-suit', 'xsuit']],
      prize: ['Prize Paths', ['prize path']],
      drift: ['Speed Drift', ['speed drift', 'speed drifters', 'vehicle skin']],
    },
  },
  phone: {
    title: 'Gaming phones',
    path: '/gaming-phones',
    articlePath: '/gaming-phones',
    filters: {
      android: ['Android', ['android']],
      iphone: ['iPhone / iOS', ['iphone', 'ios', 'apple']],
      flagship: ['Flagship', ['flagship', 'rog phone', 'redmagic']],
      budget: ['Budget', ['budget', 'infinix', 'tecno', 'poco']],
      guide: ['Buying guides', ['buying guide', 'ranked']],
    },
  },
  laptop: {
    title: 'Laptops & consoles',
    path: '/laptops-consoles',
    articlePath: '/laptops-consoles',
    filters: {
      laptops: ['Laptops', ['laptop', 'zephyrus']],
      consoles: ['Consoles', ['console', 'playstation', 'ps5', 'xbox', 'nintendo', 'switch']],
      'pc-builds': ['PC builds', ['pc build', 'desktop', 'custom pc']],
    },
  },
  event: {
    title: 'Events',
    path: '/upcoming-games',
    articlePath: '/upcoming-games',
    filters: {
      tournaments: ['Tournaments', ['tournament', 'esports', 'pmgc', 'pmwc', 'qualifier']],
      pubg: ['PUBG updates', ['pubg', 'update', 'season']],
      expos: ['Expos', ['expo', 'gamescom', 'showcase']],
      releases: ['Releases', ['release', 'launch', 'drop']],
    },
  },
}
export const articleHref = (item) =>
  `${directories[item.category]?.articlePath || '/articles'}/${encodeURIComponent(item.slug)}`
export const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
export function buildContentQuery({ category, featured, q, filter, sort, page, limit } = {}) {
  const query = {}
  if (typeof category === 'string' && Object.hasOwn(directories, category)) query.category = category
  if (featured === 'true' || featured === 'false') query.featured = featured === 'true'
  const clauses = []
  const keywords =
    query.category && typeof filter === 'string' && Object.hasOwn(directories[query.category].filters, filter)
      ? directories[query.category].filters[filter][1]
      : null
  const search = typeof q === 'string' ? q.trim().slice(0, 120).split(/\s+/).filter(Boolean).slice(0, 8) : []
  const match = (pattern) => ({
    $or: ['title', 'excerpt', 'tags'].map((field) => ({ [field]: { $regex: pattern, $options: 'i' } })),
  })
  // The calendar owns event articles. Include those entries in the corresponding PUBG topics.
  if (
    query.category === 'pubg' &&
    typeof filter === 'string' &&
    ['collabs', 'events', 'spins', 'drift', 'suits', 'prize', 'pass'].includes(filter)
  ) {
    query.category = { $in: ['pubg', 'event'] }
  }
  if (keywords) clauses.push(match(keywords.map(escapeRegex).join('|')))
  for (const word of search) clauses.push(match(escapeRegex(word)))
  if (clauses.length) query.$and = clauses
  const order =
    sort === 'oldest'
      ? { publishedAt: 1, slug: 1 }
      : sort === 'title'
        ? { title: 1, slug: 1 }
        : { publishedAt: -1, slug: 1 }
  const integer = (v, fallback, max) =>
    Number.isFinite(Number(v)) && Number(v) >= 1 ? Math.min(Math.floor(Number(v)), max) : fallback
  return { query, order, page: integer(page, 1, 10000), limit: integer(limit, 24, 500) }
}
