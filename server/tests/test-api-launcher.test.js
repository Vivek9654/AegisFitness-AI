import assert from 'node:assert/strict';
import test from 'node:test';
import {
  launchTestApi,
  TEST_API_LAUNCH_OPT_IN,
  TEST_API_HOST,
  TEST_API_PORT,
} from '../src/scripts/testApiLauncher.js';

const testUri = 'mongodb://test-user:test-password@127.0.0.1:27017/aegisfit_phase6_test';
const applicationUri = 'mongodb://app-user:app-password@127.0.0.1:27017/aegisfit_ai';

function configuredEnv(overrides = {}) {
  return {
    [TEST_API_LAUNCH_OPT_IN]: '1',
    MONGODB_TEST_URI: testUri,
    MONGODB_URI: applicationUri,
    PATH: 'synthetic-path',
    ...overrides,
  };
}

function expectRejectedWithoutSpawn(env) {
  let spawnCalls = 0;
  assert.throws(() => launchTestApi({
    env,
    spawnProcess: () => { spawnCalls += 1; },
  }));
  assert.equal(spawnCalls, 0);
}

test('requires explicit launch opt-in before spawning', () => {
  expectRejectedWithoutSpawn(configuredEnv({ [TEST_API_LAUNCH_OPT_IN]: undefined }));
});

test('rejects a missing test URI before spawning', () => {
  expectRejectedWithoutSpawn(configuredEnv({ MONGODB_TEST_URI: '' }));
});

test('rejects malformed test URIs before spawning', () => {
  for (const malformedUri of [
    'mongodb:///aegisfit_phase6_test',
    'not-a-mongodb-uri',
    'mongodb://127.0.0.1:27017/aegisfit_phase6_test/extra',
  ]) {
    expectRejectedWithoutSpawn(configuredEnv({ MONGODB_TEST_URI: malformedUri }));
  }
});

test('rejects an unexpected database name before spawning', () => {
  expectRejectedWithoutSpawn(configuredEnv({
    MONGODB_TEST_URI: 'mongodb://test-user:test-password@127.0.0.1:27017/aegisfit_phase7_test',
  }));
});

test('rejects the application database target before spawning', () => {
  expectRejectedWithoutSpawn(configuredEnv({ MONGODB_TEST_URI: applicationUri }));
});

test('rejects a test URI that matches the configured application URI', () => {
  expectRejectedWithoutSpawn(configuredEnv({ MONGODB_URI: testUri }));
});

test('spawns only with validated test URI and loopback settings', () => {
  const env = configuredEnv();
  const originalEnv = { ...env };
  const calls = [];
  const fakeChild = { mocked: true };

  const child = launchTestApi({
    env,
    spawnProcess: (...args) => {
      calls.push(args);
      return fakeChild;
    },
  });

  assert.equal(child, fakeChild);
  assert.equal(calls.length, 1);
  const [command, args, options] = calls[0];
  assert.equal(command, process.execPath);
  assert.deepEqual(args, ['src/server.js']);
  assert.match(options.cwd, /server[\\/]?$/);
  assert.equal(options.env.MONGODB_URI, testUri);
  assert.equal(options.env.MONGODB_TEST_URI, undefined);
  assert.equal(options.env.HOST, TEST_API_HOST);
  assert.equal(options.env.PORT, TEST_API_PORT);
  assert.equal(options.shell, false);
  assert.deepEqual(env, originalEnv);
});
