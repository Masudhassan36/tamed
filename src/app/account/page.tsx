import type { Metadata } from 'next';
import WriterProfile from '@/components/WriterProfile';
export const metadata: Metadata = { title: 'Your TAMED', robots: { index: false, follow: false } };
export default function AccountPage() { return <main className="page-width writer-account-page"><WriterProfile /></main>; }
