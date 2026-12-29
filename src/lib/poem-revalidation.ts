import { revalidatePath } from 'next/cache';

// Poem data drives reader pages, indexes, collections, and the sitemap.
export function refreshPoemViews() {
  revalidatePath('/', 'layout');
}
