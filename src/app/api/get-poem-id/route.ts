import type { NextRequest } from 'next/server';
import { poemIdsByNumber } from '@/lib/archive-repository';

export async function GET(request: NextRequest) {
  const number = request.nextUrl.searchParams.get('number') ?? '';
  if (!/^\d{1,15}$/.test(number)) return Response.json({ error: 'A valid poem number is required' }, { status: 400 });
  try {
    const ids = await poemIdsByNumber(Number(number));
    if (!ids.length) return Response.json({ error: 'Poem not found' }, { status: 404 });
    return Response.json({ id: ids[0], ...(ids.length > 1 ? { ids } : {}) });
  } catch {
    return Response.json({ error: 'Failed to look up poem number' }, { status: 500 });
  }
}
