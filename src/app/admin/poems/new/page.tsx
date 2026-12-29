import { requireAdminPage } from '@/lib/auth';
import { readStoredCategoryDefinitions } from '@/lib/category-store';
import { connectToDatabase } from '@/lib/mongodb';
import { studioSubjects } from '@/lib/studio-model';
import { nextPoemNumber } from '@/lib/studio-repository';
import { PoemForm } from '@/components/admin/PoemForm';

export default async function NewPoemPage() {
  const session = await requireAdminPage();
  const db = await connectToDatabase();
  const [number, definitions] = await Promise.all([nextPoemNumber(db), readStoredCategoryDefinitions(db)]);
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Los_Angeles',
    year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  return <PoemForm
    initial={{ title: '', date: today, content: '', excerpt: '', isFeatured: false, poemNumber: number, categories: [], bodyFormat: 'plain' }}
    choices={studioSubjects(definitions)} today={today} draftKey={'writing-desk:' + session.user?.email + ':new'} />;
}
