const categories = [
  'general',
  'pubg-strategy',
  'pubg-clips',
  'hardware',
  'card-exchange',
  'events',
  'introductions',
]

export function postFields(body, existing) {
  const { title = '', content = '', category = 'general', tags = [] } = body || {}
  if (
    typeof title !== 'string' ||
    title.length > 120 ||
    typeof content !== 'string' ||
    content.length > 20000 ||
    !categories.includes(category) ||
    !Array.isArray(tags) ||
    tags.length > 12 ||
    tags.some((tag) => typeof tag !== 'string' || tag.length > 60)
  )
    return null
  const media = existing ? existing.media || [] : (body?.media ?? [])
  if (!Array.isArray(media) || media.length > 4 || !(media.length || title.trim() || content.trim()))
    return null
  if (media.some((item) => typeof item?.url !== 'string' || !['image', 'video'].includes(item.type)))
    return null
  if (media.length > 1 && media.some((item) => item.type === 'video')) return null
  return {
    title: title.trim(),
    content: content.trim(),
    category,
    tags,
    media: media.map(({ url, type }) => ({ url, type })),
  }
}

export function commentText(body) {
  const value = body?.content
  return typeof value === 'string' && value.length <= 5000 ? value.trim() : ''
}

export function publicComment(comment) {
  if (!comment.isDeleted) return comment
  const { _id, parentId, postId, createdAt, deletedByName } = comment
  return { _id, parentId, postId, createdAt, deletedByName, isDeleted: true, content: '[Deleted]' }
}
