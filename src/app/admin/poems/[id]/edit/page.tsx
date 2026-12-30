import { notFound } from 'next/navigation';
import { requireAdminPage } from '@/lib/auth';
import { readStoredCategoryDefinitions } from '@/lib/category-store';
import { connectToDatabase, mongoIdCandidates } from '@/lib/mongodb';
import { editVersion } from '@/lib/poem-edit';
import { studioPoem, studioSubjects } from '@/lib/studio-model';
import { isTrashedPoem, type ArchiveRecord } from '@/lib/archive-model';
import { PoemForm } from '@/components/admin/PoemForm';

export default async function EditPoemPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireAdminPage();
  const { id } = await params;
  if (!id || id.length > 160) notFound();
  const db = await connectToDatabase();
  const [matches, definitions] = await Promise.all([
    db.collection<ArchiveRecord>('poems').find({ _id: { $in: mongoIdCandidates(id) } }).limit(2).toArray(),
    readStoredCategoryDefinitions(db),
  ]);
  if (matches.length !== 1) notFound();
  const [record] = matches;
  if (isTrashedPoem(record)) notFound();
  const choices = studioSubjects(definitions);
  const poem = studioPoem(record, definitions, choices);
  const publishedOn = record.publishedAt instanceof Date ? record.publishedAt.toISOString()
    : typeof record.publishedAt === 'string' ? record.publishedAt : undefined;
  return <PoemForm initial={poem.input} choices={choices} unavailable={poem.unavailableSubjects} today=""
    draftKey={'writing-desk:' + session.user?.email + ':' + poem.id} editing={{
      id: poem.id, revision: typeof record._revision === 'number' ? record._revision : 0,
      version: editVersion(record), published: poem.published, publishedOn, notes: poem.notes,
    }} />;
}
