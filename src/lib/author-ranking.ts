import type { EditorialRating } from './articles';

const points: Record<EditorialRating, number> = { '2': 2, '2+': 2.5, '3': 3, '3+': 3.5, '4': 4, '4+': 4.5, '5': 5, '5+': 5.5 };
export const zoharaAuthor = 'Zohara H. Khan';
export const zoharaFormerAlias = 'Zohara Haroon Khan';
export const canonicalAuthor = (name: string) => {
  const normalized = name.trim().toLowerCase();
  if (['samiha', 'samiha mumtaj'].includes(normalized)) return 'Samiha';
  if ([zoharaAuthor.toLowerCase(), zoharaFormerAlias.toLowerCase()].includes(normalized)) return zoharaAuthor;
  return name;
};
export function rankAuthors<T extends { author: string | null; editorialRating: EditorialRating | null }>(articles: T[]) {
  const groups = new Map<string, T[]>();
  for (const article of articles) if (article.author) {
    const name = canonicalAuthor(article.author);
    groups.set(name, [...(groups.get(name) ?? []), article]);
  }
  return [...groups].map(([name, pieces]) => {
    const ratings = pieces.flatMap(piece => piece.editorialRating ? [piece.editorialRating] : []);
    const total = ratings.reduce((sum, rating) => sum + points[rating], 0);
    return { name, pieces, total, ratedCount: ratings.length, points: total - 2.5 * ratings.length,
      fives: ratings.filter(rating => rating === '5').length, fourPluses: ratings.filter(rating => rating === '4+').length };
  }).sort((a, b) => Number(b.ratedCount > 0) - Number(a.ratedCount > 0) || b.points - a.points || b.total * a.ratedCount - a.total * b.ratedCount || b.fives - a.fives || b.fourPluses - a.fourPluses || a.name.localeCompare(b.name))
    .map((author, index) => ({ ...author, rank: author.ratedCount ? index + 1 : null, average: author.ratedCount ? (author.total / author.ratedCount).toFixed(2) : null }));
}
