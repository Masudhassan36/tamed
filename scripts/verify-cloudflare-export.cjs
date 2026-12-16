/* eslint-disable @typescript-eslint/no-require-imports -- Node CommonJS build verification with a TypeScript loader. */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const ts = require('typescript');
const Module = require('node:module');
const originalLoad = Module._load;
Module._load = function(name, ...args) { return name === 'server-only' ? {} : originalLoad.call(this, name, ...args); };
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText, filename);
const { getPublishedArticles } = require('../src/lib/articles.ts');
const articles = getPublishedArticles();
const {historicalRating}=require('../src/lib/historical-rating.ts');
for (const article of articles) {
  const html = fs.readFileSync(path.join('out/article', `${article.slug}.html`), 'utf8');
  const preserved=historicalRating(article.editorialRating);
  if(preserved!==null){assert(html.includes('Editorial rating'), `Editorial rating label missing from ${article.slug}`);assert(html.replace(/<!--.*?-->/g,'').includes('Editorial rating '+preserved+'/10'), `Historical rating mapping missing from ${article.slug}`);}
  assert(html.includes('immersive-reader'), `Reader missing from ${article.slug}`);
  assert(html.includes('Book mode'), `Mode switch missing from ${article.slug}`);
  assert(html.includes('reader-discussion'), `Discussion destination missing from ${article.slug}`);
  const navigation = html.match(/<nav class="primary-nav"[\s\S]*?<\/nav>/)?.[0];
  assert(navigation && !navigation.includes('>5+<'), `Retired plus-rating navigation remains in ${article.slug}`);
  assert(!html.includes('Editorial Rating: 5+'), `Retired editorial rating remains in ${article.slug}`);
  assert(navigation && !navigation.includes('>Submit<'), `Retired Submit navbar item still present in ${article.slug}`);
}
const walk = directory => fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => entry.isDirectory() ? walk(path.join(directory, entry.name)) : [path.join(directory, entry.name)]);
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const publicFiles = walk('public');
for (const file of publicFiles) {
  const exported = path.join('out', path.relative('public', file));
  assert(fs.existsSync(exported), `Public asset missing: ${file}`);
  assert.equal(hash(exported), hash(file), `Public asset changed: ${file}`);
}
const exportedFiles = walk('out');
const browserScripts = exportedFiles.filter(file => file.endsWith('.js'));
assert(browserScripts.reduce((bytes, file) => bytes + fs.statSync(file).size, 0) < 3_000_000, 'Manuscript archive may have entered browser JavaScript');
assert(fs.existsSync('out/certificate.html'),'Certificate verification page missing');
assert(fs.readFileSync('out/about.html','utf8').includes('MD. MAHEDI HASAN ONU'),'Founder credit missing');
assert(fs.existsSync('out/feedback.html'),'Public feedback page missing');
assert(fs.readFileSync('out/feedback.html','utf8').includes('tamed@bcwo.org'),'Feedback contact missing');
assert(fs.readFileSync('out/index.html','utf8').includes('href="/feedback"'),'Feedback navigation missing');
assert(fs.existsSync('out/top-rated.html'), 'Community top-rated page missing');
assert(fs.existsSync('out/account.html') && fs.existsSync('out/login.html'), 'Writer account pages missing');
assert(fs.readFileSync('out/login.html', 'utf8').includes('Continue with Google'), 'Google account sign-in missing');
assert(fs.readFileSync('out/login.html', 'utf8').includes('Email used to register'), 'Registration ID and email sign-in missing');
assert(!fs.readFileSync('out/account.html', 'utf8').includes('Token hash'), 'Account backend data leaked into static HTML');
assert(exportedFiles.length <= 20_000, 'Static export exceeds the free asset count');
assert(exportedFiles.every(file => fs.statSync(file).size <= 25 * 1024 * 1024), 'An asset exceeds the free per-file size limit');
const sectioned = fs.readFileSync('out/article/when-everyone-can-create-who-is-still-original-tmd-20261115-173345-4106.html', 'utf8');
assert(sectioned.includes('id="our-own-voice"'), 'Confirmed section links did not survive static export');
assert(fs.readFileSync('out/submit.html', 'utf8').includes('Submit'), 'Submission page missing');
console.log(`PASS: all ${articles.length} published articles contain the reader; ${publicFiles.length} public assets preserved byte-for-byte; ${exportedFiles.length} exported files fit free static-asset limits; section anchors and submission page retained.`);

const adSettings=require('../src/config/adsense.json');
if(adSettings.publisherId){const client=adSettings.publisherId.startsWith('ca-')?adSettings.publisherId:'ca-'+adSettings.publisherId;assert(fs.readFileSync('out/index.html','utf8').includes('name="google-adsense-account" content="'+client+'"'),'AdSense ownership meta tag missing');assert.equal(fs.readFileSync('out/ads.txt','utf8'),'google.com, '+client.slice(3)+', DIRECT, f08c47fec0942fa0\n');}
for(const privatePage of ['account','login','submit','review','certificate']){const html=fs.readFileSync('out/'+privatePage+'.html','utf8');assert(!html.includes('class="journal-ad"'),'An ad placement leaked onto '+privatePage);assert(!html.includes('src="https://pagead2.googlesyndication.com/'),'An ad script leaked onto '+privatePage);}
if(!adSettings.enabled)for(const article of articles){const html=fs.readFileSync(path.join('out/article',article.slug+'.html'),'utf8');assert(!html.includes('class="journal-ad"'),'Disabled ads left an empty placement');assert(!html.includes('src="https://pagead2.googlesyndication.com/'),'Ads loaded before activation');}
assert(!fs.readFileSync('out/privacy.html','utf8').includes('Nothing is transmitted'),'The privacy policy still describes a disconnected preview');
console.log('PASS: real AdSense ownership metadata and ads.txt; no inactive ad placeholders or third-party ad scripts; private desks excluded; live privacy disclosure.');
