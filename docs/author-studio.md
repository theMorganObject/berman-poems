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

## Writing and publishing

1. Open `/admin/login` and sign in with your approved Google account.
2. Choose **Write a poem**. Enter the title, select the date you wrote it, and type or paste your verse. The form suggests today’s date in Pacific time and the next number in your archive. You can change both before publishing.
3. Add a location, dedication, or excerpt when useful. **Use the opening line** fills the excerpt field for you. Use **Subjects and themes** to browse, search, select, and remove categories.
4. Read the preview alongside the editor. On a phone, switch between **Write** and **Preview**. Plain verse is the default for new poems, and the **Text format** menu retains Markdown for poems that use it.
5. Choose **Publish poem**. The confirmation links to the public poem and lets you write another. The poem also joins the ongoing Poem a Day collection.
6. To revisit a poem, open **My poems**, find it by title, number, phrase, date, or subject, and choose **Edit**. The existing number stays fixed. Use **Save changes** to update the same public address.

The editor warns when you leave with unsaved changes. This tab can recover unsaved writing after a reload or a fresh sign-in. The recovery copy lives in browser session storage. A recovered draft remains unpublished until you save or publish it. If another edit changed the poem, copy the recovered writing and compare it with the current version before saving.

## Storage and public views

- New poems use a permanent MongoDB ID with `body`, `bodyFormat`, `writtenOn`, and an explicit publication date and status. The publish button sends an idempotency key so a retry returns the original publication. Poems can share a number or composition date.
- Existing poems retain their IDs, URLs, and stored publication status. The edit path reads the same body and date as the public reader. Saving only touches fields the author changed and checks both the revision and the original editable fields. Unchanged legacy dates, literary text, notes, and collection membership stay as stored.
- The subject picker shows active stored categories and combines legacy slugs with category IDs, including assignments made by earlier automated and editorial work. Removing an active subject clears both kinds of reference. Historical unavailable references are retained. New assignments are validated against the active hierarchy.
- Writes invalidate the root layout so linked public views refresh on subsequent visits. Live pages continue to read from the archive at request time. [Next.js path revalidation](https://nextjs.org/docs/app/api-reference/functions/revalidatePath)

## Production review

Keep the existing `ENABLE_LEGACY_AUTHOR_WORKSPACE` gate off while reviewing the production configuration. The local checks use fixture sessions, so the real Google callback and Stephen’s account still need an authorized end-to-end sign-in and sign-out check.

1. Set `NEXTAUTH_URL` to the exact HTTPS production origin. Set a strong generated `NEXTAUTH_SECRET` of at least 32 characters. Store it and the Google client credentials in the deployment environment.
2. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` for the project. Register the exact Google callback URL, `https://berman-poems.vercel.app/api/auth/callback/google` for the current production domain. Set `ADMIN_EMAILS` to Stephen’s verified Google address. Use separate preview credentials and a disposable database for preview publication checks. [NextAuth Google provider](https://next-auth.js.org/providers/google)
3. Configure a Vercel Firewall rate-limit rule for paths starting with `/api/auth/`. A 60-second fixed window and 30 requests per IP is a starting point for this single-author workflow. Confirm the project’s plan, that normal sign-in works within the limit, and that the rule applies to the intended deployment. The rate limit is a project setting and remains to be verified in production. [Vercel WAF rate limiting](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting)
4. On an authorized preview, confirm that Stephen can sign in, open the desk, and sign out. Verify that session cookies are Secure, HttpOnly, and SameSite on HTTPS. With a signed-out browser, confirm that protected pages require login and direct mutation requests are denied. Use the isolated fixture suite for test publications. [NextAuth session settings](https://next-auth.js.org/configuration/options)
5. After review, set `ENABLE_LEGACY_AUTHOR_WORKSPACE=true` in production and deploy the reviewed build. Verify sign-in and sign-out on the canonical HTTPS site before handing over the workspace. To disable author access again, turn the flag off and redeploy.

The desk and its pages have a noindex directive. Each protected page checks the server session before loading poem data. Mutation endpoints recheck the allowlist and require a matching origin. The public site's analytics excludes the desk.

## Verification

```sh
npm run lint
npm run typecheck
npm test
npm run build
npm run test:admin
```

To test publication, editing, search, category counts, and sign-out end to end, point `STUDIO_TEST_MONGODB_URI` to a disposable MongoDB server on loopback and run `npm run test:studio` after building. The script makes and drops a uniquely named fixture database. Set `STUDIO_TEST_CHROME` to a Chrome executable to run the desktop, tablet, and phone checks. Set `STUDIO_TEST_AXE` to a local `axe.min.js` file to include the accessibility scan.

On December 29, 2026, lint, type checking, 37 unit tests, the production build, and the local admin, thematic category, and Writing Desk integration checks passed. Chrome verified draft recovery, navigation warnings, category selection, publication, and editing. The desk, management list, and forms had no axe WCAG A/AA violations at 390, 768, and 1280 pixels. The database checks used isolated local fixtures.
