import 'server-only';
import { getPublishedArticles } from './articles';
import ratedRecords from './rated-submissions.json';
import { rankAuthors } from './author-ranking';
import type { WriterRank } from '@/types/account';

export function createWriterCatalog() {
  const articles = getPublishedArticles();
  const ranking = rankAuthors(articles);
  const rankById = new Map<string, WriterRank>();
  for (const author of ranking) for (const piece of author.pieces) rankById.set(piece.id, { name: author.name, rank: author.rank, points: author.points, average: author.average, pieces: author.pieces.length });
  return {
    rankings: ranking.map(author => ({ key: author.name, name: author.name, total: author.total / 5.5 * 10, count: author.ratedCount, points: author.points, average: author.ratedCount ? author.total / author.ratedCount / 5.5 * 10 : null })),
    published: articles.map(({ id, slug, title, editorialRating, author }) => [id, { id, slug, title, rating: editorialRating, byline: author, rank: rankById.get(id) ?? null }] as const),
    ratings: (ratedRecords as { id: string; rating?: string | null }[]).flatMap(record => {
      const rating = record.rating?.match(/^[2-5](?:\+)?/)?.[0];
      return rating ? [[record.id, rating] as const] : [];
    }),
  };
}
let cached: ReturnType<typeof createWriterCatalog> | undefined;
export function getPublishedSummary(id: string) { cached ??= createWriterCatalog(); return new Map(cached.published).get(id); }
export function getPrivateRating(id: string) { cached ??= createWriterCatalog(); return new Map(cached.ratings).get(id) ?? null; }
