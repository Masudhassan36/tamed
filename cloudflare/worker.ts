import * as submissions from "../src/app/api/submissions/route";
import * as verifyWriter from "../src/app/api/verify-writer/route";
import * as verifyBcwo from "../src/app/api/verify-bcwo/route";
import * as likes from "../src/app/api/likes/route";
import * as comments from "../src/app/api/comments/route";
import { withCookies } from "./cookies";
import { uploadPart } from "./upload-part";
import * as account from "../src/app/api/account/route";
import * as accountFile from "../src/app/api/account/file/route";
import { community, repairRoundtable } from './community';
import type { CommunityEnv } from './community-db';
import { authenticatedUpload } from './community-upload';

type Route = { GET?: (request: Request) => Promise<Response>; POST?: (request: Request) => Promise<Response> };
const routes: Record<string, Route> = {
  "/api/account": account,
  "/api/account/file": accountFile,
  "/api/submissions": submissions,
  "/api/verify-writer": verifyWriter,
  "/api/verify-bcwo": verifyBcwo,
  "/api/likes": likes,
  "/api/comments": comments,
};

const worker = {
  async fetch(request: Request, env: CommunityEnv & { ASSETS: { fetch(request: Request): Promise<Response> } }) {
    const pathname = new URL(request.url).pathname;
    if (!pathname.startsWith("/api/")) return env.ASSETS.fetch(request);
    return withCookies(request, async () => {
      const response = await community(request, env);
      if (response) return response;
      if (pathname.startsWith('/api/submissions') && request.method === 'POST') {
        const authenticated = await authenticatedUpload(request, env);
        if (authenticated instanceof Response) return authenticated;
        request = authenticated;
      }
      if (pathname === "/api/submissions" && request.method === "GET") return Response.json({ uploadTransport: "base64-stream", partBytes: 3_000_000 });
      if (pathname === "/api/submissions/part" && request.method === "POST") return uploadPart(request);
      const route = routes[pathname.replace(/\/$/, "")];
      if (!route) return Response.json({ error: "Not found." }, { status: 404 });
      const method = request.method === "HEAD" ? "GET" : request.method;
      const handler = method === "GET" ? route.GET : method === "POST" ? route.POST : undefined;
      if (!handler) return Response.json({ error: "Method not allowed." }, { status: 405, headers: { Allow: [route.GET && "GET", route.POST && "POST"].filter(Boolean).join(", ") } });
      try {
        const response = await handler(request);
        return request.method === "HEAD" ? new Response(null, response) : response;
      } catch {
        return Response.json({ error: "TAMED is temporarily unavailable. Please try again." }, { status: 503 });
      }
    });
  },
  async scheduled(event: {scheduledTime?:number}, env: CommunityEnv) { await repairRoundtable(env,event.scheduledTime??Date.now()); },
};
export default worker;
