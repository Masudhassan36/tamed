export type ReadingPoint = { block: string; offset: number };
export type Annotation = {
  id: string; slug: string; kind: 'bookmark' | 'highlight' | 'note';
  start: ReadingPoint; end: ReadingPoint; quote: string;
  color: 'yellow' | 'green' | 'blue' | 'pink'; note: string; updatedAt: string;
};
export type OwnedWork = { id: string; title: string; status: string; submittedAt: string; hasManuscript?: boolean; rating?: string | null; slug?: string; byline?: string | null };
export type WriterRank = { name: string; rank: number | null; points: number; average: string | null; pieces: number };
export type WriterActivity = { id: string; articleId: string; type: 'like' | 'comment'; text: string; createdAt: string; slug?: string; title?: string };
export type AccountProfile = {
  name: string; registrationId: string; email: string; works: OwnedWork[];
  annotations: Annotation[]; ranks: WriterRank[]; activity: WriterActivity[];
  likes: { articleId: string; count: number; title?: string; slug?: string }[]; lastRead: string;
  libraryTotal?: number; libraryCursor?: number | null; activityCursor?: number | null;
};
