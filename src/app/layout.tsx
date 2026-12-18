import { PublishedBylines } from "@/components/PublishedBylines";
import AdSenseNavigationBoundary from '@/components/AdSenseNavigationBoundary';
import {adsense} from '@/lib/adsense';
import './writing-fonts.css';
import type { Metadata } from "next";
import localFont from "next/font/local";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import "./globals.css";
import "./roundtable.css";

const geistSans = localFont({
  src: "./fonts/Geist.ttf",
  weight: "100 900",
  variable: "--font-geist-sans",
  display: "swap",
});
const readingSerif = localFont({
  src: [
    { path: "./fonts/SourceSerif4-Regular.otf", weight: "400", style: "normal" },
    { path: "./fonts/SourceSerif4-Italic.otf", weight: "400", style: "italic" },
    { path: "./fonts/SourceSerif4-Bold.otf", weight: "700", style: "normal" },
  ],
  variable: "--font-reading-serif",
  display: "swap",
});
const bengaliSerif = localFont({
  src: "./fonts/NotoSerifBengali.ttf",
  weight: "100 900",
  variable: "--font-reading-bengali",
  display: "swap",
  preload: false,
});

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
const logoUrl = siteUrl ? new URL("/images/tamed-logo-social.png", siteUrl).toString() : undefined;

export const metadata: Metadata = {
  ...(adsense.client?{other:{'google-adsense-account':adsense.client}}:{}),
  metadataBase: siteUrl ? new URL(siteUrl) : undefined,
  title: {
    default: "TAMEDT | Literary Journal",
    template: "%s | TAMEDT",
  },
  description: "A literary journal for voices, ideas, and stories that refuse to remain silent.",
  openGraph: {
    title: "TAMEDT | Literary Journal",
    description: "A literary journal for voices, ideas, and stories that refuse to remain silent.",
    siteName: "TAMEDT",
    type: "website",
    images: logoUrl ? [{ url: logoUrl, alt: "TAMEDT wordmark" }] : undefined,
  },
  twitter: {
    card: "summary_large_image",
    title: "TAMEDT | Literary Journal",
    description: "A literary journal for voices, ideas, and stories that refuse to remain silent.",
    images: logoUrl ? [logoUrl] : undefined,
  },
};

const restoreSiteTheme = 'try{const theme=localStorage.getItem("tamed.site-theme");if(theme==="light"||theme==="dark")document.documentElement.dataset.siteTheme=theme}catch{}';

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning className={`${geistSans.variable} ${readingSerif.variable} ${bengaliSerif.variable}`}>
      <head><script dangerouslySetInnerHTML={{ __html: restoreSiteTheme }} /></head>
      <body id="top">
        <AdSenseNavigationBoundary />
        <Navbar />
        <PublishedBylines>{children}</PublishedBylines>
        <Footer />
      </body>
    </html>
  );
}

