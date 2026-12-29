import { notFound, redirect } from 'next/navigation';
import { requireAdminPage } from '@/lib/auth';
import { studioEditPath } from '@/lib/studio-model';

export default async function PreviousEditPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminPage();
  const { id } = await params;
  if (!id || id.length > 160) notFound();
  redirect(studioEditPath(id));
}
