import { notFound, redirect } from 'next/navigation';
import { getAdminSession, isAdminAuthConfigured, isLegacyWorkspaceEnabled } from '@/lib/auth';
import { SignInButton } from '@/components/admin/AuthButtons';

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (!isLegacyWorkspaceEnabled()) notFound();
  if (await getAdminSession()) redirect('/admin');
  const { error } = await searchParams;
  return <section className="studio-card studio-login">
    <p className="eyebrow">Stephen Harlow Berman</p>
    <h1>The Writing Desk</h1>
    <p>Sign in with your approved Google account to write and manage your poems.</p>
    {error && <p role="alert" className="studio-notice studio-error">Sign-in was unsuccessful. Use your approved account or contact the site administrator.</p>}
    {isAdminAuthConfigured() ? <SignInButton /> : <p role="status" className="studio-notice">Author sign-in is awaiting setup.</p>}
  </section>;
}
