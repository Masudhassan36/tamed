import type {Metadata} from 'next';
import CertificateRecord from '@/components/CertificateRecord';
export const metadata:Metadata={title:'Certificate verification',robots:{index:false,follow:false}};
export default function CertificatePage(){return <main className="institution-page page-width"><CertificateRecord/></main>;}
