export const SITE_NAME = 'Collected Poems';
export const SITE_DESCRIPTION = 'The literary archive of Stephen Harlow Berman, beginning with the Poem a Day project on August 21, 2020.';
export const SITE_URL = new URL(process.env.SITE_URL || 'https://berman-poems.vercel.app');

export function absoluteUrl(path: string): string {
  return new URL(path, SITE_URL).href;
}

export function structuredData(value: object): string {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}
