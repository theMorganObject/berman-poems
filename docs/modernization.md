# Collected Poems modernization

## Baseline

The baseline is `8ca27f2`, the merge of the earlier author workspace. It uses Node 24, Next.js 16.4.2 App Router, React 19.3.1, MongoDB driver 7.7.0, and strict TypeScript. Next.js 16 is in [Active LTS](https://nextjs.org/support-policy). The project already uses Route Handlers and async route parameters, so a major framework upgrade, ORM, or new UI library is unnecessary. The TypeScript include list referenced two individual paths that were already covered by glob patterns, including a missing test endpoint.

| Existing route | Rendering and data before modernization |
| --- | --- |
| `/` | Prerendered marketing page. A client button asks `/api/random-poem` for an ID. |
| `/poems` | Prerenders the complete MongoDB corpus and serializes it into a client grid. A blocking modal defaults to August 2020 and has a hardcoded year list. |
| `/poems/[slug]` | Reads a MongoDB ObjectId and loads every poem ID for navigation. The client stepper uses the poem API when moving between poems. |
| `/poems/search` | Prerenders a client number keypad, which calls the number-to-ID API. |
| `/info` | Prerendered placeholder copy. |
| `/api/get-poem-id` | Finds one document by number and returns its ID, hiding duplicate numbers. |
| `/api/random-poem` | Samples one MongoDB poem. |
| `/api/poems/[id]`, `/api/poems/add` | Reads or mutates existing poem documents. Mutations require the prior author's session and same-origin requests. |
| `/admin`, `/admin/login`, `/admin/poems/[id]`, `/api/auth/[...nextauth]` | Dynamic author workspace merged before this phase. |

The baseline home page hardcodes its advertised count. The archive uses local-time getters on ISO dates, so in negative UTC offsets September 1 at midnight UTC falls in August. The baseline has icon-only navigation, a blocker before archive browsing, independently scrolling verse, default site-wide metadata for poems, and no collection metadata or sitemap. It ships the archive to the browser to filter and downloads Google fonts at build time. Obsolete public components, including the modal, keypad, stepper, and placeholder About component, were candidates for removal after their replacements were in place.

The read-only database audit found 759 poems. There were 752 ISO composition dates, seven recorded as `Unknown`, 55 repeated dates, and 15 numbers shared by two records each. Both poems numbered 6 are dated August 26, 2020. Poem 12 is dated September 1, 2020. The database contains a single `poems` collection and no publication timestamps or collection definitions. The homepage therefore shows the latest dated poems until publication dates are available. The original Poem a Day collection appears as a read model for the existing archive. Any historical division needs author-supplied associations.

ESLint 9 was marked deprecated in the dependency lockfile. The project uses ESLint 10 with its existing Next.js config. Some plugins bundled with that config still list only ESLint 9 in their peer ranges, so npm can report peer warnings. [Next.js ESLint compatibility notes](https://nextjs.org/docs/app/api-reference/config/eslint)

The modernization branch uses Next.js 16.5.3 and the matching ESLint config. The update includes the fixes released in 16.5.2. [December 2026 security release](https://nextjs.org/blog/december-2026-security-release)

## Data and publishing

The public repository reads the configured MongoDB through the existing driver. Public routes render on the server at request time. The library catalog projects metadata and pages results server-side, with source text fetched only for reading or matching excerpts. Public builds can compile without access to the live database. Canonical and sitemap URLs use `SITE_URL`, defaulting to the existing production origin.

The reader works directly with the existing database schema. A legacy record with a string `content` field and no `status` is an existing publication. New records and collection definitions must explicitly be `published` to be public. A future record can use `body` with `bodyFormat` of `plain` or `markdown`, `writtenOn`, `publishedAt`, `slug`, `notes`, and other fields independently of the legacy `content` and `date`. Composition dates are calendar values and may have month or year precision. Publication dates are only shown when recorded. The original stored literary strings are read directly.

The sitemap includes canonical poem and collection URLs. A publication feed can be added once the corpus has actual publication timestamps. Composition dates cannot establish feed publication order.

The original Poem a Day is a known collection. The read model presents the legacy series there until those records have explicit membership. The automatic association exists only in the read model. A legacy document can override it through an explicit membership or an empty `collectionSlugs` array. Unassigned records appear in the complete archive. Additional volumes and category associations are editorial decisions made through published collection definitions and memberships.

Collection definitions in `collections` use a unique lowercase URL slug, title, optional subtitle, description, introduction, coverImage, and optional ordered sections with `id`, `title`, and `position`. Ordering is `chronological` or `curated`. Entries in `collectionPoems` use `collectionId`, `poemId`, optional `sectionId`, `position`, and `sequenceNumber`. IDs may be BSON ObjectIds or strings referring to those IDs. For simpler data sources, poems can use `collectionSlugs` and omit the join documents. The canonical poem path uses the database ID. A valid unique supplied slug can resolve to the same poem, and collection context uses a query parameter.

For any future data migration, take and restore-test a backup first. Rehearse in an isolated clone, plan repeatable changes keyed by immutable IDs, and compare counts, field-level diffs, and the source digest before and after. `node scripts/audit-archive.mjs` reads the configured database and reports aggregate counts and a digest, without printing poems or modifying the database.

## Future editorial studio

The public phase leaves the prior author workspace disabled by default. A future studio should protect every page and mutation, preserve whitespace in the editor and previews, autosave drafts, validate publication status and schedules, and record recoverable revisions. Collection management should support keyboard-accessible reordering and divisions without changing poem IDs. Older-work imports should support dry runs and duplicate review, preserve the source, and be repeatable. Exports should include poems, collection relationships, and revision metadata for independent backup and restoration.

## Verification

- The original and final read-only audits both found 759 poems and returned the same document fingerprint, `69358cc3f036e907b2c5838ca0c27628772a3c2a57b50bdd3d3257dad5133f90`. The public read model matched each ID, nonempty title, and exact source body against its database record.
- The public HTTP smoke test verified the 759 sitemap poem URLs, both results for number 6, the August–September boundary, collection pagination, full-text phrase matching, published reading pages, legacy redirects, and the default 404 responses for editorial endpoints.
- Headless Chrome captured the public routes and checked the three-line and 138-line source samples at 390, 768, and 1440 pixels. The browser checks exercised font size, focus mode, bookmark persistence, and print styles. Axe reported zero violations across the 13 scanned desktop and mobile views.
- The desktop archive response fell from 925,031 to 64,111 decoded HTML bytes in the browser comparison. The archive sends one page of results, and the collection table of contents renders 36 entries per page.
- Lint, type checking, 17 unit tests, the opted-in legacy author smoke test, and a production build passed. The build used an unreachable local MongoDB address to verify that it compiles independently of database access.

The before and after screenshots and browser reports are in the local `out/modernization` directory.

## Illustration

The quill and books engraving uses the built-in image generator. The web-optimized asset is [public/quill-and-books.webp](../public/quill-and-books.webp).

> Fine-press literary website hero illustration, original nineteenth-century copperplate engraving on blank warm ivory paper. Vertical 4:5 composition. A tall, graceful, dark feather quill leaning diagonally to the right from a small antique square glass ink bottle, on two well-worn closed clothbound books with visible fore-edges, with a single loose page peeking below. A small sprig beside the books. Black and deep sepia ink, precise fine etched cross-hatching and speckle, warm parchment undertones, substantial blank ivory margin on all edges, grounded bottom center, no frame. Naturalistic still life with a distinctive, airy feather silhouette, authentic hand-printed bookplate character. No letters, no words, no ruled writing, no people, no modern objects.
