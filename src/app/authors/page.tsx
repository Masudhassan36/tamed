import type { Metadata } from "next";
import AuthorDirectory from "@/components/AuthorDirectory";
import { getPublishedArticles } from "@/lib/articles";

export const metadata: Metadata = {
  title: "Authors",
  description: "Authors published by TAMED and their work in the journal.",
};

export default function AuthorsPage() {
  return (
    <main className="institution-page page-width contact-page">
      <header className="institution-header">
        <p className="eyebrow">The journal / Contributors</p>
        <h1>Authors</h1>
        <p>Roundtable writing is rated from 1 to 10. Writers rank by the sum of their community ratings. The top 10% of ranked writers belong to The Untamed.</p>
        <p>Rankings use total points from actual community ratings only. Green-tick votes count twice toward the total and the displayed average. The average does not affect rank. Writers without community ratings remain unranked.</p>
      </header>
      <AuthorDirectory articles={getPublishedArticles().map(({ author, editorialRating, slug, title, publishedAt, issue }) => ({ author, editorialRating, slug, title, publishedAt, issue }))} />
    </main>
  );
}
