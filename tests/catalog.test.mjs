import test from 'node:test'
import assert from 'node:assert/strict'
import { buildContentQuery, articleHref, directories } from '../client/src/lib/catalog.js'
import { eventRange, eventStatus } from '../client/src/lib/eventDates.js'
test('safe literal search, filters and paging', () => {
  const r = buildContentQuery({
    category: 'pubg',
    filter: 'collabs',
    q: '[a] .*',
    page: '2',
    limit: '12',
    sort: 'oldest',
  })
  assert.deepEqual(r.query.category, { $in: ['pubg', 'event'] })
  assert.equal(r.page, 2)
  assert.equal(r.limit, 12)
  assert.equal(r.query.$and[1].$or[0].title.$regex, '\\[a\\]')
  assert.equal(r.query.$and[2].$or[0].title.$regex, '\\.\\*')
  assert.deepEqual(r.order, { publishedAt: 1, slug: 1 })
})
test('bounded pagination and non-string input', () => {
  const r = buildContentQuery({ category: { x: 1 }, q: ['x'], limit: '99999', page: '-1' })
  assert.deepEqual(r.query, {})
  assert.equal(r.limit, 500)
  assert.equal(r.page, 1)
})
test('all existing article URL families', () => {
  for (const [category, d] of Object.entries(directories))
    assert.equal(articleHref({ category, slug: 'x' }), d.articlePath + '/x')
})
test('explicit dates including year boundary', () => {
  assert.deepEqual(eventRange('Nov 20, 2026 – Jan 12, 2027'), { start: '2026-11-20', end: '2027-01-12' })
  assert.deepEqual(eventRange('August 6–16, 2026'), { start: '2026-08-06', end: '2026-08-16' })
  assert.equal(eventRange('October 2026'), null)
  assert.equal(eventRange('Feb 30, 2026'), null)
})
test('date-derived status', () => {
  const e = { date: 'Nov 20, 2026 – Jan 12, 2027', status: 'upcoming' }
  assert.equal(eventStatus(e, '2026-11-19'), 'upcoming')
  assert.equal(eventStatus(e, '2026-12-07'), 'ongoing')
  assert.equal(eventStatus(e, '2027-01-13'), 'past')
})

test('PUBG topics include event guides and use their canonical event links', () => {
  for (const filter of ['drift', 'spins', 'pass', 'suits', 'prize', 'events', 'collabs']) {
    assert.deepEqual(buildContentQuery({ category: 'pubg', filter }).query.category, {
      $in: ['pubg', 'event'],
    })
  }
  assert.equal(buildContentQuery({ category: 'pubg' }).query.category, 'pubg')
  assert.equal(articleHref({ category: 'event', slug: 'event-test' }), '/upcoming-games/event-test')
})
