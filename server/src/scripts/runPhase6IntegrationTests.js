import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { assertTestDatabaseConfig } from '../../tests/helpers/testDatabase.js';

// Fail before spawning the test runner or opening any socket if test isolation is unclear.
assertTestDatabaseConfig({ expectedDatabaseName: 'aegisfit_phase6_test' });
const result = spawnSync(process.execPath, [fileURLToPath(new URL('./runDatabaseIntegrationTests.js', import.meta.url)), '6'], {
  cwd: fileURLToPath(new URL('../../', import.meta.url)),
  env: process.env,
  stdio: 'inherit',
});

if (result.error) throw new Error('Could not start the Phase 6 isolated integration test runner.');
process.exitCode = result.status ?? 1;
