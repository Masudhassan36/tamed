// Exercise the unchanged route handlers with Web Requests and a local-only fixture.
// No real Apps Script request or journal write is made by this check.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
const originalLoad = Module._load;
const originalResolve = Module._resolveFilename;
const originalFetch = globalThis.fetch;
const originalEnvironment = { endpoint: process.env.GOOGLE_SCRIPT_URL, mode: process.env.NODE_ENV };
const endpoint = 'https://script.google.com/macros/s/MIGRATION_FIXTURE/exec';
const cookies = new Map();
const writes = [];
const parts = new Map();
let calls = 0;
let backendError = false;
let expectedManuscript;
let expectedCover;
process.env.GOOGLE_SCRIPT_URL = endpoint;
process.env.NODE_ENV = 'production';

Module._resolveFilename = function (name, ...args) {
  return originalResolve.call(this, name.startsWith('@/') ? path.join(root, 'src', name.slice(2)) : name, ...args);
};
Module._load = function (name, ...args) {
  if (name === 'server-only') return {};
  if (name === 'next/link') return ({ children, ...props }) => require('react').createElement('a', props, children);
  if (name === 'next/headers') return { cookies: async () => ({
    get: key => cookies.has(key) ? { value: cookies.get(key) } : undefined,
    has: key => cookies.has(key),
    set(key, value, options) { cookies.set(key, value); writes.push(options); },
    delete(key) { cookies.delete(key); },
  }) };
  return originalLoad.call(this, name, ...args);
};
Module._extensions['.tsx'] = Module._extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
}).outputText, filename);

globalThis.fetch = async (url, options) => {
  assert.equal(url, endpoint, 'Unexpected outbound destination');
  assert.equal(options.cache, 'no-store');
  calls++;
  if (backendError) throw new Error('Fixture outage');
  const data = JSON.parse(options.body);
  switch (data.action) {
    case 'verify': return Response.json({ success: true, verified: true });
    case 'beginUpload': return Response.json({ success: true, protocol: 1 });
    case 'uploadPart': {
      const bytes = Buffer.from(data.data, 'base64');
      assert.ok(bytes.length <= 3_000_000);
      parts.set(`${data.kind}:${data.index}`, bytes);
      return Response.json({ success: true, protocol: 1 });
    }
    case 'finishUpload': {
      for (const [kind, expected] of [['manuscript', expectedManuscript], ['coverImage', expectedCover]]) {
        const chunks = [...parts].filter(([key]) => key.startsWith(kind + ':')).sort(([a], [b]) => Number(a.split(':')[1]) - Number(b.split(':')[1]));
        assert.deepEqual(Buffer.concat(chunks.map(([, bytes]) => bytes)), expected, `${kind} changed during upload`);
      }
      return Response.json({ success: true, protocol: 1, submissionId: 'MIGRATION-TEST-ONLY' });
    }
    case 'getLikes': return Response.json({ success: true, likes: 2, liked: false });
    case 'setLike': return Response.json({ success: true, likes: 3, liked: true, commentSession: 'fixture-session' });
    case 'listComments': return Response.json({ success: true, comments: [] });
    case 'addComment': return Response.json({ success: true, comment: { id: 'fixture-comment', firstName: 'Test', text: data.text, createdAt: '2026-12-12T00:00:00Z' }, commentSession: 'fixture-session' });
    default: throw new Error('Unexpected fixture action: ' + data.action);
  }
};

const load = name => require(path.join(root, 'src/app/api', name, 'route.ts'));
const jsonRequest = (route, body, headers = {}) => new Request(`https://tamed.test/api/${route}`, {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body),
});
const credentials = { bcwoId: 'BCWO-MIGRATION-TEST', verificationEmail: 'migration@example.invalid' };

(async () => {
  const verify = load('verify-writer');
  assert.deepEqual(await (await verify.POST(jsonRequest('verify-writer', credentials))).json(), { status: 'verified' });
  assert.equal((await load('verify-bcwo').POST(jsonRequest('verify-bcwo', {}))).status, 400);
  const submissions = load('submissions');
  assert.equal((await submissions.POST(jsonRequest('submissions', {}))).status, 400);
  const post = async (action, extra) => {
    const form = new FormData();
    for (const [key, value] of Object.entries({ action, uploadId: '11111111-2222-4333-8444-555555555555', ...credentials, ...extra })) form.append(key, value);
    return submissions.POST(new Request('https://tamed.test/api/submissions', { method: 'POST', headers: { origin: 'https://tamed.test', host: 'tamed.test' }, body: form }));
  };
  for (const [manuscriptSize, coverSize] of [[64, 64], [17_000_000, 3_000_000]]) {
    parts.clear();
    expectedManuscript = Buffer.alloc(manuscriptSize, 65);
    expectedCover = Buffer.alloc(coverSize, 66);
    const begin = await post('beginUpload', {
      writerName: 'Migration Fixture', email: 'migration@example.invalid', title: 'Local fixture only', language: 'English', publishPreference: 'real-name',
      categories: 'fiction', originalWork: 'on', submissionPolicy: 'on', contactConsent: 'on',
      manuscript: JSON.stringify({ name: 'fixture.txt', type: 'text/plain', size: manuscriptSize }),
      coverImage: JSON.stringify({ name: 'fixture.png', type: 'image/png', size: coverSize }),
    });
    assert.equal(begin.status, 200);
    for (const [kind, bytes] of [['manuscript', expectedManuscript], ['coverImage', expectedCover]]) {
      for (let offset = 0, index = 0; offset < bytes.length; offset += 3_000_000, index++) {
        const extra = { kind, index: String(index), part: new File([bytes.subarray(offset, offset + 3_000_000)], 'part.bin') };
        assert.equal((await post('uploadPart', extra)).status, 200);
        // An identical retry must preserve the bytes and index.
        if (index === 0) assert.equal((await post('uploadPart', extra)).status, 200);
      }
    }
    assert.deepEqual(await (await post('finishUpload', {})).json(), { submissionId: 'MIGRATION-TEST-ONLY' });
  }
  const journal = require(path.join(root, 'src/lib/articles.ts'));
  const fullArticles = journal.getPublishedArticles();
  const directoryArticles = fullArticles.map(({ author, editorialRating, slug, title, publishedAt, issue }) => ({ author, editorialRating, slug, title, publishedAt, issue }));
  const React = require('react');
  const { renderToStaticMarkup } = require('react-dom/server');
  const AuthorDirectory = require(path.join(root, 'src/components/AuthorDirectory.tsx')).default;
  assert.equal(renderToStaticMarkup(React.createElement(AuthorDirectory, { articles: directoryArticles })), renderToStaticMarkup(React.createElement(AuthorDirectory, { articles: fullArticles })), 'Author directory or ranking changed');
  assert.ok(Buffer.byteLength(JSON.stringify(directoryArticles)) < Buffer.byteLength(JSON.stringify(fullArticles)) / 10, 'Author payload remains too large');
  console.log(`PASS: author directory markup unchanged; browser data ${Buffer.byteLength(JSON.stringify(fullArticles))} -> ${Buffer.byteLength(JSON.stringify(directoryArticles))} bytes.`);
  const slug = journal.getPublishedArticles()[0].slug;
  const likes = load('likes'), comments = load('comments');
  assert.equal((await likes.GET(new Request(`https://tamed.test/api/likes?article=${slug}`))).headers.get('Cache-Control'), 'private, no-store');
  const before = calls;
  assert.equal((await likes.POST(jsonRequest('likes', { article: slug, liked: true }))).status, 403);
  assert.equal(calls, before, 'Unverified like reached the backend');
  assert.equal((await likes.POST(jsonRequest('likes', { article: slug, liked: true, ...credentials }))).status, 200);
  assert.ok(writes.every(options => options.httpOnly && options.secure && options.sameSite === 'lax'));
  const list = await comments.GET(new Request(`https://tamed.test/api/comments?article=${slug}`));
  assert.equal(list.headers.get('Cache-Control'), 'private, no-store');
  assert.equal((await list.json()).remembered, true);
  assert.equal((await comments.POST(jsonRequest('comments', { article: slug, text: 'Fixture only' }))).status, 201);
  assert.equal((await comments.POST(jsonRequest('comments', { article: slug, text: 'Fixture only' }, { 'sec-fetch-site': 'cross-site' }))).status, 403);
  backendError = true;
  assert.equal((await verify.POST(jsonRequest('verify-writer', credentials))).status, 503);
  assert.equal((await post('finishUpload', {})).status, 504);
  console.log('PASS: verification, 20 MB chunked upload, byte integrity, retries, completion, private reader cookies, likes/comments authorization, CSRF and outage handling. No live backend calls.');
})().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => {
  globalThis.fetch = originalFetch;
  Module._load = originalLoad;
  Module._resolveFilename = originalResolve;
  for (const [key, value] of [['GOOGLE_SCRIPT_URL', originalEnvironment.endpoint], ['NODE_ENV', originalEnvironment.mode]]) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
});
