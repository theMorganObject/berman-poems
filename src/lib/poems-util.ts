import { ObjectId } from 'mongodb';
import { Poem } from '@/types/poem';
import { normalizePoem } from './poem-model';
import { connectToDatabase as getDatabase } from './mongodb';

const COLLECTION_NAME = 'poems';

async function connectToDatabase() {
  const db = await getDatabase();
  return db.collection(COLLECTION_NAME);
}

export async function getAllPoems(): Promise<Poem[]> {
  try {
    const collection = await connectToDatabase();

    const poems = await collection.find({}).sort({ date: 1 }).toArray();

    return poems.map(normalizePoem);
  } catch (error) {
    console.error('Error fetching poems:', error);
    throw new Error('Failed to fetch poems');
  }
}

export async function getAllPoemIds(): Promise<string[]> {
  try {
    const collection = await connectToDatabase();

    const poems = await collection
      .find({}, { projection: { _id: 1 } })
      .sort({ date: 1 })
      .toArray();

    return poems.map((poem) => poem._id.toString());
  } catch (error) {
    console.error('Error fetching poem IDs:', error);
    throw new Error('Failed to fetch poem IDs');
  }
}

export async function getPoemById(poemId: string): Promise<Poem | null> {
  try {
    const collection = await connectToDatabase();

    const poem = await collection.findOne({ _id: new ObjectId(poemId) });

    if (!poem) return null;

    return normalizePoem(poem);
  } catch (error) {
    console.error('Error fetching poem:', error);
    throw new Error('Failed to fetch poem');
  }
}
