import 'server-only';
import { getPublishedArticles } from './articles';
import ratedRecords from './rated-submissions.json';
import { historicalRating } from './historical-rating';
import { rankAuthors } from './author-ranking';
import type { WriterRank } from '@/types/account';

export function createWriterCatalog() {
  const articles = getPublishedArticles();
  const ranking = rankAuthors(articles);
  const rankById = new Map<string, WriterRank>();
  for (const author of ranking) for (const piece of author.pieces) rankById.set(piece.id, { name: author.name, rank: author.rank, points: author.points, average: author.average, pieces: author.pieces.length });
  return {
    rankings: ranking.map(author => {
      const ratings=author.pieces.flatMap(piece=>{const rating=historicalRating(piece.editorialRating);return rating===null?[]:[rating];});
      const total=ratings.reduce((sum,rating)=>sum+rating,0);
      return {key:author.name,name:author.name,total,count:ratings.length,points:total,average:ratings.length?total/ratings.length:null};
    }),
    historical: articles.map(article=>({id:article.id,slug:article.slug,title:article.title,byline:article.author,issue:article.issue,field:article.field,cover:article.coverImage,publishedAt:article.publishedAt,writerKey:rankById.get(article.id)?.name??null,rating:historicalRating(article.editorialRating)})),
    published: articles.map(({ id, slug, title, editorialRating, author }) => [id, { id, slug, title, rating: editorialRating, byline: author, rank: rankById.get(id) ?? null }] as const),
    ratings: (ratedRecords as { id: string; rating?: string | null }[]).flatMap(record => {
      const rating = record.rating?.match(/^[2-5](?:\+)?/)?.[0];
      return rating ? [[record.id, rating] as const] : [];
    }),
  };
}
let cached: ReturnType<typeof createWriterCatalog> | undefined;
export function getPublishedSummary(id: string) { cached ??= createWriterCatalog(); return new Map(cached.published).get(id); }
export function getHistoricalRatings() { cached ??= createWriterCatalog(); return cached.historical; }
export function getPrivateRating(id: string) { cached ??= createWriterCatalog(); return new Map(cached.ratings).get(id) ?? null; }
