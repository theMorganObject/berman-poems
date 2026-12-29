import { ObjectId } from 'mongodb';
import { notFound } from 'next/navigation';
import { requireAdminPage } from '@/lib/auth';
import { connectToDatabase } from '@/lib/mongodb';
import { normalizePoem } from '@/lib/poem-model';
import type { Category } from '@/types/category';
import PoemEditor from '@/components/admin/PoemEditor';

export default async function EditPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminPage();
  const { id } = await params;
  if (!/^[a-f\d]{24}$/i.test(id)) notFound();
  const db = await connectToDatabase();
  const record = await db.collection('poems').findOne({ _id: new ObjectId(id) });
  if (!record) notFound();
  const categories = await db.collection<Category>('categories').find({}).sort({ name: 1 }).toArray();
  return <PoemEditor poem={normalizePoem(record)} revision={record._revision ?? 0}
    categories={categories.map(({ slug, name }) => ({ slug, name }))} />;
}
