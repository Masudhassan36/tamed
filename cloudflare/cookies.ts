import { AsyncLocalStorage } from "node:async_hooks";

type Options = { httpOnly?: boolean; secure?: boolean; sameSite?: string; path?: string; maxAge?: number };
const requests = new AsyncLocalStorage<{ values: Map<string, string>; outgoing: string[] }>();

// Only the cookie operations used by the existing reader routes are adapted.
// AsyncLocalStorage keeps overlapping requests' private sessions isolated.
export async function cookies() {
  const state = requests.getStore();
  if (!state) throw new Error("Cookie access outside a request");
  return {
    get: (key: string) => state.values.has(key) ? { value: state.values.get(key)! } : undefined,
    has: (key: string) => state.values.has(key),
    set(key: string, value: string, options: Options = {}) {
      state.values.set(key, value);
      const fields = [`${key}=${encodeURIComponent(value)}`, `Path=${options.path ?? "/"}`];
      if (options.maxAge !== undefined) fields.push(`Max-Age=${options.maxAge}`);
      if (options.httpOnly) fields.push("HttpOnly");
      if (options.secure) fields.push("Secure");
      if (options.sameSite) fields.push(`SameSite=${options.sameSite}`);
      state.outgoing.push(fields.join("; "));
    },
    delete(key: string) {
      state.values.delete(key);
      state.outgoing.push(`${key}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=lax`);
    },
  };
}

export async function withCookies(request: Request, handler: () => Promise<Response>) {
  const values = new Map<string, string>();
  for (const entry of (request.headers.get("cookie") ?? "").split(";")) {
    const separator = entry.indexOf("=");
    if (separator < 0) continue;
    try { values.set(entry.slice(0, separator).trim(), decodeURIComponent(entry.slice(separator + 1).trim())); } catch { /* Ignore malformed cookies. */ }
  }
  return requests.run({ values, outgoing: [] }, async () => {
    const result = await handler();
    const response = new Response(result.body, result);
    response.headers.set("Cache-Control", "private, no-store");
    for (const cookie of requests.getStore()!.outgoing) response.headers.append("Set-Cookie", cookie);
    return response;
  });
}
