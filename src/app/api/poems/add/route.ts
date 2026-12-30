import { NextRequest } from 'next/server';
import { MongoServerError } from 'mongodb';
import { isTrashedPoem, poemPath, type ArchiveRecord } from '@/lib/archive-model';
import { readStoredCategoryDefinitions } from '@/lib/category-store';
import { connectToDatabase } from '@/lib/mongodb';
import { buildPublication } from '@/lib/poem-edit';
import { PoemValidationError } from '@/lib/poem-model';
import { refreshPoemViews } from '@/lib/poem-revalidation';
import { authorizeAdminWrite, getAdminSession } from '@/lib/auth';
import { parseStudioPoem, studioSubjects } from '@/lib/studio-model';

export async function POST(req: NextRequest) {
  const denied = await authorizeAdminWrite(req);
  if (denied) return denied;
  try {
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      throw new PoemValidationError('Request body must be valid JSON');
    }
    const author = (await getAdminSession())?.user?.email;
    if (!author) return Response.json({ error: 'Administrator sign-in required' }, { status: 401 });
    const db = await connectToDatabase();
    const poem = parseStudioPoem(body, studioSubjects(await readStoredCategoryDefinitions(db)));
    const record = buildPublication(poem, author, (body as { requestId?: unknown }).requestId);
    const collection = db.collection<ArchiveRecord>('poems');
    const id = record._id.toString();
    const result = { message: 'Poem published', id, url: poemPath(id) };
    try {
      await collection.insertOne(record);
    } catch (error) {
      if (!(error instanceof MongoServerError) || error.code !== 11000 || !record._publication) throw error;
      const existing = await collection.findOne({ _id: record._id }, { projection: { _publication: 1, trashedAt: 1 } });
      if (!existing) throw error;
      if (isTrashedPoem(existing)) {
        return Response.json({ error: 'This publication is in Trash. Restore it from My poems to make it public again.' }, { status: 409 });
      }
      if (existing._publication !== record._publication) {
        return Response.json({ error: 'This request already published a different version. Your changes are still in the editor.',
          existingUrl: poemPath(id) }, { status: 409 });
      }
      refreshPoemViews();
      return Response.json(result);
    }
    refreshPoemViews();
    return Response.json(result, { status: 201 });
  } catch (error) {
    if (error instanceof PoemValidationError) {
      return Response.json({ error: error.message }, { status: 400 });
    }
    console.error('Failed to insert poem:', error);
    return new Response(JSON.stringify({ error: 'Failed to add the poem' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}
