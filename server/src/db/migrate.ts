import { initDatabase, closeDatabase } from './pool.js';

async function main() {
  const connected = await initDatabase();
  if (!connected) {
    console.error('Set DATABASE_URL before running db:migrate.');
    process.exit(1);
  }
  await closeDatabase();
  console.log('Migration complete.');
}

main().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
