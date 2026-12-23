/* eslint-disable @typescript-eslint/no-require-imports -- CommonJS verification runner. */
const { spawnSync } = require('node:child_process');
for (const streaming of ['0', '1']) {
  console.log(streaming === '1' ? 'Testing streamed upload transport' : 'Testing legacy multipart compatibility');
  const result = spawnSync(process.execPath, ['scripts/verify-hosting.cjs'], {
    stdio: 'inherit', env: { ...process.env, TAMED_TEST_NATIVE: '1', TAMED_TEST_STREAM: streaming },
  });
  if (result.status !== 0) { process.exitCode = result.status ?? 1; break; }
}
if (!process.exitCode) {
  const accounts = spawnSync(process.execPath, ['scripts/verify-accounts.cjs'], { stdio: 'inherit' });
  if (accounts.status !== 0) { process.exitCode = accounts.status ?? 1; return; }
  const readingUI=spawnSync(process.execPath,['scripts/verify-reading-ui.cjs'],{stdio:'inherit'});
  if(readingUI.status!==0){process.exitCode=readingUI.status??1;return;}
  const journalIssues=spawnSync(process.execPath,['scripts/verify-journal-issues.cjs'],{stdio:'inherit'});
  if(journalIssues.status!==0){process.exitCode=journalIssues.status??1;return;}
  const draftClient=spawnSync(process.execPath,['scripts/verify-draft-client.cjs'],{stdio:'inherit'});
  if(draftClient.status!==0){process.exitCode=draftClient.status??1;return;}
  const writingEditor=spawnSync(process.execPath,['scripts/verify-writing-editor.cjs'],{stdio:'inherit'});
  if(writingEditor.status!==0){process.exitCode=writingEditor.status??1;return;}
  const profileSubmission=spawnSync(process.execPath,['scripts/verify-profile-submission.cjs'],{stdio:'inherit'});
  if(profileSubmission.status!==0){process.exitCode=profileSubmission.status??1;return;}
  const adsense=spawnSync(process.execPath,['scripts/verify-adsense.cjs'],{stdio:'inherit'});
  if(adsense.status!==0){process.exitCode=adsense.status??1;return;}
  const shared=spawnSync(process.execPath,['scripts/verify-shared-appscript.cjs'],{stdio:'inherit'});
  if(shared.status!==0){process.exitCode=shared.status??1;return;}
  const roundtable = spawnSync(process.execPath, ['scripts/verify-roundtable.mjs'], { stdio: 'inherit' });
  if (roundtable.status !== 0) { process.exitCode = roundtable.status ?? 1; return; }
  const manuscripts = spawnSync(process.execPath, ['scripts/verify-manuscript-import.mjs'], { stdio: 'inherit' });
  if (manuscripts.status !== 0) { process.exitCode = manuscripts.status ?? 1; return; }
  const backend = spawnSync(process.execPath, ['scripts/verify-submission-e2e.cjs'], { stdio: 'inherit' });
  if (backend.status !== 0) { process.exitCode = backend.status ?? 1; return; }
  const client = spawnSync(process.execPath, ['scripts/verify-upload-client.cjs'], { stdio: 'inherit' });
  process.exitCode = client.status ?? 1;
}
