export type DraftContent = { title: string; text: string; language: string; genre: string };
export type WritingDraft = DraftContent & { needsSave?: boolean; id: string; revision: number; updatedAt: number };
export type DraftSummary = Omit<WritingDraft, 'text'>;
