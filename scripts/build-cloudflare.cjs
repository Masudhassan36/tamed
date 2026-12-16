/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS build tool loads TypeScript metadata and esbuild. */
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
const generated = path.join(root, '.cloudflare');
fs.mkdirSync(generated, { recursive: true });
fs.writeFileSync(path.join(generated, 'tamed-editorial-update.gs'),fs.readFileSync(path.join(root,'apps-script/tamed-editorial-update.gs'),'utf8'));
fs.writeFileSync(path.join(generated, 'tamed-accounts-backend.gs'), '/** INTERNAL STANDALONE BUILD. Do not replace shared Season 1 Code.gs. Install tamed-editorial-update.gs with the additive doPost hook instead. */\n'+fs.readFileSync(path.join(root, 'apps-script/tamed-submission.gs'), 'utf8') + '\n\n' + fs.readFileSync(path.join(root, 'apps-script/tamed-accounts.gs'), 'utf8')+'\n\n'+fs.readFileSync(path.join(root,'apps-script/tamed-editorial-update.gs'),'utf8'));

// Build-time only: derive the API's public slug/ID lookup from the same journal
// functions used by Next. Full manuscripts must never enter the Worker bundle.
const previousTs = require.extensions['.ts'];
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText, filename);
const originalLoad = require('node:module')._load;
require('node:module')._load = function(name, ...args) { return name === 'server-only' ? {} : originalLoad.call(this, name, ...args); };
const articles = require(path.join(root, 'src/lib/articles.ts')).getPublishedArticles();
// This server-only lookup contains ratings/IDs, never unpublished text or contact details.
const writerCatalog = require(path.join(root, 'src/lib/writer-catalog.ts')).createWriterCatalog();
const sqlString = value => "'" + value.replace(/'/g, "''") + "'";
fs.writeFileSync(path.join(generated, 'seed-rankings.sql'), writerCatalog.rankings.map(writer => `INSERT INTO writer_rankings(writer_key,name,legacy_points,legacy_total,legacy_count,points,average) VALUES(${sqlString(writer.key)},${sqlString(writer.name)},${writer.points},${writer.total},${writer.count},0,NULL) ON CONFLICT(writer_key) DO UPDATE SET legacy_points=excluded.legacy_points,legacy_total=excluded.legacy_total,legacy_count=excluded.legacy_count;`).join('\n'));
require('node:module')._load = originalLoad;
require.extensions['.ts'] = previousTs;
const entries = articles.map(({ slug, id }) => [slug, { id }]);
if (new Set(entries.map(([slug]) => slug)).size !== entries.length) throw new Error('Duplicate published slugs');
const lookup = path.join(generated, 'articles.ts');
const catalogLookup = path.join(generated, 'writer-catalog.ts');
fs.writeFileSync(catalogLookup, `const pieces = new Map(${JSON.stringify(writerCatalog.published)}); const ratings = new Map(${JSON.stringify(writerCatalog.ratings)}); export const getHistoricalRatings = () => ${JSON.stringify(writerCatalog.historical)}; export const getPublishedSummary = (id: string) => pieces.get(id); export const getPrivateRating = (id: string) => ratings.get(id) ?? null;\n`);
fs.writeFileSync(lookup, `const articles = new Map<string, {id: string}>(${JSON.stringify(entries)});\nexport const getArticleBySlug = (slug: string) => articles.get(slug);\n`);

async function bundle() {
  const result = await require('esbuild').build({
    entryPoints: [path.join(root, 'cloudflare/worker.ts')],
    outfile: path.join(generated, 'worker.mjs'),
    bundle: true, format: 'esm', platform: 'node', target: 'es2022', minify: true,
    external: ['node:async_hooks'],
    define: { 'process.env.NODE_ENV': '"production"' },
    alias: { 'next/headers': path.join(root, 'cloudflare/cookies.ts'), '@/lib/articles': lookup, '@/lib/writer-catalog': catalogLookup },
    plugins: [{ name: 'server-only-marker', setup(build) {
      build.onResolve({ filter: /^server-only$/ }, () => ({ path: 'server-only', namespace: 'empty-marker' }));
      build.onLoad({ filter: /.*/, namespace: 'empty-marker' }, () => ({ contents: '', loader: 'js' }));
    } }],
    metafile: true,
  });
  const inputs = Object.keys(result.metafile.inputs);
  if (inputs.some(name => name.includes('node_modules/next/') || name.endsWith('articles-data.json') || name.endsWith('rich-content.json'))) {
    throw new Error('Next runtime or manuscript data leaked into the API Worker');
  }
  console.log(`Native API Worker: ${fs.statSync(path.join(generated, 'worker.mjs')).size} bytes; ${entries.length} public article IDs.`);
  if (process.argv.includes('--api-only')) return;
  const tests = spawnSync(process.execPath, ['scripts/verify-cloudflare.cjs'], { cwd: root, stdio: 'inherit' });
  if (tests.status !== 0) throw new Error('Native Worker tests failed');

  // API routes deploy in the Worker above. Temporarily remove only that directory
  // from Next's static export, and restore it even when the build fails.
  const api = path.join(root, 'src/app/api');
  const parked = path.join(generated, 'api-source');
  if (fs.existsSync(parked)) throw new Error('A previous build left parked API sources; restore them before building');
  fs.renameSync(api, parked);
  try {
    const build = spawnSync(process.execPath, [require.resolve('next/dist/bin/next'), 'build'], {
      cwd: root, stdio: 'inherit', env: { ...process.env, TAMED_STATIC_EXPORT: '1', NEXT_PUBLIC_SITE_URL: 'https://www.tamed.online' },
    });
    if (build.status !== 0) throw new Error('Static journal build failed');
  } finally { fs.renameSync(parked, api); }
  require('./adsense-files.cjs')(path.join(root,'out'),require('../src/config/adsense.json'));
  const exported = spawnSync(process.execPath, ['scripts/verify-cloudflare-export.cjs'], { cwd: root, stdio: 'inherit' });
  if (exported.status !== 0) throw new Error('Static export integrity checks failed');
}
bundle().catch(error => { console.error(error); process.exitCode = 1; });
