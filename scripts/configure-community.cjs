/* eslint-disable @typescript-eslint/no-require-imports -- Local Cloudflare configuration helper. */
const fs = require('node:fs');
const args = process.argv.slice(2);
const value = flag => args[args.indexOf(flag) + 1];
const databaseId = args.includes('--database-id') && value('--database-id');
const clientId = args.includes('--google-client-id') && value('--google-client-id');
if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(databaseId || '') || !/^[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/.test(clientId || '')) {
 console.error('Usage: npm run community:configure -- --database-id YOUR_D1_UUID --google-client-id YOUR_GOOGLE_WEB_CLIENT_ID'); process.exit(1);
}
const config = JSON.parse(fs.readFileSync('wrangler.jsonc', 'utf8'));
config.d1_databases = [...(config.d1_databases || []).filter(binding => binding.binding !== 'DB'), { binding: 'DB', database_name: 'tamed-community', database_id: databaseId, migrations_dir: 'cloudflare/migrations' }];
config.vars = { ...config.vars, GOOGLE_CLIENT_ID: clientId, COMMUNITY_ENABLED: 'true' };
config.triggers = { ...config.triggers, crons: [...new Set([...(config.triggers?.crons || []), '*/5 * * * *', '0 6 * * 4'])] };
fs.writeFileSync('wrangler.jsonc', JSON.stringify(config, null, 2) + '\n');
console.log('Cloudflare configuration prepared. Apply the migration and ranking seed, set the shared bridge secret in Apps Script and Cloudflare, and complete the checklist in docs/roundtable-setup.md before deploying. This command made no remote changes.');
