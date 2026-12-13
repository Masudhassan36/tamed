export async function roundtable<T>(path: string, data?: object): Promise<T> {
 const response = await fetch('/api/community/' + path, data ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data), cache: 'no-store' } : { cache: 'no-store' });
 const result = await response.json(); if (!response.ok) throw new Error(result.error || 'TAMED is temporarily unavailable.'); return result;
}
export const scoreText = (value: number | null | undefined) => value == null ? 'Not rated' : `${value.toFixed(2)}/10`;
