import type { Metadata } from 'next';
import TopRated from '@/components/TopRated';
export const metadata:Metadata={title:'Top rated',description:'TAMED writing ranked by actual community ratings.'};
export default function TopRatedPage(){return <main className="page-width field-page"><TopRated /></main>;}
