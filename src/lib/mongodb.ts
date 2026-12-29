import { MongoClient, ServerApiVersion } from 'mongodb';

let client: MongoClient | undefined;

export async function connectToDatabase() {
  if (!client) {
    const uri = process.env.MONGODB_URI;
    if (!uri) throw new Error('MONGODB_URI is required to read the archive.');
    client = new MongoClient(uri, {
      serverSelectionTimeoutMS: 5000,
      serverApi: { version: ServerApiVersion.v1, strict: true, deprecationErrors: true },
    });
  }
  await client.connect();
  return client.db(process.env.MONGODB_DB || 'poetry_db');
}
