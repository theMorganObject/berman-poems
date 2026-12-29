import { notFound, redirect } from 'next/navigation';
import { getAdminSession, isAdminAuthConfigured, isLegacyWorkspaceEnabled } from '@/lib/auth';
import { SignInButton } from '@/components/admin/AuthButtons';

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (!isLegacyWorkspaceEnabled()) notFound();
  if (await getAdminSession()) redirect('/admin');
  const { error } = await searchParams;
  return <section className='admin-card max-w-lg mx-auto'>
    <p className='admin-muted'>Collected Poems · Author access</p>
    <h1>Manage the collection</h1>
    <p className='my-4'>Sign in with an approved Google account to edit poems.</p>
    {error && <p role='alert' className='admin-feedback admin-error'>Sign-in was unsuccessful. Use an approved account or contact the site administrator.</p>}
    {isAdminAuthConfigured() ? <SignInButton /> : <p role='status' className='admin-feedback'>Administrator sign-in has not been configured yet.</p>}
  </section>;
}
