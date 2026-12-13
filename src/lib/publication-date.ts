export function normalizePublicationDate(value: string | null): string | null {
  if (!value) return null;
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (iso) return `2026-${iso[2]}-${iso[3]}`;
  const monthDay = /^([A-Za-z]+)\s+(\d{1,2})(?:,\s*\d{4})?$/.exec(value.trim());
  if (monthDay) {
    const month = new Date(`${monthDay[1]} 1, 2026`).getMonth() + 1;
    return `2026-${String(month).padStart(2, '0')}-${String(Number(monthDay[2])).padStart(2, '0')}`;
  }
  return value;
}
export function formatPublicationDate(value: string | null): string | null {
  const normalized = normalizePublicationDate(value);
  if (!normalized) return null;
  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Dhaka' });
}
