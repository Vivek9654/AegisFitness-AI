import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { assertTestDatabaseConfig } from '../../tests/helpers/testDatabase.js';

const suiteConfig = {
  6: { database: 'aegisfit_phase6_test', flag: 'RUN_PHASE6_DB_INTEGRATION', files: ['tests/phase6-coach.integration.test.js', 'tests/phase6.integration.test.js'] },
  7: { database: 'aegisfit_phase7_test', flag: 'RUN_PHASE7_DB_INTEGRATION', files: ['tests/phase7.integration.test.js'] },
  8: { database: 'aegisfit_phase8_test', flag: 'RUN_PHASE8_DB_INTEGRATION', files: ['tests/phase8.integration.test.js'] },
  9: { database: 'aegisfit_phase9_test', flag: 'RUN_PHASE9_DB_INTEGRATION', files: ['tests/phase9.integration.test.js'] },
  10: { database: 'aegisfit_phase10_test', flag: 'RUN_PHASE10_DB_INTEGRATION', files: ['tests/phase10.integration.test.js'] },
  11: { database: 'aegisfit_phase11_test', flag: 'RUN_PHASE11_DB_INTEGRATION', files: ['tests/phase11.integration.test.js'] },
};

const phase = process.argv[2];
const config = suiteConfig[phase];
if (!config) throw new Error('Choose one database integration suite: phase 6, 7, 8, 9, 10, or 11.');

// No dotenv import here: this runner accepts only an explicitly supplied test URI.
assertTestDatabaseConfig({ expectedDatabaseName: config.database });
const result = spawnSync(process.execPath, ['--test', ...config.files], {
  cwd: fileURLToPath(new URL('../../', import.meta.url)),
  env: { ...process.env, [config.flag]: '1' },
  stdio: 'inherit',
});

if (result.error) throw new Error('Could not start the guarded database integration test runner.');
process.exitCode = result.status ?? 1;
