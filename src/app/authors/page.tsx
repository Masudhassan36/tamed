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
        <p>Roundtable writing is rated from 1 to 10. Writers rank by the sum of their preserved historical ratings and new community ratings. The top 10% of ranked writers belong to The Untamed.</p>
        <p>Historical ratings are preserved on the ten-point scale: 3 → 5, 3-plus → 6, 4 → 7, 4-plus → 8, 5 → 9, 5-plus → 10. Rankings use total points. Green-tick votes count twice toward the total and the displayed average. The average does not affect rank. Writers without any ratings remain unranked.</p>
      </header>
      <AuthorDirectory articles={getPublishedArticles().map(({ author, editorialRating, slug, title, publishedAt, issue }) => ({ author, editorialRating, slug, title, publishedAt, issue }))} />
    </main>
  );
}
