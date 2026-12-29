import { randomPoemId } from '@/lib/archive-repository';

export async function GET() {
  try {
    const id = await randomPoemId();
    return id ? Response.json({ id }) : Response.json({ error: 'No poems found' }, { status: 404 });
  } catch {
    return Response.json({ error: 'Failed to fetch random poem ID' }, { status: 500 });
  }
}
