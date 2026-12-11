const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
require('./fixed-length-fixture.cjs');
const root = path.resolve(__dirname, '..');
const resolve = Module._resolveFilename;
Module._resolveFilename = function(name, ...args) { return resolve.call(this, name.startsWith('@/') ? path.join(root, 'src', name.slice(2)) : name, ...args); };
Module._extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText, filename);
globalThis.FileReader = class {
  readAsDataURL(blob) {
    blob.arrayBuffer().then(bytes => { this.result = 'data:application/octet-stream;base64,' + Buffer.from(bytes).toString('base64'); this.onload(); }).catch(() => this.onerror());
  }
};
process.env.GOOGLE_SCRIPT_URL = 'https://script.google.com/macros/s/CLIENT_FIXTURE/exec';

(async () => {
  const worker = (await import('../.cloudflare/worker.mjs')).default;
  const bytes = Buffer.alloc(3_000_000, 211);
  for (const streaming of [false, true]) {
    let probes = 0, requests = 0, outage = false;
    globalThis.fetch = async (url, options = {}) => {
      if (url === '/api/submissions' && !options.method) {
        probes++;
        return streaming ? Response.json({ uploadTransport: 'base64-stream', partBytes: 3_000_000 }) : new Response(null, { status: 405 });
      }
      if (String(url).startsWith('/api/')) {
        requests++;
        assert.equal(url, streaming ? '/api/submissions/part' : '/api/submissions');
        return worker.fetch(new Request('https://tamed.test' + url, { ...options, headers: { ...options.headers, origin: 'https://tamed.test', host: 'tamed.test' } }), {});
      }
      assert.equal(url, process.env.GOOGLE_SCRIPT_URL);
      if (outage) throw new Error('Fixture outage');
      const data = JSON.parse(typeof options.body === 'string' ? options.body : await new Response(options.body).text());
      assert.equal(data.action, 'uploadPart');
      assert.equal(data.bcwoId, 'BCWO-TEST');
      assert.equal(data.verificationEmail, 'test@example.invalid');
      assert.equal(data.index, 0);
      assert.deepEqual(Buffer.from(data.data, 'base64'), bytes);
      return Response.json({ protocol: 1, success: true });
    };
    const clientPath = path.join(root, 'src/app/submit/upload.ts');
    delete require.cache[require.resolve(clientPath)];
    const client = require(clientPath);
    const form = new FormData();
    for (const [key, value] of Object.entries({ action: 'uploadPart', uploadId: '11111111-2222-4333-8444-555555555555', bcwoId: 'BCWO-TEST', verificationEmail: 'test@example.invalid', kind: 'manuscript', index: '0' })) form.set(key, value);
    form.set('part', new File([bytes], 'part.bin'));
    assert.deepEqual(await client.postUpload(form), {});
    assert.deepEqual(await client.postUpload(form), {});
    assert.equal(probes, 1);
    assert.equal(requests, 2);
    outage = true;
    await assert.rejects(client.postUpload(form), client.WriterFacingError);
  }
  console.log('PASS: browser upload selection, 3 MB byte integrity, cached capability probe, retry and writer-facing failures for both transports.');
})().catch(error => { console.error(error); process.exitCode = 1; });
