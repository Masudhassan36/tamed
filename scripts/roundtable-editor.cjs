/* eslint-disable @typescript-eslint/no-require-imports -- Generates reviewable SQL; never executes remote changes. */
const fs = require('node:fs');
const [action, target] = process.argv.slice(2);
if (!['hold-piece', 'restore-piece', 'approve-feedback'].includes(action) || !/^[a-f0-9-]{36}$/i.test(target || '')) { console.error('Usage: npm run community:editor -- hold-piece|restore-piece|approve-feedback UUID'); process.exit(1); }
const sql = action === 'approve-feedback'
 ? `UPDATE reviews SET public_approved=1 WHERE assignment_id='${target}' AND weight=2 AND public_consent=1;`
 : `UPDATE pieces SET moderation='${action === 'hold-piece' ? 'held' : 'approved'}' WHERE id='${target}';`;
fs.mkdirSync('.cloudflare', { recursive: true });
fs.writeFileSync('.cloudflare/editor-action.sql', sql + `\nINSERT INTO audit(id,action,actor,target,created_at) VALUES(lower(hex(randomblob(16))),'${action}','editor-cli','${target}',${Date.now()});\n`);
console.log('Prepared .cloudflare/editor-action.sql. Read it, then apply with: npx wrangler d1 execute tamed-community --remote --file .cloudflare/editor-action.sql');
