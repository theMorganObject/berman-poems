import { NextResponse } from 'next/server';
import { connectToDatabase } from '@/lib/mongodb';

export async function GET() {
  try {
    const db = await connectToDatabase();
    const collection = db.collection('poems');

    // Get a random poem ID
    const [randomPoem] = await collection
      .aggregate([{ $sample: { size: 1 } }, { $project: { _id: 1 } }])
      .toArray();

    if (!randomPoem) {
      return NextResponse.json({ error: 'No poems found' }, { status: 404 });
    }

    return NextResponse.json({ id: randomPoem._id.toString() });
  } catch (error) {
    console.error('Error fetching random poem ID:', error);
    return NextResponse.json(
      { error: 'Failed to fetch random poem ID' },
      { status: 500 }
    );
  }
}
