import { buildContentQuery } from './client/src/lib/catalog.js';
import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { ObjectId } from 'mongodb';
import { accountAccess, accountError, isModPlus, isAdminPlus, requireMod, requireAdmin } from './accounts.js';
import { mediaStorage } from './media.js';
import { postFields, commentText, publicComment } from './community.js';
import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SITE_URL = (process.env.SITE_URL || 'http://localhost:3000').replace(/\/$/, '');
const UPLOADS_DIR = path.join(__dirname, 'uploads');

export function createApp({ db, provider, uploads = UPLOADS_DIR }) {
  const app = express();
  const files = mediaStorage(db, uploads);

  // ─── Security / infra middleware ──────────────────────────────────────────────
  app.use(
    helmet({
      // Leave scripts and frames configurable for the Clerk instance used at deployment.
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          defaultSrc: helmet.contentSecurityPolicy.dangerouslyDisableDefaultSrc,
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          frameAncestors: ["'self'"],
        },
      },
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );

  const origins = [
    ...new Set(
      [...(process.env.CORS_ORIGIN || '').split(','), SITE_URL]
        .map((s) => s.trim())
        .filter(Boolean)
        .map((url) => {
          const origin = new URL(url);
          if (!['https:', 'http:'].includes(origin.protocol)) throw new Error('Invalid site origin.');
          return origin.origin;
        }),
    ),
  ];
  app.use(cors({ origin: origins }));
  app.use(express.json({ limit: '100kb' }));
  app.use(
    '/uploads',
    express.static(uploads, {
      dotfiles: 'deny',
      index: false,
      redirect: false,
      setHeaders: (res) =>
        res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox"),
    }),
    (_req, res) => res.sendStatus(404),
  );
  const { requireAuth, listUsers, changeRole, clerk } = accountAccess(origins, provider);
  const optionalAuth = (req, res, next) => (req.get('authorization') ? requireAuth(req, res, next) : next());

  app.param('id', (req, res, next, id) => {
    if (!/^[a-f0-9]{24}$/i.test(id)) return res.status(400).json({ error: 'Invalid record ID.' });
    req.params.id = id.toLowerCase();
    next();
  });

  const writeLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 100,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests — please slow down and try again shortly.' },
  });
  const uploadLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many uploads — please slow down and try again shortly.' },
  });

  // Clamp any client-supplied limit/offset so a request like ?limit=999999
  // can't force an unbounded, expensive query.
  function clampLimit(value, max = 100, fallback = 20) {
    if (typeof value !== 'string' && typeof value !== 'number') return fallback;
    const n = Number.parseInt(value, 10);
    if (!Number.isFinite(n) || n <= 0) return fallback;
    return Math.min(n, max);
  }

  app.get('/api/account', requireAuth, (req, res) => res.json(req.account));
  app.post('/api/upload', uploadLimiter, requireAuth, files.receive, files.save);
  app.delete('/api/uploads', uploadLimiter, requireAuth, files.cancel);

  // ─── COMMUNITY POSTS ─────────────────────────────────────────────────────────
  app.get('/api/posts', optionalAuth, async (req, res) => {
    try {
      const { category = 'all', page = 1 } = req.query;
      const limit = clampLimit(req.query.limit, 100, 20);
      const filter = { isDeleted: { $ne: true } };
      if (typeof category !== 'string' || category.length > 60)
        return res.status(400).json({ error: 'Invalid category.' });
      if (category !== 'all') filter.category = category;

      const [posts, total] = await Promise.all([
        db
          .collection('posts')
          .find(filter)
          .sort({ isPinned: -1, createdAt: -1 })
          .skip((clampLimit(page, 10000, 1) - 1) * limit)
          .limit(limit)
          .toArray(),
        db.collection('posts').countDocuments(filter),
      ]);
      if (req.userId && posts.length) {
        const ids = posts.map((post) => String(post._id));
        const likes = await db
          .collection('likes')
          .find({ userId: req.userId, postId: { $in: ids } })
          .toArray();
        const liked = new Set(likes.map((like) => like.postId));
        for (const post of posts) post.likedByMe = liked.has(String(post._id));
      }
      res.json({ posts, total, pages: Math.ceil(total / limit) });
    } catch (err) {
      console.error(err.name, err.code);
      res.status(500).json({ error: 'Server error' });
    }
  });

  // Shared by GET /api/posts/:id (first page, embedded) and
  // GET /api/posts/:id/comments (any page) — paginates top-level comments,
  // then fetches replies for just that page's parents rather than every
  // comment on the post.
  async function getPostCommentsPage(postId, page, limit) {
    // Include soft-deleted comments so frontend can show "Deleted by X"
    const parentFilter = { postId, parentId: null };
    const [topLevel, total] = await Promise.all([
      db
        .collection('comments')
        .find(parentFilter)
        .sort({ createdAt: 1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .toArray(),
      db.collection('comments').countDocuments(parentFilter),
    ]);
    const topIds = topLevel.map((c) => c._id.toString());
    const replies = topIds.length
      ? await db
          .collection('comments')
          .find({ postId, parentId: { $in: topIds } })
          .sort({ createdAt: 1 })
          .toArray()
      : [];
    return { comments: [...topLevel, ...replies].map(publicComment), total, pages: Math.ceil(total / limit) };
  }

  app.get('/api/posts/:id', optionalAuth, async (req, res) => {
    try {
      const _id = new ObjectId(req.params.id);
      const post = await db.collection('posts').findOne({ _id });
      if (!post || post.isDeleted) return res.status(404).json({ error: 'Post not found' });

      const {
        comments,
        total: commentsTotal,
        pages: commentsPages,
      } = await getPostCommentsPage(req.params.id, 1, 20);
      const likedByMe = req.userId
        ? !!(await db.collection('likes').findOne({ postId: req.params.id, userId: req.userId }))
        : false;
      res.json({ ...post, comments, commentsTotal, commentsPages, likedByMe });
    } catch (err) {
      console.error(err.name, err.code);
      res.status(500).json({ error: 'Server error' });
    }
  });

  app.post('/api/posts', writeLimiter, requireAuth, async (req, res) => {
    try {
      const fields = postFields(req.body);
      if (!fields)
        return res.status(400).json({ error: 'Check the category, text and media. Add text or a valid upload.' });
      const post = {
        _id: new ObjectId(),
        ...fields,
        authorId: req.userId,
        authorName: req.displayName,
        authorImage: req.imageUrl,
        createdAt: new Date(),
        updatedAt: new Date(),
        likeCount: 0,
        views: 0,
        commentCount: 0,
        isPinned: false,
        isDeleted: false,
      };
      try {
        if (!(await files.claim(post.media, req.userId, post._id))) {
          await files.release(post._id);
          return res.status(400).json({ error: 'Select your own unused uploads and check the media type.' });
        }
        await db.collection('posts').insertOne(post);
        res.status(201).json(post);
      } catch (error) {
        if (post.media.length && !(await db.collection('posts').findOne({ _id: post._id })))
          await files.release(post._id);
        throw error;
      }
    } catch (err) {
      console.error(err.name, err.code);
      res.status(500).json({ error: 'Server error' });
    }
  });

  app.put('/api/posts/:id', writeLimiter, requireAuth, async (req, res) => {
    try {
      const post = await db.collection('posts').findOne({ _id: new ObjectId(req.params.id) });
      if (!post || post.isDeleted) return res.status(404).json({ error: 'Not found' });
      const canEdit = post.authorId === req.userId || isModPlus(req.userRole);
      if (!canEdit) return res.status(403).json({ error: 'Forbidden' });

      const fields = postFields({ ...post, ...req.body }, post);
      if (!fields) return res.status(400).json({ error: 'Check the post fields.' });
      const { title, content, category, tags } = fields;
      await db
        .collection('posts')
        .updateOne(
          { _id: post._id, isDeleted: { $ne: true } },
          { $set: { title, content, category, tags, updatedAt: new Date() } },
        );
      res.json({ success: true });
    } catch (err) {
      console.error(err.name, err.code);
      res.status(500).json({ error: 'Server error' });
    }
  });

  app.delete('/api/posts/:id', writeLimiter, requireAuth, async (req, res) => {
    try {
      const post = await db.collection('posts').findOne({ _id: new ObjectId(req.params.id) });
      if (!post || post.isDeleted) return res.status(404).json({ error: 'Not found' });
      const canDelete = post.authorId === req.userId || isModPlus(req.userRole);
      if (!canDelete) return res.status(403).json({ error: 'Forbidden' });

      await db.collection('posts').updateOne({ _id: new ObjectId(req.params.id) }, { $set: { isDeleted: true } });
      await files.removePostMedia(post);
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: 'Server error' });
    }
  });

  app.post('/api/posts/:id/like', writeLimiter, requireAuth, async (req, res) => {
    try {
      const postId = req.params.id;
      const filter = { _id: new ObjectId(postId), isDeleted: { $ne: true } };
      if (!(await db.collection('posts').findOne(filter, { projection: { _id: 1 } }))) {
        return res.status(404).json({ error: 'Post not found.' });
      }
      const likes = db.collection('likes');
      const key = { postId, userId: req.userId };
      const liked = typeof req.body?.liked === 'boolean' ? req.body.liked : !(await likes.findOne(key));
      let delta = 0;
      if (liked) {
        try {
          const result = await likes.updateOne(key, { $setOnInsert: { createdAt: new Date() } }, { upsert: true });
          delta = result.upsertedCount;
        } catch (error) {
          if (error.code !== 11000) throw error;
        }
      } else {
        delta = -(await likes.deleteOne(key)).deletedCount;
      }
      const post = await db
        .collection('posts')
        .findOneAndUpdate(
          filter,
          { $inc: { likeCount: delta } },
          { returnDocument: 'after', projection: { likeCount: 1 } },
        );
      if (!post) return res.status(404).json({ error: 'Post not found.' });
      res.json({ liked, likeCount: Math.max(0, post.likeCount || 0) });
    } catch (err) {
      console.error(err.name, err.code);
      res.status(500).json({ error: 'Server error' });
    }
  });

  // Fire-and-forget view counter, decoupled from the GET so refreshing the
  // page doesn't inflate it — the client only calls this once per browser
  // per post (see CommunityPost.jsx), gated by localStorage.
  app.post('/api/posts/:id/view', writeLimiter, async (req, res) => {
    try {
      await db.collection('posts').updateOne({ _id: new ObjectId(req.params.id) }, { $inc: { views: 1 } });
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: 'Server error' });
    }
  });

  app.post('/api/posts/:id/pin', writeLimiter, requireAuth, requireMod, async (req, res) => {
    try {
      const post = await db.collection('posts').findOne({ _id: new ObjectId(req.params.id) });
      if (!post || post.isDeleted) return res.status(404).json({ error: 'Not found' });
      await db
        .collection('posts')
        .updateOne({ _id: new ObjectId(req.params.id) }, { $set: { isPinned: !post.isPinned } });
      res.json({ isPinned: !post.isPinned });
    } catch (err) {
      res.status(500).json({ error: 'Server error' });
    }
  });

  // ─── COMMENTS ─────────────────────────────────────────────────────────────────
  app.get('/api/posts/:id/comments', async (req, res) => {
    try {
      const page = clampLimit(req.query.page, 10000, 1);
      const limit = clampLimit(req.query.limit, 100, 20);
      if (
        !(await db.collection('posts').findOne({ _id: new ObjectId(req.params.id), isDeleted: { $ne: true } }))
      ) {
        return res.status(404).json({ error: 'Post not found.' });
      }
      const result = await getPostCommentsPage(req.params.id, page, limit);
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: 'Server error' });
    }
  });

  app.post('/api/posts/:id/comments', writeLimiter, requireAuth, async (req, res) => {
    try {
      const content = commentText(req.body);
      const parentId = req.body?.parentId ?? null;
      if (!content) return res.status(400).json({ error: 'Enter a comment of up to 5,000 characters.' });
      const post = await db
        .collection('posts')
        .findOne({ _id: new ObjectId(req.params.id), isDeleted: { $ne: true } });
      if (!post) return res.status(404).json({ error: 'Post not found.' });
      if (
        parentId !== null &&
        (typeof parentId !== 'string' ||
          !/^[a-f0-9]{24}$/.test(parentId) ||
          !(await db
            .collection('comments')
            .findOne({
              _id: new ObjectId(parentId),
              parentId: null,
              postId: req.params.id,
              isDeleted: { $ne: true },
            })))
      ) {
        return res.status(400).json({ error: 'Select a current comment on this post.' });
      }
      const comment = {
        postId: req.params.id,
        content: content.trim(),
        parentId,
        authorId: req.userId,
        authorName: req.displayName,
        authorImage: req.imageUrl,
        createdAt: new Date(),
        isDeleted: false,
      };
      const { insertedId } = await db.collection('comments').insertOne(comment);
      await db.collection('posts').updateOne({ _id: new ObjectId(req.params.id) }, { $inc: { commentCount: 1 } });
      res.status(201).json({ ...comment, _id: insertedId });
    } catch (err) {
      console.error(err.name, err.code);
      res.status(500).json({ error: 'Server error' });
    }
  });

  app.delete('/api/comments/:id', writeLimiter, requireAuth, async (req, res) => {
    try {
      const c = await db.collection('comments').findOne({ _id: new ObjectId(req.params.id) });
      if (!c || c.isDeleted) return res.status(404).json({ error: 'Not found' });
      const canDelete = c.authorId === req.userId || isModPlus(req.userRole);
      if (!canDelete) return res.status(403).json({ error: 'Forbidden' });
      const result = await db
        .collection('comments')
        .updateOne(
          { _id: c._id, isDeleted: { $ne: true } },
          {
            $set: { isDeleted: true, deletedByName: req.displayName, deletedAt: new Date() },
            $unset: { content: '' },
          },
        );
      if (result.modifiedCount && ObjectId.isValid(c.postId)) {
        await db
          .collection('posts')
          .updateOne({ _id: new ObjectId(c.postId), commentCount: { $gt: 0 } }, { $inc: { commentCount: -1 } });
      }
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: 'Server error' });
    }
  });

  // ─── ARTICLE COMMENTS ─────────────────────────────────────────────────────────
  app.get('/api/articles/:slug/comments', async (req, res) => {
    try {
      const comments = await db
        .collection('article_comments')
        .find({ slug: req.params.slug, isDeleted: { $ne: true } })
        .sort({ createdAt: -1 })
        .toArray();
      res.json(comments);
    } catch (err) {
      res.status(500).json({ error: 'Server error' });
    }
  });

  app.post('/api/articles/:slug/comments', writeLimiter, requireAuth, async (req, res) => {
    try {
      const content = commentText(req.body);
      if (!content) return res.status(400).json({ error: 'Enter a comment of up to 5,000 characters.' });
      if (!(await db.collection('content').findOne({ slug: req.params.slug }, { projection: { _id: 1 } }))) {
        return res.status(404).json({ error: 'Article not found.' });
      }
      const comment = {
        slug: req.params.slug,
        content: content.trim(),
        authorId: req.userId,
        authorName: req.displayName,
        authorImage: req.imageUrl,
        createdAt: new Date(),
        isDeleted: false,
      };
      const { insertedId } = await db.collection('article_comments').insertOne(comment);
      res.status(201).json({ ...comment, _id: insertedId });
    } catch (err) {
      console.error(err.name, err.code);
      res.status(500).json({ error: 'Server error' });
    }
  });

  app.delete('/api/articles/:slug/comments/:id', writeLimiter, requireAuth, async (req, res) => {
    const match = { _id: new ObjectId(req.params.id), slug: req.params.slug, isDeleted: { $ne: true } };
    if (!isModPlus(req.userRole)) match.authorId = req.userId;
    const result = await db
      .collection('article_comments')
      .updateOne(match, { $set: { isDeleted: true, deletedAt: new Date() }, $unset: { content: '' } });
    if (!result.modifiedCount) return res.status(404).json({ error: 'Comment unavailable.' });
    res.json({ success: true });
  });

  // ─── CONTENT (articles / phone reviews / laptop reviews / events) ───────────
  // Populated by `npm run sync-content`, which reads client/src/data/*.js —
  // those files stay the source of truth you edit, this just stops every
  // visitor's browser from downloading the entire back catalog as JS on
  // every page load. See scripts/sync-content.js.
  app.get('/api/content', async (req, res) => {
    try {
      const { query: filter, order, page, limit } = buildContentQuery(req.query);
      const [items, total] = await Promise.all([
        db
          .collection('content')
          .find(filter, req.query.view === 'summary' ? { projection: { content: 0 } } : {})
          .sort(order)
          .skip((page - 1) * limit)
          .limit(limit)
          .toArray(),
        db.collection('content').countDocuments(filter),
      ]);
      res.json({ items, total, pages: Math.ceil(total / limit) });
    } catch (err) {
      console.error(err.name, err.code);
      res.status(500).json({ error: 'Server error' });
    }
  });

  app.get('/api/content/:slug', async (req, res) => {
    try {
      const item = await db.collection('content').findOne({ slug: req.params.slug });
      if (!item) return res.status(404).json({ error: 'Not found' });
      res.json(item);
    } catch (err) {
      console.error(err.name, err.code);
      res.status(500).json({ error: 'Server error' });
    }
  });

  // ─── SITEMAP ──────────────────────────────────────────────────────────────────
  // Generated live from the content collection rather than as a static build
  // artifact, so it's always accurate without a separate regeneration step.
  const CATEGORY_BASE_PATH = {
    pubg: '/articles',
    phone: '/gaming-phones',
    laptop: '/laptops-consoles',
    event: '/upcoming-games',
  };
  app.get('/sitemap.xml', async (req, res) => {
    try {
      const staticPaths = [
        '/',
        '/pubg-articles',
        '/gaming-phones',
        '/laptops-consoles',
        '/upcoming-games',
        '/community',
      ];
      const items = await db
        .collection('content')
        .find({}, { projection: { slug: 1, category: 1, publishedAt: 1 } })
        .toArray();

      const urls = [
        ...staticPaths.map((p) => `  <url><loc>${SITE_URL}${p}</loc></url>`),
        ...items.map((it) => {
          const base = CATEGORY_BASE_PATH[it.category] || '/articles';
          const lastmod = it.publishedAt ? `<lastmod>${it.publishedAt}</lastmod>` : '';
          return `  <url><loc>${SITE_URL}${base}/${it.slug}</loc>${lastmod}</url>`;
        }),
      ];
      res.set('Content-Type', 'application/xml');
      res.send(
        `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>`,
      );
    } catch (err) {
      console.error(err.name, err.code);
      res
        .status(500)
        .send('<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>');
    }
  });

  app.get('/robots.txt', (_req, res) => {
    res.set('Content-Type', 'text/plain');
    res.send(`User-agent: *\nAllow: /\n\nSitemap: ${SITE_URL}/sitemap.xml\n`);
  });

  // ─── ADMIN ────────────────────────────────────────────────────────────────────
  app.get('/api/admin/stats', requireAuth, requireMod, async (req, res) => {
    try {
      const [posts, comments, users] = await Promise.all([
        db.collection('posts').countDocuments({ isDeleted: { $ne: true } }),
        db.collection('comments').countDocuments({ isDeleted: { $ne: true } }),
        isAdminPlus(req.userRole) && req.query.countsOnly === 'true' ? undefined : clerk.users.getCount(),
      ]);
      res.json({ posts, comments, users });
    } catch (err) {
      accountError(res, err);
    }
  });

  app.get('/api/admin/users', requireAuth, requireAdmin, listUsers);
  app.post('/api/admin/set-role', writeLimiter, requireAuth, requireAdmin, changeRole);

  app.get('/api/admin/recent-posts', requireAuth, requireMod, async (req, res) => {
    try {
      const posts = await db
        .collection('posts')
        .find({ isDeleted: { $ne: true } })
        .project({
          title: 1,
          authorName: 1,
          category: 1,
          isPinned: 1,
          createdAt: 1,
          content: { $substrCP: [{ $ifNull: ['$content', ''] }, 0, 100] },
        })
        .sort({ createdAt: -1 })
        .limit(20)
        .toArray();
      res.json(posts);
    } catch (err) {
      res.status(500).json({ error: 'Server error' });
    }
  });

  app.use('/api', (_req, res) => res.status(404).json({ error: 'Unknown API route.' }));

  // ─── Production static ────────────────────────────────────────────────────────
  if (process.env.NODE_ENV === 'production') {
    app.use(express.static(path.join(__dirname, 'client/dist')));
    app.get('/*splat', (_req, res) => res.sendFile(path.join(__dirname, 'client/dist/index.html')));
  }

  // ─── Multer error handler ─────────────────────────────────────────────────────
  app.use((err, _req, res, _next) => {
    if (err instanceof multer.MulterError || err.message?.includes('not allowed')) {
      return res.status(400).json({ error: err.message });
    }
    if (err.type === 'entity.parse.failed' || err.type === 'entity.too.large') {
      return res.status(err.status).json({ error: 'Invalid JSON or request too large.' });
    }
    console.error(err.name, err.code);
    res.status(500).json({ error: 'Server error' });
  });
  return app;
}
