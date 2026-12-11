import { writerRejection, type ScriptResult } from "./submission-service";
import { writerMessages } from "./submission-upload";

export const submissionUnavailable = "TAMED can’t accept submissions right now. Try again later or contact the editors if the problem continues.";
export function submissionFailure(error: string, status = 400) {
  return Response.json({ kind: "submission-error", error }, { status });
}

export function submissionResponse(result: ScriptResult, action: string, fileLabel = "") {
  if (result.protocol !== 1) return submissionFailure(submissionUnavailable, 503);
  const rejection = writerRejection(result);
  if (rejection) return submissionFailure(writerMessages[rejection], 422);
  if (result.success && result.submissionId) return Response.json({ submissionId: result.submissionId });
  if (result.success && action !== "finishUpload") return Response.json({});
  switch (result.code) {
    case "SESSION_EXPIRED": return submissionFailure("Your upload timed out. Reload the page, then submit again.", 409);
    case "SESSION_CHANGED": return submissionFailure("The submission details changed during upload. Reload the page and start the submission again.", 409);
    case "PART_INVALID": return submissionFailure(`TAMED couldn’t finish uploading the ${fileLabel || "attached file"}. Reattach the original file and try again.`, 422);
    case "MANUSCRIPT_INCOMPLETE": return submissionFailure("The manuscript did not finish uploading. Click Submit work again to resume.", 409);
    case "COVER_INCOMPLETE": return submissionFailure("The cover image did not finish uploading. Click Submit work again to resume.", 409);
    case "BUSY": return submissionFailure("TAMED is finishing another upload. Wait a few seconds and click Submit work again.", 503);
    case "REGISTER_ERROR": return submissionFailure("TAMED couldn’t check your BCWO registration. Try again shortly or contact the editors if it continues.", 503);
    case "DRIVE_ERROR": return submissionFailure(`TAMED couldn’t save your ${fileLabel || (result.stage === "saving manuscript" ? "manuscript" : result.stage === "saving cover" ? "cover image" : "files")}. Wait a moment and click Submit work again.`, 503);
    case "SHEET_ERROR": return submissionFailure("TAMED couldn’t save your submission. Wait a moment and click Submit work again.", 503);
    case "COMMIT_UNCERTAIN": return submissionFailure("TAMED could not confirm that the submission was saved. Click Submit work again with the same details to check. Contact the editors if this continues.", 503);
  }
  return submissionFailure("TAMED could not confirm this upload. Try again with the same details, or contact the editors if it continues.", 502);
}

export function submissionOutage(action: string, fileLabel = "") {
  if (action === "finishUpload") return submissionFailure("TAMED couldn’t confirm that your submission was saved. Click Submit work again with the same details to check.", 504);
  return submissionFailure(fileLabel
    ? `The ${fileLabel} didn’t finish uploading. Wait a moment and click Submit work again.`
    : submissionUnavailable, 503);
}
