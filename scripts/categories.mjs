import { readFile } from 'node:fs/promises';
import { loadEnvFile } from 'node:process';
import { MongoClient, MongoError, ServerApiVersion } from 'mongodb';
import { assignCategories, removeCategories, seedCategories, uncategorizedPoems } from '../src/lib/category-store.ts';

const [command, ...args] = process.argv.slice(2);
const apply = args.includes('--apply');
const files = args.filter((arg) => arg !== '--apply');
const needsFile = command === 'import' || command === 'remove';

if (!['seed', 'import', 'remove', 'uncategorized'].includes(command) || files.length !== Number(needsFile)
  || (command === 'uncategorized' && args.length)) {
  console.error('Usage: node scripts/categories.mjs seed [--apply] | import <file.json> [--apply] | remove <file.json> [--apply] | uncategorized');
  process.exit(1);
}

for (const envFile of ['.env.local', '.env']) {
  try { loadEnvFile(envFile); } catch (error) { if (error.code !== 'ENOENT') throw error; }
}

const { MONGODB_URI, MONGODB_DB = 'poetry_db' } = process.env;
if (!MONGODB_URI) throw new Error('Set MONGODB_URI before using the category tool.');

const client = new MongoClient(MONGODB_URI, {
  serverSelectionTimeoutMS: 6000,
  serverApi: { version: ServerApiVersion.v1, strict: true },
});

try {
  const db = client.db(MONGODB_DB);
  const input = needsFile ? JSON.parse(await readFile(files[0], 'utf8')) : undefined;
  const result = command === 'seed' ? await seedCategories(db, apply)
    : command === 'import' ? await assignCategories(db, input, apply)
    : command === 'remove' ? await removeCategories(db, input, apply)
    : await uncategorizedPoems(db);
  console.log(JSON.stringify({ database: db.databaseName, mode: apply ? 'apply' : 'read-only', result }, null, 2));
} catch (error) {
  console.error(error instanceof MongoError ? 'MongoDB operation failed: ' + (error.code ?? error.name) : error.message);
  process.exitCode = 1;
} finally {
  await client.close();
}
