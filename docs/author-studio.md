# The Writing Desk

The Writing Desk is Stephen Harlow Berman’s private workspace for composing, finding, editing, and publishing poems. Its address is `/admin`.

## Repository audit

- The existing admin dashboard can search by title and poem number. The existing edit page at `/admin/poems/[id]` uses a client editor and a separate Markdown preview. There is no creation page or admin middleware. Each protected page checks the author’s session on the server.
- NextAuth v4 handles Google OAuth and session cookies. The server requires a verified Google email from `ADMIN_EMAILS`, checks the allowlist again when reading a session, and requires a same-origin request for each poem mutation. NextAuth handles its own OAuth and sign-out protections. [NextAuth configuration](https://next-auth.js.org/configuration/options) and [authentication endpoints](https://next-auth.js.org/getting-started/rest-api).
- `ENABLE_LEGACY_AUTHOR_WORKSPACE` defaults to off. The live homepage responded on December 29, 2026, while `/admin` and `/admin/login` both returned 404. That matches the disabled path in the app. Live Vercel environment settings were unavailable for inspection. [Live archive](https://berman-poems.vercel.app/)
- `POST /api/poems/add` validates and inserts a legacy-shaped poem. `PUT /api/poems/[id]` uses a revision check and a field update. The current editor neither reads the public reader’s preferred `body` and `writtenOn` fields nor shows assignments stored as `categoryIds`. The archive also has non-ISO dates and repeated poem numbers.
- The production `categories` collection defines the hierarchy. Public readers use both category IDs and slugs, expand parent matches to their active descendants, and use seed definitions to fill gaps in the public catalog. The Writing Desk will use stored definitions when offering assignments.
- The home page, archive, poem pages, search, category pages, collection pages, and sitemap query MongoDB at request time. The app also calls Next.js revalidation after writes. Publication can therefore reach readers through the existing app without a deployment for each poem.

## Implementation plan

1. Keep the existing authentication and mutation endpoints. Teach the shared write path to work with both record shapes, retain concurrent edits, and make a publish retry return the original poem.
2. Build one composition and edit form. Use the public verse renderer, a searchable subject hierarchy, local recovery, and deliberate publish and save actions.
3. Add the desk, paginated My Poems list, and creation and editing routes. Redirect old editing links to the new address.
4. Verify security, publishing, legacy data, and responsive behavior with local fixtures. Review the production OAuth settings and rate-limit rule before enabling access.
