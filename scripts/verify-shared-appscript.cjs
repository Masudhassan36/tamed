/* eslint-disable @typescript-eslint/no-require-imports -- Runs actual shared Apps Script with in-memory fixtures. */
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto'),backend=require('./submission-backend-fixture.cjs')({accounts:true});
const RealDate=Date;class FixtureDate extends RealDate{constructor(...args){super(...(args.length?args:['2026-12-16T09:00:00Z']));}static now(){return RealDate.parse('2026-12-16T09:00:00Z');}}
backend.context.Date=FixtureDate;vm.runInContext(fs.readFileSync('scripts/fixtures/season-one-final.gs','utf8'),backend.context);
const email='finalist@example.invalid',registration='BCWO-01-ABC123',key=crypto.createHash('sha256').update(email).digest('hex');backend.writers.rows.push([registration,'1','','Local Finalist',email,'Active']);backend.submissions.rows.push(['LOCAL-S1-PIECE','','Local Finalist','',email]);
const book=backend.context.SpreadsheetApp.openById('local');for(const name of ['Season 1 Published Pieces','Season 1 Finalists','Season 1 Final Round'])book.insertSheet(name).appendRow(Array(16).fill('Header'));
book.getSheetByName('Season 1 Published Pieces').appendRow(['LOCAL-S1-PIECE','Local finalist piece','https://www.tamed.online/article/local-finalist-piece','4+','fiction',9]);book.getSheetByName('Season 1 Finalists').appendRow([key,'Local Finalist','[]']);
assert.equal(backend.post({action:'accountEditorialHealth'}).editorProtocol,2);
const access=backend.post({action:'final_access',registration_id:registration});assert.equal(access.success,true,JSON.stringify(access));assert.equal(access.pieces.length,1);assert.equal(access.pieces[0].rating,'4+','Season 1 ratings must retain the existing selection format');
const selection={action:'final_submit',registration_id:registration,piece_id:'LOCAL-S1-PIECE',confirmed:true,feedback:{experience:'A useful experience.',collaboration:'Not at the moment',roles:[]}};
const saved=backend.post(selection);assert.equal(saved.success,true,JSON.stringify(saved));assert(saved.selection.receipt);const again=backend.post(selection);assert.equal(again.selection.receipt,saved.selection.receipt);assert.equal(book.getSheetByName('Season 1 Final Round').rows.length,2,'Retry creates one selection');
assert.equal(backend.post({...selection,piece_id:'someone-elses-piece'}).success,false);
assert.equal(backend.post({action:'final_access',registration_id:'BCWO-01-WRONG1'}).success,false);
assert.equal(book.getSheetByName('Season 1 Published Pieces').rows[1][3],'4+');assert.equal(backend.sent.length,0);
for(const action of ['final_access','final_submit','external_existing_action'])assert.equal(backend.context.tamedEditorialDispatch({postData:{contents:JSON.stringify({action})}}),null,'Unrelated shared routes must pass through');
assert(!/function\s+do(?:Post|Get)\s*\(/.test(fs.readFileSync('apps-script/tamed-editorial-update.gs','utf8')),'Add-on must not replace shared entrypoints');
console.log('PASS: actual Season 1 finalist access, private owned-piece selection, feedback, receipt/retry, preserved rating and lookup sheets; additive editor routing passes unrelated actions through. No live selections or emails.');
