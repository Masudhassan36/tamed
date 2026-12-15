/* eslint-disable @typescript-eslint/no-require-imports -- Node CommonJS test with a TypeScript fixture loader. */
// Client -> compiled Worker -> real Apps Script -> in-memory Sheets/Drive.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
const crypto = require('node:crypto');
require('./fixed-length-fixture.cjs');
const createBackend = require('./submission-backend-fixture.cjs');
const root = path.resolve(__dirname, '..');
const resolve = Module._resolveFilename;
Module._resolveFilename = function(name, ...args) { return resolve.call(this, name.startsWith('@/') ? path.join(root, 'src', name.slice(2)) : name, ...args); };
Module._extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText, filename);
globalThis.FileReader = class {
  readAsDataURL(value) { value.arrayBuffer().then(bytes => { this.result = `data:application/octet-stream;base64,${Buffer.from(bytes).toString('base64')}`; this.onload(); }).catch(() => this.onerror()); }
};
const endpoint = 'https://script.google.com/macros/s/LOCAL_E2E_FIXTURE/exec';
process.env.GOOGLE_SCRIPT_URL = endpoint;

(async () => {
  const worker = (await import('../.cloudflare/worker.mjs')).default;
  for (const streaming of [false, true]) {
    const backend = createBackend({ accounts: true });
    let posts = 0;
    globalThis.fetch = async (url, options = {}) => {
      if (url === '/api/submissions' && !options.method && !streaming) return new Response(null, { status: 405 });
      if (String(url).startsWith('/api/')) return worker.fetch(new Request(`https://tamed.test${url}`, { ...options, headers: { ...options.headers, origin: 'https://tamed.test', host: 'tamed.test' } }), {});
      assert.equal(url, endpoint, 'A test must never contact a real backend');
      posts++;
      const data = JSON.parse(typeof options.body === 'string' ? options.body : await new Response(options.body).text());
      return Response.json(backend.post(data));
    };
    const clientPath = path.join(root, 'src/app/submit/upload.ts');
    delete require.cache[require.resolve(clientPath)];
    const client = require(clientPath);
    for (const size of [64, 17_000_000, "written"]) {
      const written=Buffer.from("TAMED-DOCUMENT/1\n# Chapter one\n\nA **bold** beginning. বাংলা লেখা।\n\n::note Take your time.\n\n![River](https://example.org/river.jpg)","utf8");
      const manuscriptSize=size==="written"?written.length:size;
      const coverSize = manuscriptSize < 1000 ? 64 : 3_000_000;
      const manuscript = size==="written"?written:Buffer.alloc(manuscriptSize, 211), cover = Buffer.alloc(coverSize, 74);
      const session = new FormData();
      for (const [key, value] of Object.entries({ uploadId: crypto.randomUUID(), ...backend.credentials })) session.set(key, value);
      const begin = new FormData();
      for (const [key, value] of session) begin.set(key, value);
      for (const [key, value] of Object.entries({ action: 'beginUpload', writerName: 'Local Test', email: 'migration@example.invalid', title: 'Local fixture only', language: 'English', publishPreference: 'real-name', categories: 'fiction', originalWork: 'on', submissionPolicy: 'on', contactConsent: 'on', manuscript: JSON.stringify({ name: 'fixture.txt', size: manuscriptSize, type: 'text/plain' }), coverImage: JSON.stringify({ name: 'fixture.png', size: coverSize, type: 'image/png' }) })) begin.set(key, value);
      await client.postUpload(begin);
      // Completion must fail before any required parts have arrived.
      const finish = new FormData();
      for (const [key, value] of session) finish.set(key, value);
      finish.set('action', 'finishUpload');
      await assert.rejects(client.postUpload(finish), client.WriterFacingError);
      const countBefore = backend.submissions.rows.length;
      assert.equal(backend.writers.rows[1][6], countBefore - 1);
      for (const [kind, bytes] of [['manuscript', manuscript], ['coverImage', cover]]) {
        await client.uploadAttachment(session, kind, new File([bytes], `fixture.${kind === 'manuscript' ? 'txt' : 'png'}`), () => {});
        // Repeating the same parts must remain safe, without duplicate records.
        await client.uploadAttachment(session, kind, new File([bytes], 'fixture.bin'), () => {});
      }
      const receipt = await client.postUpload(finish);
      assert(receipt.submissionId?.startsWith('TMD-'));
      assert.deepEqual(await client.postUpload(finish), receipt, 'Lost-response retry must return the same receipt');
      assert.equal(backend.submissions.rows.length, countBefore + 1);
      assert.equal(backend.writers.rows[1][6], countBefore);
      assert(backend.sheets.get('TAMED Writer Ownership').rows.some(row => row[0] === receipt.submissionId && row[1] === backend.credentials.bcwoId), 'Writer account ownership was not recorded');
      for (const [folderName, expected] of [['Manuscripts', manuscript], ['Cover Images', cover]]) {
        const folder = backend.root.children.find(item => item.name === folderName);
        const saved = folder.files.find(item => item.name.startsWith(receipt.submissionId));
        assert(saved, `${folderName} was not saved`);
        assert.deepEqual(saved.data.getBytes(), expected, `${folderName} changed between client and Drive`);
      }
    }
    const missingWriter = backend.post({ action: 'verify', bcwoId: 'MISSING', verificationEmail: 'missing@example.invalid' });
    assert.equal(missingWriter.code, 'WRITER_NOT_FOUND');
    assert(posts > 10);
    console.log(`PASS: ${streaming ? 'streamed' : 'multipart'} client -> Worker -> actual Apps Script; small and 20 MB uploads saved byte-for-byte; incomplete upload rejected; retries create one row and one count increment.`);
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
