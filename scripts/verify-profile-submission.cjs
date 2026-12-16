/* eslint-disable @typescript-eslint/no-require-imports -- Exercise the actual form handler with delayed account saves. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const ts = require('typescript');
require('react'); require('react/jsx-runtime');
let cells = [], cursor = 0, form, resolveSave, saveResult = true, uploadCalls = [], reviews = [], submitted = 0;
let failReview = false;
const hooks = {
  useRef(value) { return cells[cursor++] ??= { current: value }; },
  useState(value) {
    const index = cursor++;
    if (!(index in cells)) cells[index] = value;
    return [cells[index], next => { cells[index] = next; if (index === 3) form.disabled = next; }];
  },
};
const NativeFormData = global.FormData;
global.FormData = class extends NativeFormData {
  constructor(element) {
    super();
    if (arguments.length) {
      assert.equal(element, form, 'Form must be captured before the event currentTarget is cleared');
      assert(!element.disabled, 'Form must be captured before disabling its controls');
      if (element.cover) this.set('coverImage', element.cover);
    }
  }
};
global.createImageBitmap = async () => ({ width: 20, height: 20, close() {} });
global.document = { createElement: () => ({ getContext: () => ({ fillRect() {}, drawImage() {} }), toDataURL: () => 'data:image/jpeg;base64,AA==' }) };
const originalLoad = Module._load;
Module._load = function(name, ...args) {
  if (name === 'react') return hooks;
  if (name === './useAccountDraft') return () => ({ status: 'Saved', saveNow: () => new Promise(resolve => { resolveSave = () => resolve(saveResult); }) });
  if (name === './WritingEditor') return () => null;
  if (name === '../lib/writing-format') return { writingSource: value => value };
  if (name === '@/lib/manuscript-import') return {};
  if (name === '@/lib/content') return { editorialCategories: [] };
  if (name === '@/lib/roundtable-client') return { roundtable: async (action, payload) => { reviews.push({ action, payload }); if (failReview) { failReview = false; throw new Error('Temporary review outage.'); } } };
  if (name === '@/app/submit/upload') return {
    attachmentMetadata: file => ({ name: file.name, type: file.type, size: file.size }),
    validateCover: async cover => assert.equal(cover.name, 'cover.png'),
    postUpload: async data => { const action = data.get('action'); uploadCalls.push(action); return action === 'finishUpload' ? { submissionId: 'TMD-TEST' } : {}; },
    uploadAttachment: async (_session, kind, file) => { uploadCalls.push(kind); assert(file.size > 0); },
  };
  return originalLoad.call(this, name, ...args);
};
require.extensions['.tsx'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
}).outputText, filename);
const Component = require('../src/components/ProfileSubmission.tsx').default;
Module._load = originalLoad;
function nodes(node) { return !node || typeof node !== 'object' ? [] : [node, ...[node.props?.children].flat(9).flatMap(nodes)]; }
function render() {
  cursor = 0;
  return Component({ profile: { registrationId: 'TEST', email: 'test@example.invalid', name: 'Test' },
    initialDraft: { title: 'A test piece', text: 'A sufficiently long piece for anonymous review.', genre: 'fiction', language: 'English' },
    onDraftSaved() {}, onClose: async () => {}, onSubmitted: async () => { submitted++; } });
}
function reset() { cells = []; form = { disabled: false, cover: new File(['image'], 'cover.png', { type: 'image/png' }) }; uploadCalls = []; reviews = []; submitted = 0; saveResult = true; }
async function submit() {
  const handler = nodes(render()).find(node => node.type === 'form').props.onSubmit;
  const event = { currentTarget: form, preventDefault() {} };
  const pending = handler(event);
  // React clears currentTarget once the synchronous handler returns.
  event.currentTarget = null;
  assert.equal(typeof resolveSave, 'function');
  const duplicate = handler({ currentTarget: null, preventDefault() {} });
  await duplicate;
  resolveSave(); await pending;
}
(async () => {
  reset(); await submit();
  assert.deepEqual(uploadCalls, ['beginUpload', 'manuscript', 'coverImage', 'finishUpload']);
  assert.equal(reviews.length, 1); assert.equal(submitted, 1);
  assert.equal(reviews[0].payload.submissionId, 'TMD-TEST');
  assert.equal(form.disabled, false);
  reset(); saveResult = false; await submit();
  assert.equal(uploadCalls.length, 0); assert.equal(reviews.length, 0);
  assert(nodes(render()).some(node => String(node.props?.children).includes('Save your account draft')));
  reset(); failReview = true; await submit();
  assert.equal(submitted, 0);
  const firstUpload = [...uploadCalls]; form.cover = null;
  await submit();
  assert.deepEqual(uploadCalls, firstUpload, 'Retry must reuse the saved original without duplicating uploads');
  assert.equal(submitted, 1); assert.equal(reviews.length, 2);
  console.log('PASS: delayed draft save preserves form and cover; double-click suppressed; failed save blocks submission; review retry reuses the original receipt and cover.');
})().catch(error => { console.error(error); process.exitCode = 1; });
