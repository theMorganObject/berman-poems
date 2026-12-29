import './admin.css';

export const metadata = { title: 'Poem administration', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <main className='admin-panel'>{children}</main>;
}
