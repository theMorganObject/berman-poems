import { connectToDatabase } from '@/lib/mongodb';
import { ObjectId } from 'mongodb';
import { NextRequest } from 'next/server';
import { normalizePoem, parsePoemInput, parseRevision, PoemValidationError } from '@/lib/poem-model';
import { authorizeAdminWrite, getAdminSession } from '@/lib/auth';
import { buildPoemUpdate } from '@/lib/poem-edit';
import type { Category } from '@/types/category';
import { revalidatePath } from 'next/cache';

export async function GET(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const { id } = params; // Get the `id` from the URL
    if (!/^[a-f\d]{24}$/i.test(id)) return Response.json({ error: 'Invalid poem ID' }, { status: 400 });
    const db = await connectToDatabase();
    const collection = db.collection('poems');

    // Fetch the poem by its ObjectId
    const poem = await collection.findOne({ _id: new ObjectId(id) });

    if (!poem) {
      return new Response(JSON.stringify({ message: 'Poem not found' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify(normalizePoem(poem)), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (error) {
    console.error('Error fetching poem:', error);
    return new Response(JSON.stringify({ error: 'Failed to fetch poem' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}

export async function PUT(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const denied = await authorizeAdminWrite(req);
  if (denied) return denied;
  const { id } = await props.params;
  if (!/^[a-f\d]{24}$/i.test(id)) return Response.json({ error: 'Invalid poem ID' }, { status: 400 });
  try {
    let body;
    try { body = await req.json(); } catch {
      throw new PoemValidationError('Request body must be valid JSON');
    }
    const revision = parseRevision(body?.revision);
    const db = await connectToDatabase();
    const collection = db.collection('poems');
    const record = await collection.findOne({ _id: new ObjectId(id) });
    if (!record) return Response.json({ error: 'Poem not found' }, { status: 404 });
    const categories = await db.collection<Category>('categories').find({}, { projection: { slug: 1 } }).toArray();
    const original = normalizePoem(record);
    // Preserve existing category assignments even if their registry entry was removed.
    const poem = parsePoemInput(body, [...categories.map((category) => category.slug), ...original.categories]);
    if (poem.poemNumber !== original.poemNumber) {
      throw new PoemValidationError('The poem number cannot be changed');
    }
    const session = await getAdminSession();
    if (!session?.user?.email) return Response.json({ error: 'Administrator sign-in required' }, { status: 401 });
    const result = await collection.updateOne({
      _id: record._id,
      _revision: revision === 0 ? { $in: [0, null] } : revision,
    }, buildPoemUpdate(poem, revision, session.user.email));
    if (!result.matchedCount) {
      return Response.json({ error: 'This poem changed since you opened it. Copy your changes, then reload before saving again.' }, { status: 409 });
    }
    revalidatePath('/poems');
    revalidatePath(`/poems/${id}`);
    revalidatePath('/admin');
    return Response.json({ message: 'Poem saved', revision: revision + 1 });
  } catch (error) {
    if (error instanceof PoemValidationError) return Response.json({ error: error.message }, { status: 400 });
    console.error('Failed to update poem:', error);
    return Response.json({ error: 'The poem could not be saved. Your changes are still in the editor.' }, { status: 500 });
  }
}
