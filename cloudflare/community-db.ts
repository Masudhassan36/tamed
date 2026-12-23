// Small structural types keep the native Worker independent of the Next runtime.
export interface Statement {
 bind(...values: unknown[]): Statement;
 first<T = Record<string, unknown>>(column?: string): Promise<T | null>;
 all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
 run(): Promise<{ meta: { changes: number } }>;
}
export interface Database { prepare(sql: string): Statement; batch(statements: Statement[]): Promise<unknown[]> }
export type CommunityEnv = {
 ASSETS?:{fetch(request:Request):Promise<Response>};
 DB?: Database; GOOGLE_CLIENT_ID?: string; TAMED_BRIDGE_SECRET?: string;
 GOOGLE_SCRIPT_URL?: string; COMMUNITY_ENABLED?: string; ROUNDTABLE_AUTO_PUBLISH?: string; TAMED_ACTIVE_SEASON?:string;
};
export type User = {
 editor?:number; id: string; email: string; real_name: string; pen_name: string; pen_changed_at: number;
 registration_id: string | null; legacy_token: string | null; linked_at: number;
 rank: number | null; rank_points: number; untamed: number; last_read: string; library_migrated: number;
};
export function statement(db: Database, sql: string, ...values: unknown[]) { return db.prepare(sql).bind(...values); }
export async function rows<T>(db: Database, sql: string, ...values: unknown[]) { return (await statement(db, sql, ...values).all<T>()).results; }
export const id = () => crypto.randomUUID();
export async function hash(value: string) { return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)))].map(byte => byte.toString(16).padStart(2, '0')).join(''); }
export const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex' } });
export class Problem extends Error { constructor(message: string, public status = 400) { super(message); } }
export function assert(value: unknown, message: string, status = 400): asserts value { if (!value) throw new Problem(message, status); }
export async function input(request: Request, limit = 24000): Promise<Record<string, unknown>> {
 assert(request.headers.get('origin') === new URL(request.url).origin && request.headers.get('sec-fetch-site') !== 'cross-site', 'Open TAMED directly and try again.', 403);
 assert(request.headers.get('content-type')?.startsWith('application/json'), 'Invalid request.', 415);
 const reader = request.body?.getReader(); assert(reader, 'Empty request.');
 let size = 0; const chunks: Uint8Array[] = [];
 for (;;) { const chunk = await reader.read(); if (chunk.done) break; size += chunk.value.length; if (size > limit) { await reader.cancel(); throw new Problem('Request is too large.', 413); } chunks.push(chunk.value); }
 const bytes = new Uint8Array(size); let offset = 0; for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
 let data; try { data = JSON.parse(new TextDecoder().decode(bytes)); } catch { throw new Problem('Invalid JSON.'); }
 assert(data && typeof data === 'object' && !Array.isArray(data), 'Invalid request.'); return data;
}
