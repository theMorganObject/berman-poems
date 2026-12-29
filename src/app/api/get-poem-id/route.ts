import { NextRequest, NextResponse } from 'next/server';
import { connectToDatabase } from '@/lib/mongodb';

export async function GET(req: NextRequest) {
  const poemNumber = req.nextUrl.searchParams.get('number');

  if (!poemNumber) {
    return NextResponse.json(
      { error: 'Poem number is required' },
      { status: 400 }
    );
  }

  try {
    const db = await connectToDatabase();
    const collection = db.collection('poems');

    const poem = await collection.findOne({
      poemNumber: parseInt(poemNumber, 10),
    });

    if (poem) {
      return NextResponse.json({ id: poem._id.toString() });
    } else {
      return NextResponse.json({ error: 'Poem not found' }, { status: 404 });
    }
  } catch (error) {
    console.error('Error fetching poem ID:', error);
    return NextResponse.json(
      { error: 'Internal Server Error' },
      { status: 500 }
    );
  }
}
