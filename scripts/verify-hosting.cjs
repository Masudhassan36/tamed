// Exercise the unchanged route handlers with Web Requests and a local-only fixture.
// No real Apps Script request or journal write is made by this check.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
require('./fixed-length-fixture.cjs');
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
  let data;
  try { data = JSON.parse(typeof options.body === 'string' ? options.body : await new Response(options.body).text()); }
  catch { return Response.json({ success: false, protocol: 1, code: 'INVALID_REQUEST' }); }
  switch (data.action) {
    case 'verify': return Response.json({ success: true, verified: true });
    case 'beginUpload': return Response.json({ success: true, protocol: 1 });
    case 'uploadPart': {
      assert.equal(data.bcwoId, 'BCWO-MIGRATION-TEST');
      assert.equal(data.verificationEmail, 'migration@example.invalid');
      const expected = data.kind === 'manuscript' ? expectedManuscript : expectedCover;
      const size = Math.min(3_000_000, expected.length - data.index * 3_000_000);
      if (typeof data.data !== 'string' || data.data.length !== Math.ceil(size / 3) * 4 || !/^[A-Za-z0-9+/]*={0,2}$/.test(data.data)) {
        return Response.json({ success: false, protocol: 1, code: 'PART_INVALID' });
      }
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

let nativeWorker;
const dispatch = async request => {
  const headers = new Headers(request.headers);
  if (cookies.size) headers.set('cookie', [...cookies].map(([name, value]) => `${name}=${encodeURIComponent(value)}`).join('; '));
  const response = await nativeWorker.fetch(new Request(request, { headers }), {});
  for (const cookie of response.headers.getSetCookie()) {
    const [entry] = cookie.split(';');
    const equal = entry.indexOf('=');
    const name = entry.slice(0, equal), value = decodeURIComponent(entry.slice(equal + 1));
    if (/Max-Age=0(?:;|$)/i.test(cookie)) cookies.delete(name); else cookies.set(name, value);
    if (value) writes.push({ httpOnly: /HttpOnly/i.test(cookie), secure: /Secure/i.test(cookie), sameSite: /SameSite=lax/i.test(cookie) ? 'lax' : '' });
  }
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  return response;
};
const load = name => nativeWorker ? { GET: dispatch, POST: dispatch } : require(path.join(root, 'src/app/api', name, 'route.ts'));
const jsonRequest = (route, body, headers = {}) => new Request(`https://tamed.test/api/${route}`, {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body),
});
const credentials = { bcwoId: 'BCWO-MIGRATION-TEST', verificationEmail: 'migration@example.invalid' };

(async () => {
  if (process.env.TAMED_TEST_NATIVE === '1') nativeWorker = (await import('../.cloudflare/worker.mjs')).default;
  const verify = load('verify-writer');
  assert.deepEqual(await (await verify.POST(jsonRequest('verify-writer', credentials))).json(), { status: 'verified' });
  assert.equal((await load('verify-bcwo').POST(jsonRequest('verify-bcwo', {}))).status, 400);
  const submissions = load('submissions');
  assert.equal((await submissions.POST(jsonRequest('submissions', {}))).status, 400);
  const post = async (action, extra) => {
    if (nativeWorker && process.env.TAMED_TEST_STREAM === '1' && action === 'uploadPart') {
      const bytes = Buffer.from(await extra.part.arrayBuffer());
      return dispatch(new Request('https://tamed.test/api/submissions/part', {
        method: 'POST', body: bytes.toString('base64'), headers: {
          origin: 'https://tamed.test', 'content-type': 'text/plain;charset=US-ASCII',
          'x-tamed-upload-id': '11111111-2222-4333-8444-555555555555',
          'x-tamed-writer-id': encodeURIComponent(credentials.bcwoId), 'x-tamed-writer-email': encodeURIComponent(credentials.verificationEmail),
          'x-tamed-part-kind': extra.kind, 'x-tamed-part-index': extra.index, 'x-tamed-part-size': String(bytes.length),
        },
      }));
    }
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
  if (nativeWorker) {
    assert.equal((await nativeWorker.fetch(new Request('https://tamed.test/api/unknown'), {})).status, 404);
    assert.deepEqual(await (await nativeWorker.fetch(new Request('https://tamed.test/api/submissions'), {})).json(), { uploadTransport: 'base64-stream', partBytes: 3000000 });
    assert.equal((await nativeWorker.fetch(new Request('https://tamed.test/api/submissions', { method: 'PUT' }), {})).status, 405);
    assert.equal((await nativeWorker.fetch(new Request(`https://tamed.test/api/likes?article=${slug}`, { method: 'HEAD' }), {})).body, null);
    const crossSite = new FormData();
    assert.equal((await nativeWorker.fetch(new Request('https://tamed.test/api/submissions', { method: 'POST', headers: { host: 'tamed.test', origin: 'https://other.test' }, body: crossSite }), {})).status, 403);
    const beforeConcurrentFetch = globalThis.fetch;
    globalThis.fetch = async (url, options) => {
      const data = JSON.parse(options.body);
      await new Promise(resolve => setTimeout(resolve, data.commentSession === 'reader-one' ? 10 : 1));
      return Response.json({ success: true, likes: data.commentSession === 'reader-one' ? 1 : 2, liked: true, commentSession: data.commentSession });
    };
    const results = await Promise.all(['reader-one', 'reader-two'].map(value => nativeWorker.fetch(new Request('https://tamed.test/api/likes', {
      method: 'POST', headers: { 'content-type': 'application/json', cookie: `tamed-comment-session=${value}` }, body: JSON.stringify({ article: slug, liked: true }),
    }), {})));
    assert.deepEqual(await Promise.all(results.map(result => result.json())), [{ likes: 1, liked: true }, { likes: 2, liked: true }]);
    results.forEach((result, index) => assert.ok(result.headers.get('set-cookie').includes(index === 0 ? 'reader-one' : 'reader-two')));
    globalThis.fetch = beforeConcurrentFetch;
    const partHeaders = {
      origin: 'https://tamed.test', 'content-type': 'text/plain',
      'x-tamed-upload-id': '11111111-2222-4333-8444-555555555555', 'x-tamed-writer-id': credentials.bcwoId,
      'x-tamed-writer-email': credentials.verificationEmail, 'x-tamed-part-kind': 'manuscript', 'x-tamed-part-index': '0', 'x-tamed-part-size': '3',
    };
    const streamRequest = (body, headers = {}) => new Request('https://tamed.test/api/submissions/part', { method: 'POST', headers: { ...partHeaders, ...headers }, body });
    const beforeInvalid = calls;
    assert.equal((await nativeWorker.fetch(streamRequest('QUJD', { origin: 'https://other.test' }), {})).status, 403);
    assert.equal((await nativeWorker.fetch(streamRequest('QUJD', { 'x-tamed-part-size': '3000001' }), {})).status, 400);
    assert.equal((await nativeWorker.fetch(streamRequest('QUJD', { 'content-length': '5' }), {})).status, 413);
    assert.equal(calls, beforeInvalid, 'Invalid stream envelope reached the backend');
    assert.equal((await nativeWorker.fetch(streamRequest('A"}B'), {})).status, 422, 'JSON injection accepted');
    assert.equal((await nativeWorker.fetch(streamRequest('AAA'), {})).status, 422, 'Truncated part accepted');
    assert.equal((await nativeWorker.fetch(streamRequest('AAAAA'), {})).status, 422, 'Oversized part accepted');
    let injection = 'AA","action":"beginUpload","bcwoId":"attacker","verificationEmail":"attacker@example.invalid","kind":"wrong","index":99,"data":"AAAA';
    injection += 'A'.repeat((4 - injection.length % 4) % 4);
    assert.equal((await nativeWorker.fetch(streamRequest(injection, { 'x-tamed-part-size': String(injection.length / 4 * 3) }), {})).status, 422, 'Untrusted fields overrode the validated upload envelope');
    const beforeRedirectFetch = globalThis.fetch;
    let redirectPosts = 0, redirectGets = 0;
    globalThis.fetch = async (url, options) => {
      if (url === endpoint) {
        assert.equal(options.redirect, 'manual');
        assert.equal(JSON.parse(await new Response(options.body).text()).action, 'uploadPart');
        redirectPosts++;
        return new Response(null, { status: 302, headers: { location: 'https://script.googleusercontent.com/macros/echo?fixture=1' } });
      }
      assert.equal(url, 'https://script.googleusercontent.com/macros/echo?fixture=1');
      assert.equal(options.method, 'GET');
      assert.equal(options.body, undefined, 'Upload was replayed on a redirect');
      redirectGets++;
      return Response.json({ protocol: 1, success: true });
    };
    assert.equal((await nativeWorker.fetch(streamRequest('QUJD'), {})).status, 200);
    assert.equal(redirectPosts, 1); assert.equal(redirectGets, 1);
    globalThis.fetch = async (url, options) => {
      assert.equal(url, endpoint, 'Unexpected redirect host was contacted');
      await new Response(options.body).text();
      return new Response(null, { status: 302, headers: { location: 'https://example.invalid/forbidden' } });
    };
    assert.equal((await nativeWorker.fetch(streamRequest('QUJD'), {})).status, 503);
    globalThis.fetch = beforeRedirectFetch;
    console.log('PASS: native Worker routing, HEAD, cookies and overlapping reader-session isolation.');
  }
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
