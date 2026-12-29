import { getServerSession, type NextAuthOptions } from 'next-auth';
import GoogleProvider from 'next-auth/providers/google';
import { notFound, redirect } from 'next/navigation';
import { canSignInGoogle, isAllowedAdmin, isSameOrigin, isValidAdminOrigin } from './admin-policy';

export function isLegacyWorkspaceEnabled() {
  return process.env.ENABLE_LEGACY_AUTHOR_WORKSPACE === 'true';
}

export function isAdminAuthConfigured() {
  return Boolean(isLegacyWorkspaceEnabled() && process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET &&
    (process.env.NEXTAUTH_SECRET?.length || 0) >= 32 && isValidAdminOrigin(process.env.NEXTAUTH_URL) &&
    process.env.ADMIN_EMAILS?.split(',').some((email) => email.trim()));
}

export const authOptions: NextAuthOptions = {
  secret: process.env.NEXTAUTH_SECRET,
  providers: [GoogleProvider({
    clientId: process.env.GOOGLE_CLIENT_ID || '',
    clientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
  })],
  session: { strategy: 'jwt', maxAge: 8 * 60 * 60 },
  pages: { signIn: '/admin/login', error: '/admin/login' },
  callbacks: {
    async signIn({ account, profile }) {
      return isAdminAuthConfigured() && canSignInGoogle(account?.provider, profile?.email,
        profile && 'email_verified' in profile ? profile.email_verified : undefined,
        process.env.ADMIN_EMAILS);
    },
  },
};

export async function getAdminSession() {
  if (!isAdminAuthConfigured()) return null;
  const session = await getServerSession(authOptions);
  // Re-check on every request, so removing an email revokes existing sessions.
  return isAllowedAdmin(session?.user?.email, process.env.ADMIN_EMAILS) ? session : null;
}

export async function requireAdminPage() {
  if (!isLegacyWorkspaceEnabled()) notFound();
  const session = await getAdminSession();
  if (!session) redirect('/admin/login');
  return session;
}

export async function authorizeAdminWrite(request: Request): Promise<Response | null> {
  if (!isLegacyWorkspaceEnabled()) return Response.json({ error: 'Not found' }, { status: 404 });
  if (!await getAdminSession()) {
    return Response.json({ error: 'Administrator sign-in required' }, { status: 401 });
  }
  if (!isSameOrigin(request.headers.get('origin'), process.env.NEXTAUTH_URL || request.url)) {
    return Response.json({ error: 'Cross-site request rejected' }, { status: 403 });
  }
  return null;
}
