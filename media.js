import { randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { rename, rm, stat } from 'node:fs/promises'
import path from 'node:path'
import multer from 'multer'
import sharp from 'sharp'
import { FilePathSource, Input, MP4, QTFF, WEBM } from 'mediabunny'

const images = new Map([
  ['image/jpeg', 'jpeg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
  ['image/gif', 'gif'],
])
const videos = new Map([
  ['video/mp4', MP4],
  ['video/quicktime', QTFF],
  ['video/webm', WEBM],
])
const mb = 1024 * 1024

async function inspectVideo(file, maxSeconds) {
  const expected = videos.get(file.mimetype)
  const input = new Input({ source: new FilePathSource(file.path), formats: [MP4, QTFF, WEBM] })
  try {
    if ((await input.getFormat()) !== expected || !(await input.getPrimaryVideoTrack())) {
      throw new Error('Unsupported video')
    }
    const duration = await input.computeDuration()
    if (!Number.isFinite(duration) || duration <= 0 || duration > maxSeconds) {
      throw new Error('Invalid video duration')
    }
    return expected === QTFF ? 'mov' : expected === MP4 ? 'mp4' : 'webm'
  } finally {
    input.dispose()
  }
}

export function mediaStorage(db, directory) {
  const staging = path.join(directory, '.pending')
  mkdirSync(staging, { recursive: true })
  const records = db.collection('media_uploads')

  function receive(req, res, next) {
    const max = req.userRole === 'superadmin' ? 200 : 40
    multer({
      dest: staging,
      limits: { fileSize: max * mb, files: 1, fields: 0 },
      fileFilter: (_req, file, done) => done(null, images.has(file.mimetype) || videos.has(file.mimetype)),
    }).single('file')(req, res, next)
  }

  async function save(req, res) {
    const file = req.file
    if (!file) return res.status(400).json({ error: 'Select a JPEG, PNG, GIF, WebP, MP4, MOV or WebM.' })
    const image = images.get(file.mimetype)
    const type = image ? 'image' : 'video'
    const elevated = req.userRole === 'superadmin'
    const limit = (elevated ? 200 : image ? 3 : 40) * mb
    const encoded = file.path + '.encoded'
    try {
      if (!file.size || file.size > limit)
        return res.status(400).json({ error: 'File is empty or too large.' })
      let extension
      try {
        if (image) {
          // Decode and re-encode outside the public namespace before publishing.
          const input = sharp(file.path, { animated: true, limitInputPixels: 64_000_000, failOn: 'error' })
          if ((await input.metadata()).format !== image) throw new Error('Invalid image type')
          await input.rotate().toFormat(image).toFile(encoded)
          extension = image === 'jpeg' ? 'jpg' : image
        } else {
          extension = await inspectVideo(file, elevated ? Infinity : 45)
        }
      } catch {
        return res
          .status(400)
          .json({ error: image ? 'Invalid or unsupported image.' : 'Invalid video format or duration.' })
      }
      const source = image ? encoded : file.path
      const { size } = await stat(source)
      if (size > limit) return res.status(400).json({ error: 'Processed file exceeds the upload limit.' })
      const filename = randomUUID() + '.' + extension
      const destination = path.join(directory, filename)
      const url = '/uploads/' + filename
      await rename(source, destination)
      try {
        await records.insertOne({ _id: url, owner: req.userId, type, createdAt: new Date(), postId: null })
      } catch (err) {
        await rm(destination, { force: true })
        throw err
      }
      res.json({ url, type, size, originalName: file.originalname })
    } finally {
      await Promise.all([file.path, encoded].map((p) => rm(p, { force: true })))
    }
  }

  async function claim(media, owner, postId) {
    for (const { url, type } of media) {
      const result = await records.updateOne({ _id: url, type, owner, postId: null }, { $set: { postId } })
      if (!result.matchedCount) return false
    }
    return true
  }

  async function release(postId) {
    await records.updateMany({ postId }, { $set: { postId: null } })
  }

  async function remove(url, match) {
    const file = await records.findOneAndDelete({ _id: url, ...match })
    if (!file) return false
    await rm(path.join(directory, path.basename(url)), { force: true })
    return true
  }

  async function cancel(req, res) {
    const urls = req.body?.urls
    if (!Array.isArray(urls) || urls.length > 4 || urls.some((url) => typeof url !== 'string')) {
      return res.status(400).json({ error: 'Select up to four pending uploads.' })
    }
    const results = await Promise.all(urls.map((url) => remove(url, { owner: req.userId, postId: null })))
    res.json({ deleted: results.filter(Boolean).length })
  }

  async function removePostMedia(post) {
    for (const { url } of post.media || []) {
      if (typeof url !== 'string') continue
      if (await remove(url, { postId: post._id, owner: post.authorId })) continue
      // Old files lack ownership records. Only remove generated filenames from the
      // original uploader when no other visible post references the same file.
      if (/^\/uploads\/\d{13}-[a-z0-9]+\.(jpg|jpeg|png|webp|gif|mp4|mov|webm)$/.test(url)) {
        const inUse = await db.collection('posts').findOne({ 'media.url': url, isDeleted: { $ne: true } })
        if (!inUse) await rm(path.join(directory, path.basename(url)), { force: true })
      }
    }
  }

  return { receive, save, claim, release, cancel, removePostMedia }
}
