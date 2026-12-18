export const penNameCooldownDays = 90;
export const sobuArticleIds = new Set(['TMD-20261016-030947-4699', 'TMD-20261029-130722-6645', 'TMD-20261105-235026-9360', 'TMD-20261119-122921-1665', 'TMD-20261129-134109-6760', 'TMD-20261203-151035-2188']);

export function publicPenName(articleId: string, name: string) {
  return sobuArticleIds.has(articleId) && ['noshin sarmili sobita', 'sobu'].includes(name.trim().toLowerCase()) ? 'Sobu' : name;
}
