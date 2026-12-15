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
