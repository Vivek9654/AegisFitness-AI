import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { assertTestDatabaseConfig } from '../../tests/helpers/testDatabase.js';

export const TEST_API_LAUNCH_OPT_IN = 'AEGISFIT_TEST_API_LAUNCH';
export const TEST_API_DATABASE_NAME = 'aegisfit_phase6_test';
export const TEST_API_HOST = '127.0.0.1';
export const TEST_API_PORT = '5010';

const serverDirectory = fileURLToPath(new URL('../../', import.meta.url));

export function buildTestApiLaunchOptions(env = process.env) {
  if (env[TEST_API_LAUNCH_OPT_IN] !== '1') {
    throw new Error(`Set ${TEST_API_LAUNCH_OPT_IN}=1 to explicitly allow the test API launcher.`);
  }

  const { uri } = assertTestDatabaseConfig({
    testUri: env.MONGODB_TEST_URI,
    productionUri: env.MONGODB_URI,
    expectedDatabaseName: TEST_API_DATABASE_NAME,
  });

  const childEnv = { ...env };
  delete childEnv.MONGODB_TEST_URI;
  childEnv.MONGODB_URI = uri;
  childEnv.HOST = TEST_API_HOST;
  childEnv.PORT = TEST_API_PORT;

  return {
    command: process.execPath,
    args: ['src/server.js'],
    options: {
      cwd: serverDirectory,
      env: childEnv,
      stdio: 'inherit',
      shell: false,
    },
  };
}

export function launchTestApi({ env = process.env, spawnProcess = spawn } = {}) {
  const launch = buildTestApiLaunchOptions(env);
  return spawnProcess(launch.command, launch.args, launch.options);
}
