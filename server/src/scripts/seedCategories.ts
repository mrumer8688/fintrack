import { connectDb, disconnectDb } from '../config/db';
import { env } from '../config/env';
import { seedDefaultCategories } from '../lib/defaultCategories';

export { DEFAULT_CATEGORIES, seedDefaultCategories } from '../lib/defaultCategories';

async function main(): Promise<void> {
  if (!env.mongodbUri || env.mongodbUri.includes('<db_password>')) {
    console.error(
      '[seed] Refusing to run: MONGODB_URI is not set (or still the placeholder). ' +
        'Copy server/.env.example to server/.env and add the real password first.',
    );
    process.exit(1);
  }

  await connectDb();
  try {
    const count = await seedDefaultCategories();
    console.log(`[seed] Default categories ready: ${count} (idempotent, safe to re-run).`);
  } finally {
    await disconnectDb();
  }
}

if (require.main === module) {
  main().catch((err: Error) => {
    // Sanitized: never print the connection string or password.
    console.error(`[seed] Failed (${err.name}). Check MONGODB_URI and Atlas Network Access.`);
    process.exit(1);
  });
}
