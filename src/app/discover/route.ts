import { redirect } from 'next/navigation';
import { randomPoemId } from '@/lib/archive-repository';
import { poemPath } from '@/lib/archive-model';

export async function GET() {
  let id: string | undefined;
  try {
    id = await randomPoemId();
  } catch {
    return new Response('The archive is temporarily unavailable.', { status: 503 });
  }
  redirect(id ? poemPath(id) : '/poems');
}
