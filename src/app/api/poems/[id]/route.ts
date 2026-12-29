import { connectToDatabase, mongoIdCandidates } from '@/lib/mongodb';
import { NextRequest } from 'next/server';
import { normalizePoem, parseRevision, PoemValidationError } from '@/lib/poem-model';
import { authorizeAdminWrite, getAdminSession } from '@/lib/auth';
import { buildPoemUpdate, editFilter, editVersion } from '@/lib/poem-edit';
import { readStoredCategoryDefinitions } from '@/lib/category-store';
import { refreshPoemViews } from '@/lib/poem-revalidation';
import { parseStudioPoem, stringReferences, studioPoem, studioSubjects } from '@/lib/studio-model';
import type { ArchiveRecord } from '@/lib/archive-model';
import { legacyPublicPoem } from '@/lib/archive-repository';

export async function GET(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const { id } = params; // Get the `id` from the URL
    if (!id || id.length > 160) return Response.json({ error: 'Invalid poem ID' }, { status: 400 });
    const poem = await legacyPublicPoem(id);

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
  if (!id || id.length > 160) return Response.json({ error: 'Invalid poem ID' }, { status: 400 });
  try {
    let body;
    try { body = await req.json(); } catch {
      throw new PoemValidationError('Request body must be valid JSON');
    }
    const revision = parseRevision(body?.revision);
    const db = await connectToDatabase();
    const collection = db.collection<ArchiveRecord>('poems');
    const matches = await collection.find({ _id: { $in: mongoIdCandidates(id) } }).limit(2).toArray();
    if (matches.length !== 1) return Response.json({ error: 'Poem not found' }, { status: 404 });
    const [record] = matches;
    const changed = () => Response.json({ error: 'This poem changed since you opened it. Open it again to compare before saving.' }, { status: 409 });
    if (revision !== (record._revision ?? 0) || (body.version !== undefined && body.version !== editVersion(record))) return changed();
    const definitions = await readStoredCategoryDefinitions(db);
    const subjects = studioSubjects(definitions);
    const original = studioPoem(record, definitions, subjects).input;
    // Older callers send only legacy slugs. Keep their existing ID-backed assignments.
    const currentIds = new Set(stringReferences(record.categoryIds));
    const legacyCategories = body.version === undefined && body.categories === undefined ? original.categories : body.categories;
    const legacy = body.version === undefined && Array.isArray(legacyCategories);
    const poem = parseStudioPoem(legacy ? {
      ...body, categories: [...new Set([...legacyCategories, ...subjects
        .filter(({ id }) => currentIds.has(id)).map(({ slug }) => slug)])],
    } : body, subjects, original, stringReferences(record.categories));
    if (poem.poemNumber !== original.poemNumber) {
      throw new PoemValidationError('The poem number cannot be changed');
    }
    const session = await getAdminSession();
    if (!session?.user?.email) return Response.json({ error: 'Administrator sign-in required' }, { status: 401 });
    const result = await collection.findOneAndUpdate(editFilter(record, revision),
      buildPoemUpdate(record, poem, original, subjects, revision, session.user.email), { returnDocument: 'after' });
    if (!result) return changed();
    refreshPoemViews();
    return Response.json({ message: 'Poem saved', revision: revision + 1, version: editVersion(result) });
  } catch (error) {
    if (error instanceof PoemValidationError) return Response.json({ error: error.message }, { status: 400 });
    console.error('Failed to update poem:', error);
    return Response.json({ error: 'The poem could not be saved. Your changes are still in the editor.' }, { status: 500 });
  }
}
