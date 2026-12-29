This is a [Next.js](https://nextjs.org/) project bootstrapped with [`create-next-app`](https://github.com/vercel/next.js/tree/canary/packages/create-next-app).

## Getting Started

Use Node.js 24 LTS (see `.nvmrc`). With nvm installed, run `nvm use`,
then install dependencies with `npm ci`.

Create `.env.local` with `MONGODB_URI` pointing to the poetry database.
Database-backed pages require access to that MongoDB instance. The production
build also needs network access to download the Google fonts used by `next/font`.

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

Before committing changes, run:

```bash
npm run lint
npm test
npm run typecheck
npm run build
```

## Author workspace

Open `/admin` to search poems by title or number and edit an existing poem.
The editor supports Markdown preview, location suggestions, dedication, excerpt,
featured status, and category selection. Poem numbers cannot be changed.
Saving updates the reader pages; there is no draft or approval step yet.

Admin access uses Google sign-in through NextAuth with an explicit email allowlist.
The public site remains readable without signing in. Both the existing add-poem
API and the edit API require an authorized session and a matching Origin header.
No password accounts or public registration are enabled.

To enable sign-in, add the variables from `.env.example` to `.env.local`:

1. Create a Google OAuth client of type **Web application**, configure its consent
   screen, and add your accounts as test users if the Google app is in testing.
2. Register `http://localhost:3000/api/auth/callback/google` as an authorized
   redirect URI. Add `https://YOUR_DOMAIN/api/auth/callback/google` for production.
3. Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `NEXTAUTH_URL` (the exact
   local or production origin). Generate a random `NEXTAUTH_SECRET` using the
   command in `.env.example`; it must be at least 32 characters.
4. Set `ADMIN_EMAILS` to the comma-separated Google emails permitted to edit.
   Google must report each email as verified. Restart the server after changing
   these settings. Removing an email revokes its access on subsequent requests.
5. Add the corresponding environment variables to hosting before deploying.

Missing configuration keeps admin access locked. Use `/admin/login` to sign in.
Sessions last eight hours. There is no development authentication bypass.

Categories come from the configured database's `categories` collection, with `slug`,
`name`, and optional `description` fields. No categories are seeded automatically;
an empty category list does not prevent editing. Existing unlisted assignments
are preserved unless deliberately removed in the editor.

Edits store `_revision`, `updatedAt`, and `updatedBy` alongside the existing poem
fields. Atomic revision checks reject stale saves with HTTP 409. This detects
conflicts between editor saves; direct database writes must also update the
revision to participate. It is not a revision history or undo system.

All app reads and writes use the shared MongoDB client, targeting `MONGODB_DB`
(default: `poetry_db`). Set it to a separate development database for save testing.
Tests do not write to the live database. For an end-to-end save check, use a
separate development database and a disposable poem.

After `npm run build`, run `npm run test:admin` to exercise production HTTP
authorization with temporary credentials and an unreachable local database.
This checks redirects, blocked anonymous/cross-site writes, and revoked,
expired, or tampered sessions. Google OAuth and actual save behavior still need
an end-to-end check using configured credentials and a development database.

- [Google provider setup](https://next-auth.js.org/providers/google)
- [NextAuth configuration](https://next-auth.js.org/configuration/options)

Tailwind CSS v4 uses `@tailwindcss/postcss`. Theme tokens and custom utilities
live in `src/app/globals.css`; source files are detected automatically.
Supported browsers are Safari 16.4+, Chrome 111+, and Firefox 128+.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/basic-features/font-optimization) to automatically optimize and load Inter, a custom Google Font.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js/) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/deployment) for more details.
