# Thematic categories and chapbooks

Categories connect poems by subject across the archive. Collections remain published bodies of work with their own reading order. A later chapbook can select and arrange poems from many categories while using the collection publishing model.

## Taxonomy and storage

The provisional seed contains the author’s eight primary categories and 32 subordinate entries in the supplied order. Nature’s five subjects sit beneath Topics and Nature. Names and punctuation are preserved in the [seed](../src/lib/category-seed.ts).

Categories live in MongoDB’s `categories` collection. A category has an immutable ID, a unique lowercase slug, a parent ID or null, a sibling sort order, and an active, draft, or archived status. It can also have an author-supplied description, a local cover image, timestamps, and `hideWhenEmpty`. Keep IDs and slugs when editing display names. Public paths follow the hierarchy, for example `/categories/topics/nature/birds-and-flowers`. A globally unique leaf slug also redirects to the canonical hierarchical URL.

Each poem stores its confirmed links as category IDs in `categoryIds`. This allows a poem to belong to many categories without creating new poem records. The reader also resolves existing `categories` slug arrays from the earlier author workspace. Parent counts include all active descendants, and a poem assigned to multiple descendants is counted once. Public counts and navigation include published poems. Draft or archived category branches are omitted, and `hideWhenEmpty` can omit an active category until it or a descendant has published assignments.

The public reader overlays seed definitions that are absent from the database. This exposes the provisional index on a fresh deployment without writing data. Stored records take precedence and can archive a seed category to keep it out of discovery. The seed command validates IDs, slugs, parent references, and cycles, and inserts missing definitions without overwriting editorial changes.

## Reviewed category assignments

Use the same MongoDB environment variables as the app. Each write command defaults to a read-only preview. Pass `--apply` after reviewing the command and input.

```sh
node scripts/categories.mjs seed
node scripts/categories.mjs seed --apply
node scripts/categories.mjs uncategorized
node scripts/categories.mjs import reviewed-assignments.json
node scripts/categories.mjs import reviewed-assignments.json --apply
node scripts/categories.mjs remove reviewed-assignments.json --apply
```

A reviewed assignment file is an array of exact poem and category IDs.

```json
[
  { "poemId": "REPLACE_WITH_POEM_ID", "categoryId": "theme:italy" },
  { "poemId": "REPLACE_WITH_POEM_ID", "categoryId": "theme:musical-life-and-instruments" }
]
```

Seed the stored definitions before importing. The service checks every row before submitting a batch. It rejects unknown poems or categories and blocks assignments to inactive branches. Replaying an import or removal is safe. Removal clears the stable ID and its matching legacy slug on the same poem. The uncategorized report lists poem IDs, titles, dates, and status, including drafts where present. These commands are for editorial use outside the public site. The feature adds no public write routes and creates no assignments automatically.

## Future chapbooks

Use the existing `collections` and `collectionPoems` records for chapbooks. A future studio can use a category to find candidates, then let an editor choose individual poem IDs and define their order, divisions, title, foreword, and cover. Store that selection in the collection’s own membership records so subsequent taxonomy edits do not alter an edition. The collection ID, ordered contents, and publication metadata can later serve as the source for PDF or EPUB export.

## Verify

Run `npm test`, `npm run lint`, `npm run typecheck`, and `npm run build`. To verify real MongoDB writes and public routes, start a disposable MongoDB instance on loopback and run `node scripts/check-thematic-categories.mjs` with `MONGODB_URI` set in the environment. The check creates and removes a uniquely named local fixture database.

The feature was verified with 24 unit tests, the production build, both existing smoke checks, and the new fixture check against a loopback MongoDB 8.0 server. The fixture check exercised repeated seeding and imports, removal of both stable IDs and legacy slugs, branch visibility, deduplicated counts, and search and reading links. Chrome ran the public preview at 390, 768, and 1440 pixels. Axe reported zero violations in the 12 scanned desktop and mobile views.

Read-only audits before and after implementation found 759 production poems and the same source fingerprint. The taxonomy was previewed from the seed definitions, with assignment writes confined to the local fixture database.
