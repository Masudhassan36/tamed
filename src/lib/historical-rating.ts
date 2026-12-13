/** Preserve the original records; this is the owner's exact display/migration scale. */
const scale: Record<string, number> = { '3': 5, '3+': 6, '4': 7, '4+': 8, '5': 9, '5+': 10 };
export function historicalRating(value: string | null | undefined): number | null {
 return value == null ? null : scale[value.trim()] ?? null;
}
