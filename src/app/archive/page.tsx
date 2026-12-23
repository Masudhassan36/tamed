import type { Metadata } from "next";
import TopRated from '@/components/TopRated';
import {IssueIndex,LatestPublications} from '@/components/JournalIssues';
import ArchiveBrowser from "@/components/ArchiveBrowser";
import SectionTitle from "@/components/SectionTitle";
import { getPublishedArticles, toArticleCardData } from "@/lib/articles";

export const metadata: Metadata = {
  title: "Archive",
  description: "Read the latest publications and selected works from TAMED™, an independent literary journal.",
};

export default function ArchivePage() {
  const articles = getPublishedArticles();
  const archiveArticles = articles.map(toArticleCardData);

  return (
    <main className="archive-page page-width">
      <header className="institution-header">
        <p className="eyebrow">The journal / Index</p>
        <h1>Archive</h1>
        <p>A record of published work, kept in the order of its attention.</p>
      </header>
      <section className="archive-section">
        <SectionTitle eyebrow="01 / Recently published" title="Latest Publications" />
        <LatestPublications articles={archiveArticles}/>
      </section>
      <section className="archive-section">
        <SectionTitle eyebrow="02 / Issues" title="All Issues" description="New issues appear on Thursday at noon Bangladesh time. Browse every published issue." />
        <IssueIndex articles={archiveArticles}/>
      </section>
      <TopRated compact />
      <section className="archive-section archive-all">
        <SectionTitle eyebrow="04 / Published works" title="All Published Works" description="The full journal, across The Ten." />
        <ArchiveBrowser articles={archiveArticles} />
      </section>
    </main>
  );
}
