/* eslint-disable @typescript-eslint/no-require-imports -- Local Node render verification. */
/* Local render tests: no browser, network, or production writes. */
const assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
for(const extension of ['.tsx','.ts'])require.extensions[extension]=(module,file)=>module._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText,file);
const React=require('react'),{renderToStaticMarkup}=require('react-dom/server');
const Score=require('../src/components/ScoreSummary.tsx').default;
const plain=html=>html.replace(/<[^>]+>/g,'');
const props={editorialScore:8,score:7.8,count:45,blueCount:2,untamedCount:4};
const compact=renderToStaticMarkup(React.createElement(Score,props));
assert.equal(plain(compact),'8+7.82441');assert.equal((compact.match(/<svg/g)||[]).length,7);assert(!compact.includes('45'));assert(!plain(compact).includes('rating'));
const full=renderToStaticMarkup(React.createElement(Score,{...props,detailed:true}));assert(plain(full).includes('45 community ratings'));
assert.equal(plain(renderToStaticMarkup(React.createElement(Score,{editorialScore:8}))), '8');assert.equal(plain(renderToStaticMarkup(React.createElement(Score,{score:6.75,count:1}))), '6.751');assert.equal(plain(renderToStaticMarkup(React.createElement(Score,{}))), 'Not rated');
const Badge=require('../src/components/UntamedBadge.tsx').default;assert.equal(plain(renderToStaticMarkup(React.createElement(Badge))),'Untamed');
const {editorialFirst,personalise}=require('../src/lib/recommendation.ts');
const pieces=[{id:'poetry',field:'poetry',editorialScore:8},{id:'fiction',field:'fiction',editorialScore:8},{id:'highest',field:'essay',editorialScore:10},{id:'community',field:'fiction',score:10}];
assert.equal([...pieces].sort(editorialFirst)[0].id,'highest');assert.equal(personalise(pieces,['fiction'],[])[0].id,'fiction');assert.equal(personalise(pieces,['poetry'],[])[0].id,'poetry');assert.equal(personalise(pieces,[],[{articleId:'poetry',weight:5}])[0].id,'poetry');assert.deepEqual(pieces.map(p=>p.id),['poetry','fiction','highest','community']);
console.log('PASS: compact 8+7.8 display, icon-only counts, detailed voter totals, Untamed name, editorial priority, personalised and isolated recommendations.');

const WritingBody=require('../src/components/WritingBody.tsx').default;
const {formattedWriting,imageLink}=require('../src/lib/writing-format.ts');
const manuscript=formattedWriting('# Chapter one\n\nA **bold** and *quiet* beginning with ~~gone~~ words.\n\n::note Read this slowly.\n\n---\n\n::font mono\nTyped words\n\n![The river](https://example.org/river.jpg)');
const formatted=renderToStaticMarkup(React.createElement(WritingBody,{text:manuscript}));
assert(formatted.includes('<h2'));assert(formatted.includes('<strong>bold</strong>'));assert(formatted.includes('<em>quiet</em>'));assert(formatted.includes('<s>gone</s>'));assert(formatted.includes('writing-reader-note'));assert(formatted.includes('writing-font-mono'));assert(formatted.includes('referrerPolicy="no-referrer"'));assert(formatted.includes('<hr'));
const anonymous=renderToStaticMarkup(React.createElement(WritingBody,{text:manuscript,privateReading:true}));assert(!anonymous.includes('<img'));assert(!anonymous.includes('https://example.org'));
assert.equal(imageLink('javascript:alert(1)'),null);assert.equal(imageLink('data:image/svg+xml,foo'),null);assert.equal(imageLink('https://user:password@example.org/a.png'),null);
const unsafe=renderToStaticMarkup(React.createElement(WritingBody,{text:formattedWriting('<script>alert(1)</script>\n\n![bad](javascript:alert)')}));assert(!unsafe.includes('<script'));assert(!unsafe.includes('<img'));
const legacy=renderToStaticMarkup(React.createElement(WritingBody,{text:'# An original heading\n\n**Literal old words**'}));assert(!legacy.includes('<h2'));assert(!legacy.includes('<strong>'));assert(legacy.includes('**Literal old words**'));
assert.equal(formattedWriting(manuscript),manuscript);
console.log('PASS: writing format survives reading, anonymous images withheld, malicious input escaped, legacy text unchanged.');
