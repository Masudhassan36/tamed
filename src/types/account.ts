export type ReadingPoint = { block: string; offset: number };
export type Annotation = {
  id: string; slug: string; kind: 'bookmark' | 'highlight' | 'note';
  start: ReadingPoint; end: ReadingPoint; quote: string;
  color: 'yellow' | 'green' | 'blue' | 'pink'; note: string; updatedAt: string;
};
export type OwnedWork = { id: string; title: string; status: string; submittedAt: string; hasManuscript?: boolean; rating?: string | null; slug?: string; byline?: string | null };
export type WriterRank = { name: string; rank: number | null; points: number; average: string | null; pieces: number };
export type WriterActivity = { threadId?:string; id: string; articleId: string; type: 'like' | 'comment' | 'publication' | 'schedule' | 'feedback' | 'reply' | 'poll' | 'announcement'; text: string; createdAt: string; slug?: string; title?: string; href?: string };
export type AccountProfile = {
  restricted?:boolean; currentSeason?:number; syncing?:boolean;
  registered?: boolean; editor?:boolean; penName?: string; penChangedAt?: number; untamed?: boolean; linkPending?: boolean;
  communityRank?: { rank: number | null; points: number; average: number | null; untamed: number } | null;
  communityWorks?: { scheduledIssue?:number|null;scheduledFor?:number|null;blueCount?:number;untamedCount?:number;editorialNote?:string; id: string; source: string; title: string; status: string; score: number | null; count: number;editorialScore:number|null;editorialCount:number }[];
  comments?: { id: string; articleId: string; text: string; createdAt: string; href: string }[];
  name: string; registrationId: string; email: string; works: OwnedWork[];
  annotations: Annotation[]; ranks: WriterRank[]; activity: WriterActivity[];
  likes: { articleId: string; count: number; title?: string; slug?: string }[]; lastRead: string;
  libraryTotal?: number; libraryCursor?: number | null; activityCursor?: number | null;
};
