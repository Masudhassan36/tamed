import { sendSubmissionBody } from "../src/lib/submission-service";
import { EMAIL_PATTERN, isUploadId, MAX_ATTACHMENT_BYTES, PART_BYTES } from "../src/lib/submission-upload";
import { submissionFailure, submissionResponse, submissionOutage, submissionUnavailable } from "../src/lib/submission-response";

declare const FixedLengthStream: { new(length: number): { readable: ReadableStream<Uint8Array>; writable: WritableStream<Uint8Array> } };

// The browser encodes the existing 3 MB part. The Worker validates its envelope
// and streams the same Apps Script JSON protocol without buffering/stringifying
// a 4 MB string. Apps Script still authenticates the session and validates bytes.
export async function uploadPart(request: Request) {
  const origin = request.headers.get("origin");
  if (request.headers.get("sec-fetch-site") === "cross-site" || (origin && origin !== new URL(request.url).origin)) {
    return submissionFailure("Open the TAMED submission page directly and try again.", 403);
  }
  const read = (key: string) => request.headers.get(`x-tamed-${key}`) ?? "";
  let bcwoId: string, verificationEmail: string;
  try { bcwoId = decodeURIComponent(read("writer-id")).trim(); verificationEmail = decodeURIComponent(read("writer-email")).trim(); }
  catch { return submissionFailure("Invalid upload details."); }
  const uploadId = read("upload-id"), kind = read("part-kind"), rawIndex = read("part-index");
  const index = Number(rawIndex), size = Number(read("part-size"));
  if (!isUploadId(uploadId) || !bcwoId || bcwoId.length > 120 || verificationEmail.length > 254 || !EMAIL_PATTERN.test(verificationEmail) ||
      !["manuscript", "coverImage"].includes(kind) || !/^\d+$/.test(rawIndex) || !Number.isInteger(index) || index >= Math.ceil(MAX_ATTACHMENT_BYTES / PART_BYTES) ||
      !Number.isSafeInteger(size) || size <= 0 || size > PART_BYTES || !request.body ||
      !request.headers.get("content-type")?.startsWith("text/plain")) {
    return submissionFailure("Your file didn’t finish uploading. Click Submit work again.");
  }
  const endpoint = process.env.GOOGLE_SCRIPT_URL?.trim();
  if (!endpoint) return submissionFailure(submissionUnavailable, 503);
  const encodedSize = Math.ceil(size / 3) * 4;
  const declaredLength = request.headers.get("content-length");
  if (declaredLength !== null && Number(declaredLength) !== encodedSize) return submissionFailure("Invalid upload size.", 413);
  const metadata = { action: "uploadPart", uploadId, bcwoId, verificationEmail, kind, index };
  const encoder = new TextEncoder(), decoder = new TextDecoder();
  const prefix = encoder.encode(JSON.stringify(metadata).slice(0, -1) + ',"data":"');
  const reader = request.body.getReader();
  let received = 0, invalid = false;
  const body = new ReadableStream<Uint8Array>({
    start(controller) { controller.enqueue(prefix); },
    async pull(controller) {
      try {
        const chunk = await reader.read();
        if (chunk.done) {
          if (received !== encodedSize) throw new Error("Incomplete upload");
          controller.enqueue(encoder.encode('"}'));
          controller.close();
          return;
        }
        received += chunk.value.byteLength;
        // Reject every non-base64 byte before forwarding: quotes/backslashes
        // cannot escape the JSON string or inject another backend action.
        if (received > encodedSize || /[^A-Za-z0-9+/=]/.test(decoder.decode(chunk.value))) throw new Error("Invalid upload");
        controller.enqueue(chunk.value);
      } catch (error) {
        invalid = true;
        void reader.cancel().catch(() => {});
        controller.error(error);
      }
    },
    cancel(reason) { return reader.cancel(reason); },
  });
  // Google rejects chunked request bodies. A native fixed-length stream gives
  // fetch() the exact Content-Length without buffering the part in the Worker.
  const fixed = new FixedLengthStream(prefix.byteLength + encodedSize + 2);
  const pumping = new AbortController();
  const transferred = body.pipeTo(fixed.writable, { signal: pumping.signal }).then(() => true, () => false);
  const label = kind === "manuscript" ? "manuscript" : "cover image";
  try {
    const result = await sendSubmissionBody(endpoint, fixed.readable, 45_000);
    if (!await transferred) return submissionFailure(`TAMED couldn’t finish uploading the ${label}. Reattach the original file and try again.`, 422);
    return submissionResponse(result, "uploadPart", label);
  } catch (error) {
    const failure = invalid ? submissionFailure(`TAMED couldn’t finish uploading the ${label}. Reattach the original file and try again.`, 422) : submissionOutage("uploadPart", label);
    // Temporary preview diagnostics are restricted to the synthetic test ID.
    // Endpoint URLs are redacted; real writers never receive internal details.
    if (bcwoId === "MIGRATION-CHECK-NOT-A-REAL-ID" && error instanceof Error) {
      failure.headers.set("X-Tamed-Test-Error", error.message.replace(/https?:\/\/\S+/g, "[endpoint]").replace(/[^\x20-\x7E]/g, " ").slice(0, 180));
    }
    return failure;
  } finally { pumping.abort(); }
}
