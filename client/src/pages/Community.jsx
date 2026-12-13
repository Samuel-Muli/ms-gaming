import { useState, useEffect, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAuth, SignInButton } from '@clerk/clerk-react'
import { MessageSquare, Plus, X, Send, Image, Upload, AlertCircle } from 'lucide-react'
import PostCard from '../components/PostCard'
import { PageLoader } from '../components/Loader'
import { useRole } from '../hooks/useRole'

const CATEGORIES = [
  { id: 'all', label: 'All Posts' },
  { id: 'pubg-strategy', label: 'PUBG Strategy' },
  { id: 'pubg-clips', label: 'PUBG Clips' },
  { id: 'hardware', label: 'Hardware' },
  { id: 'card-exchange', label: 'Card Exchanges' },
  { id: 'events', label: 'Events' },
  { id: 'introductions', label: 'Introductions' },
  { id: 'general', label: 'General' },
]

const EMPTY_FORM = { title: '', content: '', category: 'general' }
const MAX_IMAGE_MB = 3
const MAX_VIDEO_MB = 40
const MAX_VIDEO_SECS = 45

/* ── Media uploader ───────────────────────────────────────────────────────── */
function MediaUploader({
  onAdded,
  onRemoved,
  isSuperAdmin,
  uploaderRef,
  uploading,
  setUploading,
  submitting,
  onError,
}) {
  const fileRef = useRef()
  const [previews, setPreviews] = useState([]) // { url, type, file, error }
  const objectUrls = useRef(new Set())
  useEffect(() => () => objectUrls.current.forEach((url) => URL.revokeObjectURL(url)), [])
  const { getToken } = useAuth()

  const validate = (file) => {
    if (
      ![
        'image/jpeg',
        'image/png',
        'image/gif',
        'image/webp',
        'video/mp4',
        'video/quicktime',
        'video/webm',
      ].includes(file.type)
    )
      return 'Use JPEG, PNG, GIF, WebP, MP4, MOV or WebM.'
    const isImage = file.type.startsWith('image/')
    const isVideo = file.type.startsWith('video/')
    if (!isImage && !isVideo) return 'Only images and videos are allowed.'
    const sizeMB = file.size / 1024 / 1024
    if (isSuperAdmin && sizeMB > 200) return 'Each file must be 200 MB or smaller.'
    if (!isSuperAdmin) {
      if (isImage && sizeMB > MAX_IMAGE_MB)
        return `Image must be under ${MAX_IMAGE_MB}MB (yours: ${sizeMB.toFixed(1)}MB).`
      if (isVideo && sizeMB > MAX_VIDEO_MB)
        return `Video must be under ${MAX_VIDEO_MB}MB (yours: ${sizeMB.toFixed(1)}MB).`
    }
    return null
  }

  const checkVideoDuration = (file) =>
    new Promise((resolve) => {
      if (!file.type.startsWith('video/')) return resolve(null)
      const vid = document.createElement('video')
      vid.preload = 'metadata'
      vid.onloadedmetadata = () => {
        URL.revokeObjectURL(vid.src)
        resolve(vid.duration)
      }
      vid.onerror = () => {
        URL.revokeObjectURL(vid.src)
        resolve(null)
      }
      vid.src = URL.createObjectURL(file)
    })

  const handleFiles = async (files) => {
    if (uploading || submitting) return
    const arr = Array.from(files)
    const currentVideos = previews.filter((p) => !p.error && p.type === 'video')
    const currentImages = previews.filter((p) => !p.error && p.type === 'image')

    for (const file of arr) {
      const isImage = file.type.startsWith('image/')
      const isVideo = file.type.startsWith('video/')

      // Rule: can't add an image if a video is already queued
      if (isImage && currentVideos.length > 0) {
        setPreviews((p) => [
          ...p,
          { url: null, type: null, file, error: 'Remove the video first before adding images.' },
        ])
        continue
      }

      // Rule: can't add a video if images are already queued
      if (isVideo && currentImages.length > 0) {
        setPreviews((p) => [
          ...p,
          { url: null, type: null, file, error: 'Remove all images first before adding a video.' },
        ])
        continue
      }

      // Rule: only 1 video allowed
      if (isVideo && currentVideos.length >= 1) {
        setPreviews((p) => [
          ...p,
          { url: null, type: null, file, error: 'Only 1 video can be posted at a time.' },
        ])
        continue
      }

      // Rule: max 4 images
      if (isImage && currentImages.length >= 4) {
        setPreviews((p) => [...p, { url: null, type: null, file, error: 'Maximum 4 images per post.' }])
        continue
      }

      const sizeErr = validate(file)
      if (sizeErr) {
        setPreviews((p) => [...p, { url: null, type: null, file, error: sizeErr }])
        continue
      }

      if (isVideo && !isSuperAdmin) {
        const dur = await checkVideoDuration(file)
        if (dur !== null && dur > MAX_VIDEO_SECS) {
          setPreviews((p) => [
            ...p,
            {
              url: null,
              type: null,
              file,
              error: `Video must be ≤${MAX_VIDEO_SECS}s (yours: ${Math.round(dur)}s).`,
            },
          ])
          continue
        }
      }

      const url = URL.createObjectURL(file)
      objectUrls.current.add(url)
      const type = isImage ? 'image' : 'video'
      setPreviews((p) => [...p, { url, type, file, error: null, uploaded: false }])

      // Update running counts to correctly block further additions in the same batch
      if (isImage) currentImages.push({ type: 'image' })
      if (isVideo) currentVideos.push({ type: 'video' })
    }
  }

  const uploadAll = async () => {
    if (uploading) throw new Error('Wait for the current upload.')
    if (previews.some((item) => item.error)) throw new Error('Remove rejected files before posting.')
    const pending = previews.filter((p) => !p.uploaded)
    if (!pending.length) return []
    setUploading(true)
    const results = []
    try {
      const token = await getToken()
      for (const item of pending) {
        const fd = new FormData()
        fd.append('file', item.file)
        const res = await fetch('/api/upload', {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + token },
          body: fd,
        })
        const data = await res.json()
        if (!res.ok) {
          const message = data.error || 'Upload failed'
          setPreviews((items) => items.map((p) => (p === item ? { ...p, error: message } : p)))
          throw new Error(message)
        }
        results.push({ url: data.url, type: data.type })
        setPreviews((items) =>
          items.map((p) => (p === item ? { ...p, uploaded: true, serverUrl: data.url } : p)),
        )
      }
      return results
    } finally {
      if (results.length) onAdded(results)
      setUploading(false)
    }
  }

  const remove = (idx) => {
    const item = previews[idx]
    if (item.serverUrl) onRemoved(item.serverUrl)
    if (item.url) {
      URL.revokeObjectURL(item.url)
      objectUrls.current.delete(item.url)
    }
    setPreviews((p) => p.filter((_, i) => i !== idx))
    onError('')
  }

  useEffect(() => {
    uploaderRef.current = uploadAll
    return () => {
      uploaderRef.current = null
    }
  })

  return (
    <div>
      {/* Drop zone */}
      <div
        className="media-upload-area"
        role="button"
        tabIndex={0}
        aria-label="Select media"
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            fileRef.current?.click()
          }
        }}
        onClick={() => fileRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault()
          e.currentTarget.classList.add('drag-over')
        }}
        onDragLeave={(e) => e.currentTarget.classList.remove('drag-over')}
        onDrop={(e) => {
          e.preventDefault()
          e.currentTarget.classList.remove('drag-over')
          handleFiles(e.dataTransfer.files)
        }}
      >
        <div className="flex flex-col items-center gap-2">
          <Upload size={24} style={{ color: 'var(--muted)' }} />
          <p
            className="font-barlow uppercase tracking-wider text-sm"
            style={{ color: 'var(--muted)', letterSpacing: '0.08em' }}
          >
            Click or drag files here
          </p>
          <p style={{ fontFamily: 'ui-monospace, monospace', fontSize: '11px', color: 'var(--muted)' }}>
            {isSuperAdmin
              ? 'Up to 4 images or 1 video · 200 MB per file'
              : `Up to 4 images ≤${MAX_IMAGE_MB}MB each · OR 1 video ≤${MAX_VIDEO_MB}MB, ≤${MAX_VIDEO_SECS}s`}
          </p>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="image/jpeg,image/webp,image/png,image/gif,video/mp4,video/webm,video/quicktime"
          disabled={uploading || submitting}
          multiple
          className="hidden"
          onChange={(e) => {
            handleFiles(e.target.files)
            e.target.value = ''
          }}
        />
      </div>

      {/* Previews */}
      {previews.length > 0 && (
        <div className="post-media-grid mt-3">
          {previews.map((item, i) => (
            <div key={i} className="post-media-item" style={{ position: 'relative' }}>
              {item.error ? (
                <div
                  className="flex flex-col items-center justify-center h-full gap-1 p-2 text-center"
                  style={{ background: 'rgba(232,58,58,0.1)' }}
                >
                  <AlertCircle size={16} style={{ color: 'var(--red)' }} />
                  <span
                    style={{ fontFamily: 'system-ui, sans-serif', fontSize: '11px', color: 'var(--red)' }}
                  >
                    {item.error}
                  </span>
                </div>
              ) : item.type === 'image' ? (
                <img src={item.url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              ) : (
                <video src={item.url} style={{ width: '100%', height: '100%', objectFit: 'cover' }} muted />
              )}
              {/* Uploaded badge */}
              {item.uploaded && (
                <div
                  className="absolute top-1 left-1 px-1.5 py-0.5 rounded"
                  style={{
                    background: 'rgba(58,232,88,0.8)',
                    fontSize: '9px',
                    fontFamily: 'Barlow Condensed',
                    color: '#0a0a0f',
                    fontWeight: 700,
                  }}
                >
                  ✓ UPLOADED
                </div>
              )}
              {/* Remove button */}
              <button
                aria-label="Remove file"
                disabled={uploading || submitting}
                onClick={() => remove(i)}
                className="absolute top-1 right-1 w-5 h-5 flex items-center justify-center rounded-full"
                style={{ background: 'rgba(0,0,0,0.7)', color: '#fff', border: 'none', cursor: 'pointer' }}
              >
                <X size={10} />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Upload button */}
      {previews.some((p) => !p.error && !p.uploaded) && (
        <button
          className="btn btn-ghost text-xs mt-3 w-full justify-center"
          onClick={() => uploadAll().catch((error) => onError(error.message))}
          disabled={uploading || submitting}
        >
          {uploading
            ? 'Uploading…'
            : `Upload ${previews.filter((p) => !p.error && !p.uploaded).length} file(s)`}
        </button>
      )}
    </div>
  )
}

/* ── Delete uploaded files from server (used on cancel) ─── */
async function deleteUploadedFiles(uploadedUrls, getToken) {
  if (!uploadedUrls.length) return
  try {
    const token = await getToken()
    await fetch('/api/uploads', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ urls: uploadedUrls }),
    })
  } catch {}
}

/* ── Main Page ────────────────────────────────────────────────────────────── */
export default function Community() {
  const [searchParams, setSearchParams] = useSearchParams()
  const catParam = CATEGORIES.find((c) => c.id === searchParams.get('cat'))?.id || 'all'

  const [posts, setPosts] = useState([])
  // Remove a post from the feed (after deletion in PostCard)
  const removePost = (postId) => setPosts((prev) => prev.filter((p) => String(p._id) !== String(postId)))
  const [loading, setLoading] = useState(true)
  const [feedError, setFeedError] = useState('')
  const requestId = useRef(0)
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [showForm, setShowForm] = useState(false)
  const formRef = useRef(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [media, setMedia] = useState([]) // uploaded media
  const [uploading, setUploading] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState('')

  const { isSignedIn, getToken } = useAuth()
  const { isSuperAdmin } = useRole()
  const uploaderRef = useRef(null)

  const fetchPosts = async (cat = catParam, pg = 1) => {
    const id = ++requestId.current
    setFeedError('')
    setLoading(true)
    try {
      const qs = new URLSearchParams({ page: pg, limit: 20 })
      if (cat !== 'all') qs.set('category', cat)
      const token = isSignedIn ? await getToken().catch(() => null) : null
      const res = await fetch(`/api/posts?${qs}`, {
        headers: token ? { Authorization: 'Bearer ' + token } : {},
      })
      if (!res.ok) throw Error('Unable to load discussions.')
      const data = await res.json()
      if (id !== requestId.current) return
      setPage(pg)
      setPosts(pg === 1 ? data.posts || [] : (prev) => [...prev, ...(data.posts || [])])
      setTotalPages(data.pages || 1)
    } catch (e) {
      if (id === requestId.current) setFeedError(e.message)
    } finally {
      if (id === requestId.current) setLoading(false)
    }
  }

  useEffect(() => {
    setPage(1)
    setPosts([])
    fetchPosts(catParam, 1)
  }, [catParam, isSignedIn])

  const setCategory = (cat) => {
    setPage(1)
    cat === 'all' ? setSearchParams({}) : setSearchParams({ cat })
  }

  const handleMediaAdded = (newMedia) => {
    setMedia((prev) => [...prev, ...newMedia])
  }

  const submitPost = async () => {
    if (submitting || uploading) return
    setSubmitting(true)
    setFormError('')
    try {
      let allMedia = media
      if (uploaderRef.current) {
        const freshUploads = await uploaderRef.current()
        allMedia = [...media, ...freshUploads]
      }

      const token = await getToken()
      const res = await fetch('/api/posts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ ...form, media: allMedia }),
      })
      if (!res.ok) throw new Error((await res.json()).error || 'Failed to post')
      const newPost = await res.json()
      if (catParam !== 'all' && newPost.category !== catParam) setCategory(newPost.category)
      else setPosts((prev) => [newPost, ...prev])
      setForm(EMPTY_FORM)
      setMedia([])
      setShowForm(false)
    } catch (e) {
      setFormError(e.message)
    } finally {
      setSubmitting(false)
    }
  }

  const removeUpload = (url) => {
    setMedia((prev) => prev.filter((item) => item.url !== url))
    deleteUploadedFiles([url], getToken)
  }

  const loadMore = () => {
    const next = page + 1
    fetchPosts(catParam, next)
  }

  function openForm() {
    setFormError('')
    setForm({ ...EMPTY_FORM, category: catParam === 'all' ? 'general' : catParam })
    setShowForm(true)
  }
  function closeForm() {
    setShowForm(false)
    setMedia([])
    setForm(EMPTY_FORM)
    deleteUploadedFiles(
      media.map((m) => m.url),
      getToken,
    )
  }
  useEffect(() => {
    if (showForm) {
      formRef.current?.scrollIntoView({ block: 'start' })
      formRef.current?.querySelector('input[type=text]')?.focus({ preventScroll: true })
    }
  }, [showForm])

  return (
    <div className="editorial-shell forum">
      <header className="directory-heading staff-heading">
        <div>
          <span className="eyebrow">
            <MessageSquare size={16} /> Community
          </span>
          <h1>Discussion forum</h1>
          <p>Find teammates, share your clips or ask the community about gear.</p>
        </div>
        {isSignedIn ? (
          !showForm && (
            <button className="btn btn-primary shrink-0" onClick={openForm}>
              <Plus size={16} /> New post
            </button>
          )
        ) : (
          <SignInButton mode="modal">
            <button className="btn btn-ghost shrink-0">Sign in to post</button>
          </SignInButton>
        )}
      </header>

      {/* ── New Post Form ── */}
      {showForm && (
        <div ref={formRef} className="social-post-card post-composer mb-8 animate-slide-up">
          <div className="flex items-center justify-between mb-5">
            <h3
              className="font-barlow font-700 text-xl uppercase tracking-wide"
              style={{ color: 'var(--text)' }}
            >
              New Post
            </h3>
            <button
              disabled={submitting || uploading}
              aria-label="Close editor"
              onClick={closeForm}
              style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--muted)' }}
            >
              <X size={18} />
            </button>
          </div>

          <div className="space-y-4">
            {/* Category */}
            <div>
              <div className="input-label">Category</div>
              <select
                aria-label="Category"
                className="input mt-1"
                value={form.category}
                onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
              >
                {CATEGORIES.filter((c) => c.id !== 'all').map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Title */}
            <div>
              <div className="input-label">Title</div>
              <input
                type="text"
                className="input mt-1"
                aria-label="Post title"
                placeholder="Give your post a clear, descriptive title…"
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                maxLength={120}
              />
            </div>

            {/* Content */}
            <div>
              <div className="input-label">Content</div>
              <textarea
                className="input mt-1"
                rows={6}
                maxLength={20000}
                aria-label="Post content"
                placeholder="Write your post here…"
                value={form.content}
                onChange={(e) => setForm((f) => ({ ...f, content: e.target.value }))}
              />
            </div>

            {/* Media upload */}
            <div>
              <div className="input-label flex items-center gap-2">
                <Image size={11} style={{ color: 'var(--orange)' }} />
                Media
                <span
                  style={{
                    fontFamily: 'ui-monospace, monospace',
                    fontSize: '10px',
                    color: 'var(--muted)',
                    textTransform: 'none',
                    letterSpacing: 0,
                  }}
                >
                  (optional · images &amp; short videos)
                </span>
              </div>
              <div className="mt-1">
                <MediaUploader
                  onAdded={handleMediaAdded}
                  onRemoved={removeUpload}
                  isSuperAdmin={isSuperAdmin}
                  uploading={uploading}
                  setUploading={setUploading}
                  submitting={submitting}
                  uploaderRef={uploaderRef}
                  onError={setFormError}
                />
              </div>
              {/* Show already-uploaded count */}
              {media.length > 0 && (
                <p
                  style={{
                    fontFamily: 'Barlow Condensed',
                    fontSize: '12px',
                    color: 'var(--green)',
                    marginTop: 6,
                  }}
                >
                  ✓ {media.length} file(s) ready to attach
                </p>
              )}
            </div>

            {formError && (
              <p
                className="flex items-center gap-2"
                style={{ color: 'var(--red)', fontFamily: 'system-ui, sans-serif', fontSize: '14px' }}
              >
                <AlertCircle size={14} /> {formError}
              </p>
            )}

            <div className="flex justify-end gap-3">
              <button className="btn btn-ghost" disabled={submitting || uploading} onClick={closeForm}>
                Cancel
              </button>
              <button className="btn btn-primary" onClick={submitPost} disabled={submitting || uploading}>
                <Send size={14} />
                {submitting ? 'Posting…' : 'Post Discussion'}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="filter-bar" aria-label="Discussion categories">
        {CATEGORIES.map((c) => (
          <button
            className="filter-chip"
            key={c.id}
            aria-pressed={catParam === c.id}
            onClick={() => setCategory(c.id)}
          >
            {c.label}
          </button>
        ))}
      </div>

      {/* ── Posts list ── */}
      {feedError && (
        <div className="state-panel" role="alert">
          {feedError}
          <button className="btn btn-ghost" onClick={() => fetchPosts(catParam, posts.length ? page + 1 : 1)}>
            Retry
          </button>
        </div>
      )}
      {loading && posts.length === 0 ? (
        <PageLoader label="Loading discussions…" />
      ) : posts.length === 0 && !feedError ? (
        <div className="text-center py-16 social-post-card">
          <MessageSquare
            size={40}
            className="mx-auto mb-4"
            style={{ color: 'var(--orange)', opacity: 0.4 }}
          />
          <p className="font-barlow uppercase tracking-wide" style={{ color: 'var(--muted)' }}>
            No posts yet in this category
          </p>
          {isSignedIn && !showForm && (
            <button className="btn btn-ghost text-sm mt-4" onClick={openForm}>
              Be the first to post
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {posts.map((post, i) => (
            <div
              key={post._id}
              className="animate-slide-up"
              style={{ animationDelay: `${Math.min(i, 10) * 0.03}s` }}
            >
              <PostCard post={post} onDelete={removePost} />
            </div>
          ))}
        </div>
      )}

      {/* ── Load more ── */}
      {page < totalPages && (
        <div className="text-center mt-8">
          <button className="btn btn-ghost" onClick={loadMore} disabled={loading}>
            {loading ? 'Loading…' : 'Load More Posts'}
          </button>
        </div>
      )}
    </div>
  )
}
