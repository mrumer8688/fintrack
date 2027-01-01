/**
 * Local verification only (npm run test:db): spins up an in-memory
 * MongoDB, connects through the real connectDb(), and runs the
 * category seed twice to prove it is idempotent. Never touches Atlas
 * and needs no password. Kept outside src/ so the production build
 * (tsc) does not depend on the dev-only mongodb-memory-server.
 */
import { mkdirSync, rmSync } from 'fs';
import { join } from 'path';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { connectDb, disconnectDb } from '../src/config/db';
import { Category } from '../src/models/Category';
import { DEFAULT_CATEGORIES, seedDefaultCategories } from '../src/scripts/seedCategories';

async function main(): Promise<void> {
  // dbPath under the workspace: /tmp may be a small tmpfs that mongod
  // refuses (needs >= 500MB free).
  const dbPath = join(__dirname, '..', '.tmp-mongo-verify');
  mkdirSync(dbPath, { recursive: true });
  const mongod = await MongoMemoryServer.create({ instance: { dbPath } });
  try {
    const connected = await connectDb(mongod.getUri('fintrack'));
    if (!connected) throw new Error('connectDb returned false for in-memory URI');

    await Category.init(); // ensure unique index exists before upserts

    const first = await seedDefaultCategories();
    const second = await seedDefaultCategories();
    const names = (await Category.find({ isDefault: true }).sort({ name: 1 })).map((c) => c.name);

    console.log(`[verify] seed run 1: ${first} default categories`);
    console.log(`[verify] seed run 2: ${second} default categories (idempotent)`);
    console.log(`[verify] categories: ${names.join(', ')}`);

    if (first !== DEFAULT_CATEGORIES.length || second !== DEFAULT_CATEGORIES.length) {
      throw new Error(`Expected ${DEFAULT_CATEGORIES.length} categories, got ${first}/${second}`);
    }
    console.log('[verify] PASS');
  } finally {
    await disconnectDb();
    await mongod.stop();
    rmSync(dbPath, { recursive: true, force: true });
  }
}

main().catch((err: Error) => {
  console.error(`[verify] FAIL (${err.name}): ${err.message}`);
  process.exit(1);
});
