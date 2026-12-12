import test from 'node:test';
import assert from 'node:assert/strict';
import { assertPhase6TestDatabaseConfig, PHASE6_TEST_DATABASE_NAME } from './helpers/phase6TestDatabase.js';
import { assertTestDatabaseConfig, connectTestDatabase } from './helpers/testDatabase.js';

const testUri = 'mongodb://synthetic-user:synthetic-password@127.0.0.1:27017/aegisfit_phase6_test';

test('test database guard requires explicit test URI and the exact database name', () => {
  assert.throws(() => assertPhase6TestDatabaseConfig({ testUri: '', productionUri: '' }), /MONGODB_TEST_URI is required/);
  assert.throws(() => assertPhase6TestDatabaseConfig({ testUri: 'mongodb://127.0.0.1:27017/other', productionUri: '' }), /must target database/);
  assert.equal(assertPhase6TestDatabaseConfig({ testUri, productionUri: '' }).databaseName, PHASE6_TEST_DATABASE_NAME);
});

test('test database guard rejects the production URI and a production database with the same name', () => {
  assert.throws(() => assertPhase6TestDatabaseConfig({ testUri, productionUri: testUri }), /distinct from MONGODB_URI/);
  assert.throws(() => assertPhase6TestDatabaseConfig({
    testUri,
    productionUri: 'mongodb://other-user:other-password@db.example.invalid/aegisfit_phase6_test',
  }), /distinct from MONGODB_URI/);
});

test('shared guard rejects unsafe configurations before invoking the connector', async () => {
  const attempts = [];
  const tryConnect = async (testUri, expectedDatabaseName = 'aegisfit_phase7_test') => connectTestDatabase({
    testUri,
    expectedDatabaseName,
    connect: async (uri) => { attempts.push(uri); },
    connectedDatabaseName: () => expectedDatabaseName,
    disconnect: async () => {},
  });

  const rejectedUris = [
    '',
    'this is not a URI',
    'https://user:secret@example.test/aegisfit_phase7_test',
    'mongodb:///aegisfit_phase7_test',
    'mongodb://user:secret@localhost:27017',
    'mongodb://user:secret@localhost:27017/',
    'mongodb://user:secret@localhost:27017/aegisfit_phase7_test/extra',
    'mongodb://user:secret@localhost:27017/aegisfit_phase7_test/',
    'mongodb://user:secret@localhost:27017/aegisfit_phase7_test%2Fextra',
    'mongodb://user:secret@localhost:27017/aegisfit_phase7_test#fragment',
    'mongodb://user:secret@localhost:27017/aegisfit_ai',
    'mongodb://user:secret@localhost:27017/aegisfit_phase8_test',
  ];
  for (const uri of rejectedUris) {
    await assert.rejects(tryConnect(uri), (error) => {
      assert.doesNotMatch(error.message, /secret|synthetic-user|localhost/i);
      return true;
    });
  }
  assert.equal(attempts.length, 0);
});

test('shared guard accepts the expected isolated database without opening a real connection', async () => {
  const uri = 'mongodb://synthetic-user:synthetic-password@127.0.0.1:27017/aegisfit_phase8_test';
  let attempts = 0;
  const config = assertTestDatabaseConfig({ testUri: uri, expectedDatabaseName: 'aegisfit_phase8_test' });
  assert.equal(config.databaseName, 'aegisfit_phase8_test');
  assert.equal(config.uri, uri);

  await connectTestDatabase({
    testUri: uri,
    expectedDatabaseName: 'aegisfit_phase8_test',
    connect: async () => { attempts += 1; },
    connectedDatabaseName: () => 'aegisfit_phase8_test',
    disconnect: async () => {},
  });
  assert.equal(attempts, 1);
});

test('test guard never falls back to an application URI', async () => {
  const attempts = [];
  const originalTestUri = process.env.MONGODB_TEST_URI;
  const originalApplicationUri = process.env.MONGODB_URI;
  try {
    delete process.env.MONGODB_TEST_URI;
    process.env.MONGODB_URI = 'mongodb://application-user:application-password@localhost:27017/aegisfit_ai';
    await assert.rejects(connectTestDatabase({
      expectedDatabaseName: 'aegisfit_phase9_test',
      connect: async (uri) => { attempts.push(uri); },
      connectedDatabaseName: () => undefined,
      disconnect: async () => {},
    }), /MONGODB_TEST_URI is required/);
    assert.deepEqual(attempts, []);
  } finally {
    if (originalTestUri === undefined) delete process.env.MONGODB_TEST_URI;
    else process.env.MONGODB_TEST_URI = originalTestUri;
    if (originalApplicationUri === undefined) delete process.env.MONGODB_URI;
    else process.env.MONGODB_URI = originalApplicationUri;
  }
});
