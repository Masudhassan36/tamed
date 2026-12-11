const { spawnSync } = require('node:child_process');
const result = spawnSync(process.execPath, ['scripts/verify-hosting.cjs'], {
  stdio: 'inherit', env: { ...process.env, TAMED_TEST_NATIVE: '1' },
});
process.exitCode = result.status ?? 1;
