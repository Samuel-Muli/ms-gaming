// Local editorial illustrations also work for previously synced stories.
const artwork = {
  'bentley-speed-drift-2026': 'drift',
  'bonus-pass-pdp-spin-december-2026': 'pass',
  'cryoveil-witch-gilt-groza-preview': 'ice',
  'cyber-week-pubg-mobile-2026': 'crate',
  'erangel-subzero-arctic-chronicles-squad-guide': 'subzero',
  'godzilla-returns-2026': 'titan',
  'greatwolf-fenrir-gilt-2026': 'wolf',
  'pmgc-2026-istanbul-group-stage-viewing-guide': 'trophy',
  'redmagic-12-pro-global-pubg-buying-guide': 'phone',
}

export function coverFor(article) {
  if (article.thumbUrl) return article.thumbUrl
  if (Object.hasOwn(artwork, article.slug)) return '/art/' + artwork[article.slug] + '.webp'
  return null
}
