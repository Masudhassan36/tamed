/* eslint-disable @typescript-eslint/no-require-imports -- Standalone Node CommonJS verification script. */
// Safe preview probe: missing identities/sessions only. Never starts or finishes an upload.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const base = new URL(process.argv[2] || 'https://tamed.bcwoinfo.workers.dev');
if (base.protocol !== 'https:' && base.hostname !== '127.0.0.1') throw new Error('Use HTTPS for a remote probe');
const check = async (pathname, options = {}) => {
  const start = Date.now();
  const response = await fetch(new URL(pathname, base), { ...options, signal: AbortSignal.timeout(60_000) });
  const body = await response.json().catch(() => null);
  assert(body, `${pathname} did not return JSON (HTTP ${response.status})`);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  return { response, body, elapsedMs: Date.now() - start };
};
(async () => {
  const capabilities = await check('/api/submissions');
  assert.equal(capabilities.body.uploadTransport, 'base64-stream');
  assert.equal(capabilities.body.partBytes, 3_000_000);
  const identity = { bcwoId: `NO-SUCH-WRITER-${randomUUID()}`, verificationEmail: 'migration-check@example.invalid' };
  const writer = await check('/api/verify-writer', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(identity) });
  assert.equal(writer.response.status, 200);
  assert.equal(writer.body.status, 'not-found', 'Writer registry could not be reached');
  console.log('PASS: preview capability endpoint and live writer register connectivity.');
  for (const size of [64, 3_000_000]) {
    const upload = await check('/api/submissions/part', {
      method: 'POST', body: Buffer.alloc(size, 211).toString('base64'),
      headers: { origin: base.origin, 'content-type': 'text/plain;charset=US-ASCII',
        'x-tamed-upload-id': randomUUID(), 'x-tamed-writer-id': encodeURIComponent(identity.bcwoId),
        'x-tamed-writer-email': identity.verificationEmail, 'x-tamed-part-kind': 'manuscript',
        'x-tamed-part-index': '0', 'x-tamed-part-size': String(size),
      },
    });
    assert.equal(upload.response.status, 409, `Live ${size}-byte upload did not reach the missing-session check`);
    assert(upload.body.error?.includes('upload timed out'), 'Expected the existing backend session-expired response');
    console.log(`PASS: ${size}-byte part reached Apps Script and returned the expected missing-session rejection (${upload.elapsedMs} ms wall time, not CPU time).`);
  }
  console.log('No upload session, submission record, or Drive attachment was created. A successful authenticated production submission is still a separate manual release check.');
})().catch(error => { console.error(error.message); process.exitCode = 1; });
