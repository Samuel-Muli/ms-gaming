import 'dotenv/config';
import { once } from 'node:events';
import { MongoClient } from 'mongodb';
import { createApp } from './app.js';

const dev = process.argv.includes('--dev');
if (dev) process.env.NODE_ENV = 'development';
else if (process.argv.includes('--production')) process.env.NODE_ENV = 'production';

const port = Number(process.env.PORT || 8000);

async function connectDB() {
  const client = new MongoClient(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017');
  await client.connect();
  const db = client.db('ms_gaming');

  // One request per collection. Preserve the existing index names and uniqueness constraints.
  await Promise.all([
    db.collection('posts').createIndexes([
      { key: { isDeleted: 1, category: 1, isPinned: -1, createdAt: -1 } },
      { key: { isPinned: -1, createdAt: -1 } },
      { key: { createdAt: -1 } },
    ]),
    db.collection('comments').createIndex({ postId: 1, parentId: 1, createdAt: 1 }),
    db.collection('article_comments').createIndex({ slug: 1 }),
    db.collection('likes').createIndex({ postId: 1, userId: 1 }, { unique: true }),
    db.collection('content').createIndexes([
      { key: { slug: 1 }, unique: true },
      { key: { category: 1, publishedAt: -1 } },
      { key: { publishedAt: -1, slug: 1 } },
    ]),
    db.collection('media_uploads').createIndex({ postId: 1 }),
  ]);
  return db;
}

let stage = 'API';
async function start() {
  if (!Number.isInteger(port) || port < 1 || port > 65535 || (dev && port === 3000)) {
    throw new Error('Invalid API port. Set PORT to 8000 or another free port from 1 to 65535.');
  }
  stage = 'MongoDB';
  const notice = setTimeout(() => console.log('[MS Gaming] Waiting for MongoDB…'), 3000);
  notice.unref();
  const db = await connectDB();
  clearTimeout(notice);

  stage = 'API';
  const api = createApp({ db }).listen(port);
  await once(api, 'listening');
  if (!process.env.CLERK_SECRET_KEY ||
      !(process.env.CLERK_PUBLISHABLE_KEY || process.env.VITE_CLERK_PUBLISHABLE_KEY)) {
    console.warn('[Clerk] Missing server settings. Run npm run check:clerk.');
  }

  if (!dev) {
    console.log(`MS Gaming listening on port ${port}`);
    return;
  }

  // Both listeners share a lifecycle. Browser requests cannot race the database or API startup.
  stage = 'Vite';
  const { startClient } = await import('./client/dev.js');
  const url = await startClient();
  console.log(`MS Gaming ready   ${url}   API ${port}   MongoDB connected`);
}

start().catch((err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`[MS Gaming] Port ${err.port} is busy. Stop the other listener or change PORT.`);
  } else if (err.name === 'MongoServerSelectionError') {
    console.error('[MongoDB] Cannot connect. Check the database service, MONGODB_URI and network access.');
  } else if (stage === 'MongoDB') {
    console.error(`[MongoDB] ${err.name}. Check MONGODB_URI, database access and index permissions.`);
  } else if (stage === 'Vite' && err.code === 'ERR_MODULE_NOT_FOUND') {
    console.error('[Vite] Missing client dependencies. Run npm ci --prefix client.');
  } else if (stage === 'API' && err.code === 'ERR_INVALID_URL') {
    console.error('[API] Use full HTTP or HTTPS origins in SITE_URL and CORS_ORIGIN.');
  } else {
    console.error(`[${stage}] ${err.message}`);
  }
  process.exit(1);
});
