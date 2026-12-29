import { getAdminSession } from '@/lib/auth';
import { SignOutButton } from '@/components/admin/AuthButtons';
import { DeskLink } from '@/components/admin/DeskLink';
import './admin.css';

export const metadata = { title: 'The Writing Desk', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await getAdminSession();
  return <div className="shell studio">
    {session && <nav className="studio-nav" aria-label="The Writing Desk">
      <DeskLink className="studio-mark" href="/admin">The Writing Desk</DeskLink>
      <div className="studio-actions">
        <DeskLink className="text-link" href="/admin/poems">My poems</DeskLink>
        <DeskLink className="text-link" href="/">Public website</DeskLink>
        <SignOutButton />
      </div>
    </nav>}
    {children}
  </div>;
}
