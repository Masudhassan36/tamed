import type { Metadata } from 'next';
import RoundtableReading from '@/components/RoundtableReading';
import { Suspense } from 'react';
export const metadata: Metadata = { title: 'Anonymous review', robots: { index: false, follow: false } };
export default function ReviewPage() { return <Suspense fallback={<p>Opening your anonymous review…</p>}><RoundtableReading reviewing /></Suspense>; }
