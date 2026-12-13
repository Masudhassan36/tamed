import type { Metadata } from 'next';
import WriterLogin from '@/components/WriterLogin';
export const metadata: Metadata = { title: 'Sign in', robots: { index: false, follow: false } };
export default function LoginPage() { return <main className="page-width writer-account-page"><WriterLogin /></main>; }
