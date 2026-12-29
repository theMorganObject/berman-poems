import NextAuth from 'next-auth';
import { authOptions, isAdminAuthConfigured, isLegacyWorkspaceEnabled } from '@/lib/auth';

const handler = NextAuth(authOptions);

async function configuredHandler(request: Request, context: { params: Promise<{ nextauth: string[] }> }) {
  if (!isLegacyWorkspaceEnabled()) return Response.json({ error: 'Not found' }, { status: 404 });
  if (!isAdminAuthConfigured()) {
    return Response.json({ error: 'Administrator sign-in is not configured' }, { status: 503 });
  }
  // NextAuth v4 expects resolved route parameters.
  return handler(request, { params: await context.params });
}

export { configuredHandler as GET, configuredHandler as POST };
