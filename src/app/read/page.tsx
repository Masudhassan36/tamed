import type { Metadata } from 'next';
import RoundtableReading from '@/components/RoundtableReading';
import { Suspense } from 'react';
export const metadata: Metadata = { title: 'Roundtable writing' };
export default function ReadPage() { return <Suspense fallback={<p>Opening the writing…</p>}><RoundtableReading /></Suspense>; }
