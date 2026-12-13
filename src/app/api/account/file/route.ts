import { cookies } from 'next/headers';
/** Keep the file payload streamed through the Worker; base64 decoding belongs in the browser. */
export async function GET(request: Request) {
  const headers = { 'Cache-Control': 'private, no-store', 'Content-Type': 'application/json', 'X-Content-Type-Options': 'nosniff' };
  const token = (await cookies()).get('tamed-account-session')?.value;
  if (!token) return Response.json({ error: 'Please sign in to download your manuscript.' }, { status: 401, headers });
  const id = new URL(request.url).searchParams.get('id');
  if (!id || !/^[a-z0-9_-]{1,150}$/i.test(id)) return Response.json({ error: 'Invalid manuscript.' }, { status: 400, headers });
  const endpoint = process.env.GOOGLE_SCRIPT_URL?.trim();
  if (!endpoint) return Response.json({ error: 'Manuscript downloads are temporarily unavailable.' }, { status: 503, headers });
  try {
    const result = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'accountDownload', token, id }), signal: AbortSignal.timeout(45_000), cache: 'no-store' });
    if (!result.ok) throw new Error('Backend unavailable');
    return new Response(result.body, { status: result.status, headers });
  } catch { return Response.json({ error: 'Your manuscript could not be downloaded. Please try again.' }, { status: 503, headers }); }
}
