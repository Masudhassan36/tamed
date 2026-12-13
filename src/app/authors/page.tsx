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
        <p>Roundtable writing is rated from 1 to 10. Writer averages update as published pieces receive new ratings. The top 10% of ranked writers belong to The Untamed.</p>
        <p>Historical editorial ratings are normalized from the former 5.5-point maximum onto a ten-point scale for writer averages. Original editorial ratings remain in the archive. Community rankings sort by average, then total score; writers without rated pieces appear last.</p>
      </header>
      <AuthorDirectory articles={getPublishedArticles().map(({ author, editorialRating, slug, title, publishedAt, issue }) => ({ author, editorialRating, slug, title, publishedAt, issue }))} />
    </main>
  );
}
