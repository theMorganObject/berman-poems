import { cache } from 'react';
import { getArchive } from './archive-repository';
import { buildCategoryIndex } from './category-model';
import { readCategoryDefinitions } from './category-store';
import { connectToDatabase } from './mongodb';

export const getCategoryIndex = cache(async () => {
  const db = await connectToDatabase();
  const [categories, archive] = await Promise.all([readCategoryDefinitions(db), getArchive()]);
  return buildCategoryIndex(categories, archive.categoryReferences);
});
