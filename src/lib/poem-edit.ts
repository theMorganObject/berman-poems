import type { PoemInput } from '../types/poem';

export function buildPoemUpdate(poem: PoemInput, revision: number, editor: string) {
  return {
    $set: { ...poem, _revision: revision + 1, updatedAt: new Date(), updatedBy: editor },
    // Omitting optional fields in $set would leave the old values in MongoDB.
    ...(!poem.location || !poem.dedication ? {
      $unset: {
        ...(!poem.location ? { location: '' as const } : {}),
        ...(!poem.dedication ? { dedication: '' as const } : {}),
      },
    } : {}),
  };
}
