import "server-only";
import { EMAIL_PATTERN, type VerificationStatus } from "./submission-upload";

export type ScriptResult = {
  success: boolean;
  verified?: boolean;
  submissionId?: string;
  protocol?: number;
  code?: string;
  stage?: string;
  error?: string;
  comments?: PublishedComment[];
  comment?: PublishedComment;
  commentSession?: string;
  likes?: number;
  liked?: boolean;
};

export type PublishedComment = { id: string; firstName: string; text: string; createdAt: string; editor?: boolean; untamed?: boolean };

export function writerRejection(result: ScriptResult) {
  switch (result.code) {
    case "WRITER_NOT_FOUND": return "not-found";
    case "WRITER_INACTIVE": return "inactive";
    case "SUBMISSION_LIMIT": return "limit-reached";
  }
  if (result.error === "That BCWO ID and verification email could not be found in our database.") return "not-found";
  if (result.error === "Maximum submission limit reached.") return "limit-reached";
}

export async function callSubmissionScript(endpoint: string, data: object, timeout: number): Promise<ScriptResult> {
  return sendSubmissionBody(endpoint, JSON.stringify(data), timeout);
}

export async function sendSubmissionBody(endpoint: string, body: BodyInit, timeout: number): Promise<ScriptResult> {
  const streamed = body instanceof ReadableStream;
  const signal = AbortSignal.timeout(timeout);
  let response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
    ...(streamed ? { duplex: "half", redirect: "manual" as const } : {}),
    signal,
    cache: "no-store",
  });
  // Apps Script returns its completed reply through a Google-hosted redirect.
  // A consumed stream cannot be replayed. Follow POST-to-GET redirects explicitly
  // and allow only Google's response hosts; never resend the manuscript body.
  for (let hop = 0; streamed && [301, 302, 303].includes(response.status) && hop < 3; hop++) {
    const location = response.headers.get("location");
    if (!location) break;
    const redirect = new URL(location, endpoint);
    if (redirect.protocol !== "https:" || !["script.google.com", "script.googleusercontent.com"].includes(redirect.hostname)) {
      throw new Error("Unexpected Apps Script response host");
    }
    void response.body?.cancel().catch(() => {});
    response = await fetch(redirect.toString(), { method: "GET", signal, cache: "no-store", redirect: "manual" });
  }
  if (!response.ok) throw new Error("Apps Script HTTP " + response.status);
  const result = await response.json();
  if (!result || typeof result.success !== "boolean") throw new Error("Unrecognized Apps Script response");
  return result;
}

export async function verifyWriter(request: Request): Promise<VerificationStatus> {
  const data = await request.json().catch(() => null);
  const bcwoId = typeof data?.bcwoId === "string" ? data.bcwoId.trim() : "";
  const verificationEmail = typeof data?.verificationEmail === "string" ? data.verificationEmail.trim() : "";
  if (!bcwoId || !EMAIL_PATTERN.test(verificationEmail)) return "incomplete";
  const endpoint = process.env.GOOGLE_SCRIPT_URL?.trim();
  if (!endpoint) return "unavailable";
  try {
    const result = await callSubmissionScript(endpoint, { action: "verify", bcwoId, verificationEmail }, 12_000);
    const rejection = writerRejection(result);
    if (rejection) return rejection;
    if (result.success && result.verified === true) return "verified";
    if (result.success && result.verified === false) return "not-found";
  } catch {
    // An unavailable register cannot establish a mismatch.
  }
  return "unavailable";
}
