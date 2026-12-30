import { connectToDatabase, mongoIdCandidates } from '@/lib/mongodb';
import type { UpdateFilter } from 'mongodb';
import { NextRequest } from 'next/server';
import { normalizePoem, parseRevision, PoemValidationError } from '@/lib/poem-model';
import { authorizeAdminWrite, getAdminSession } from '@/lib/auth';
import { buildPoemUpdate, editFilter, editVersion } from '@/lib/poem-edit';
import { readStoredCategoryDefinitions } from '@/lib/category-store';
import { refreshPoemViews } from '@/lib/poem-revalidation';
import { parseStudioPoem, stringReferences, studioPoem, studioSubjects } from '@/lib/studio-model';
import { isTrashedPoem, untrashedPoems, type ArchiveRecord } from '@/lib/archive-model';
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
    if (isTrashedPoem(record)) return Response.json({ error: 'This poem is in Trash. Restore it before editing.' }, { status: 404 });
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
    const result = await collection.findOneAndUpdate({ ...editFilter(record, revision), ...untrashedPoems },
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

async function changeTrashState(req: NextRequest, params: Promise<{ id: string }>, moveToTrash: boolean) {
  const denied = await authorizeAdminWrite(req);
  if (denied) return denied;
  const { id } = await params;
  if (!id || id.length > 160) return Response.json({ error: 'Invalid poem ID' }, { status: 400 });
  try {
    const body = await req.json().catch(() => null);
    const revision = parseRevision(body?.revision);
    if (moveToTrash && (typeof body.version !== 'string' || !/^[a-f\d]{64}$/.test(body.version))) {
      throw new PoemValidationError('A valid edit version is required.');
    }
    if (!moveToTrash && body.action !== 'restore') throw new PoemValidationError('Choose the restore action.');

    const session = await getAdminSession();
    if (!session?.user?.email) return Response.json({ error: 'Administrator sign-in required' }, { status: 401 });
    const db = await connectToDatabase();
    const collection = db.collection<ArchiveRecord>('poems');
    const matches = await collection.find({ _id: { $in: mongoIdCandidates(id) } }).limit(2).toArray();
    if (matches.length !== 1) return Response.json({ error: 'Poem not found' }, { status: 404 });
    const [record] = matches;
    const wasTrashed = isTrashedPoem(record);
    const result = { message: moveToTrash ? 'Poem moved to Trash' : 'Poem restored' };
    if (wasTrashed === moveToTrash) return Response.json(result);

    const changed = () => Response.json({ error: 'This poem changed. Open it again before continuing.' }, { status: 409 });
    if (revision !== (record._revision ?? 0) || (moveToTrash && body.version !== editVersion(record))) return changed();
    const _revision = revision + 1;
    const update: UpdateFilter<ArchiveRecord> = moveToTrash
      ? { $set: { _revision, trashedAt: new Date(), trashedBy: session.user.email } }
      : { $set: { _revision }, $unset: { trashedAt: '', trashedBy: '' } };
    const { matchedCount } = await collection.updateOne({
      ...editFilter(record, revision), trashedAt: { $exists: wasTrashed },
    }, update);
    if (!matchedCount) return changed();
    refreshPoemViews();
    return Response.json(result);
  } catch (error) {
    if (error instanceof PoemValidationError) return Response.json({ error: error.message }, { status: 400 });
    console.error('Failed to change poem trash state:', error);
    return Response.json({ error: moveToTrash ? 'Unable to move the poem to Trash.' : 'Unable to restore the poem.' }, { status: 500 });
  }
}

export function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return changeTrashState(req, params, true);
}

export function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return changeTrashState(req, params, false);
}
