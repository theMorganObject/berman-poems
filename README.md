# Collected Poems

The public literary archive of Stephen Harlow Berman. The site began with the Poem a Day project on August 21, 2020.

## Run locally

Use Node.js 24 LTS and run `npm ci`. Copy the database settings in [.env.example](.env.example) to `.env.local` and set `MONGODB_URI` and, if needed, `MONGODB_DB` (default `poetry_db`). Then run `npm run dev` and open [localhost:3000](http://localhost:3000).

Set `SITE_URL` to the canonical public origin when deploying to a different domain. It defaults to [berman-poems.vercel.app](https://berman-poems.vercel.app/). Public routes that read poems perform their database queries at request time. The bundled fonts let the build run without a database connection or a font download. Deploy on the existing Vercel Node.js 24 project.

## Verify

```sh
npm run lint
npm run typecheck
npm test
npm run build
npm start
```

With the preview serving the original corpus and editorial access disabled, run `node scripts/check-public-archive.mjs http://localhost:3000 759` to check server-rendered poems, duplicate numbers, month boundaries, legacy links, the sitemap, and the public editorial boundary. The count is an argument for a known snapshot and can be omitted as the corpus grows. Run `node scripts/audit-archive.mjs` for a read-only comparison of counts and source text fingerprints.

## Publishing

Public routes include the [collections](src/app/collections), [complete archive](src/app/poems), [search](src/app/search), and [author information](src/app/about). Permanent poem links use the original MongoDB IDs. A collection can have its own sequence, divisions, and table of contents, and a poem can appear in multiple collections.

The [categories](src/app/categories) index adds thematic discovery across collections. The [thematic categories guide](docs/thematic-categories.md) covers the author’s taxonomy, the category seed, reviewed imports, the uncategorized report, and future chapbooks.

The [poem categorization guide](docs/poem-categorization.md) covers dry-run classification, local inference, editorial review, and recovery.

The public release keeps the previous author workspace disabled by default. Existing NextAuth code can be tested independently with `npm run test:admin` after a build. That test explicitly opts into the workspace with temporary credentials and does not connect to the live database.

The [modernization and data notes](docs/modernization.md) document the source audit, publishing schemas, compatibility decisions, verification, and future editorial requirements.
