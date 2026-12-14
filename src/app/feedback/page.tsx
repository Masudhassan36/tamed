import type {Metadata} from 'next';
import SiteFeedback from '@/components/SiteFeedback';
export const metadata:Metadata={title:'Feedback',description:'Share feedback and suggestions for TAMED and BCWO.'};
export default function FeedbackPage(){return <main className="feedback-page page-width"><header className="institution-header"><p className="eyebrow">TAMED / BCWO</p><h1>Feedback</h1><p>A place to help us make the next version better.</p></header><SiteFeedback/></main>;}
