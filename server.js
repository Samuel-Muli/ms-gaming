import 'dotenv/config';
import { MongoClient } from 'mongodb';
import { createApp } from './app.js';

if (process.argv.includes('--production')) process.env.NODE_ENV = 'production';
const PORT = process.env.PORT || 8000;
const mongoClient = new MongoClient(process.env.MONGODB_URI || 'mongodb://localhost:27017');

async function connectDB() {
  await mongoClient.connect();
  const db = mongoClient.db('ms_gaming');

  // Support both the unfiltered feed and the recent moderation view.
  await db.collection('posts').createIndex({ isDeleted: 1, category: 1, isPinned: -1, createdAt: -1 });

  await db.collection('posts').createIndex({ isPinned: -1, createdAt: -1 });
  await db.collection('posts').createIndex({ createdAt: -1 });

  // Comments: supports the paginated "top-level comments for a post" query
  // plus fetching replies for a batch of parents.
  await db.collection('comments').createIndex({ postId: 1, parentId: 1, createdAt: 1 });

  await db.collection('article_comments').createIndex({ slug: 1 });

  // Likes live in their own collection now instead of an array embedded on
  // the post document (embedded arrays don't scale well past MongoDB's
  // 16MB document cap on a post that goes viral). Unique index also
  // prevents double-like race conditions.
  await db.collection('likes').createIndex({ postId: 1, userId: 1 }, { unique: true });

  // Unified content collection for articles / phone reviews / laptop
  // reviews / event pages — see scripts/sync-content.js.
  await db.collection('content').createIndex({ slug: 1 }, { unique: true });
  await db.collection('content').createIndex({ category: 1, publishedAt: -1 });
  await db.collection('content').createIndex({ publishedAt: -1, slug: 1 });

  await db.collection('media_uploads').createIndex({ postId: 1 });
  return db;
}

if (
  !process.env.CLERK_SECRET_KEY ||
  !(process.env.CLERK_PUBLISHABLE_KEY || process.env.VITE_CLERK_PUBLISHABLE_KEY)
) {
  console.warn('Missing Clerk credentials. Account features require matching Clerk keys.');
}

connectDB()
  .then((db) => createApp({ db }).listen(PORT, () => console.log(`M S Gaming listening on port ${PORT}`)))
  .catch((err) => {
    console.error('Startup failed:', err.name, err.code);
    process.exit(1);
  });
