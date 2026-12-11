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
  const encoder = new TextEncoder();
  const prefix = encoder.encode('{"data":"');
  // Trusted routing/authentication fields go LAST. JSON.parse keeps the last
  // duplicate key, so untrusted data cannot override action/session/kind/index.
  // An unbalanced injected JSON structure fails parsing in Apps Script. The
  // existing storePart then validates exact base64 length, characters and padding.
  const suffix = encoder.encode('",' + JSON.stringify(metadata).slice(1));
  const part = new FixedLengthStream(encodedSize);
  const framed = new FixedLengthStream(prefix.byteLength + encodedSize + suffix.byteLength);
  const pumping = new AbortController();
  let invalid = false;
  const input = request.body.pipeTo(part.writable, { signal: pumping.signal });
  const envelope = (async () => {
    const head = framed.writable.getWriter();
    await head.write(prefix);
    head.releaseLock();
    // Workerd copies native streams directly: no JS loop/decoding of a 4 MB part.
    await part.readable.pipeTo(framed.writable, { preventClose: true, signal: pumping.signal });
    const tail = framed.writable.getWriter();
    await tail.write(suffix);
    await tail.close();
  })();
  const transferred = Promise.all([input, envelope]).then(() => true, () => {
    invalid = true;
    pumping.abort();
    return false;
  });
  const label = kind === "manuscript" ? "manuscript" : "cover image";
  try {
    const result = await sendSubmissionBody(endpoint, framed.readable, 45_000);
    if (!await transferred) return submissionFailure(`TAMED couldn’t finish uploading the ${label}. Reattach the original file and try again.`, 422);
    return submissionResponse(result.code === "INVALID_REQUEST" ? { ...result, code: "PART_INVALID" } : result, "uploadPart", label);
  } catch {
    return invalid ? submissionFailure(`TAMED couldn’t finish uploading the ${label}. Reattach the original file and try again.`, 422) : submissionOutage("uploadPart", label);
  } finally { pumping.abort(); }
}
