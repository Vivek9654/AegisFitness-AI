import mongoose from 'mongoose';

const APPLICATION_DATABASE_NAME = 'aegisfit_ai';

function parseMongoUri(uri) {
  if (typeof uri !== 'string' || !uri.trim()) {
    throw new Error('MONGODB_TEST_URI is required for database integration tests.');
  }

  let parsed;
  try {
    parsed = new URL(uri.trim());
  } catch {
    throw new Error('MONGODB_TEST_URI is invalid; refusing to connect.');
  }
  if (!['mongodb:', 'mongodb+srv:'].includes(parsed.protocol)) {
    throw new Error('MONGODB_TEST_URI must use a MongoDB URI; refusing to connect.');
  }
  if (!parsed.hostname || parsed.hash) {
    throw new Error('MONGODB_TEST_URI has an invalid host or URI fragment; refusing to connect.');
  }

  let databaseName;
  try {
    const encodedPath = parsed.pathname.startsWith('/') ? parsed.pathname.slice(1) : parsed.pathname;
    if (!encodedPath || encodedPath.includes('/')) {
      throw new Error('invalid database path');
    }
    databaseName = decodeURIComponent(encodedPath);
    if (!databaseName || databaseName.includes('/')) {
      throw new Error('invalid database name');
    }
  } catch {
    throw new Error('MONGODB_TEST_URI has an invalid database name; refusing to connect.');
  }
  return { uri: uri.trim(), databaseName };
}

/** Validate the explicit test URI without loading or falling back to application configuration. */
export function assertTestDatabaseConfig({
  testUri = process.env.MONGODB_TEST_URI,
  productionUri = process.env.MONGODB_URI,
  expectedDatabaseName,
} = {}) {
  if (typeof expectedDatabaseName !== 'string' || !/^aegisfit_phase(?:6|7|8|9|10|11)_test$/.test(expectedDatabaseName)) {
    throw new Error('An approved exact test database name is required; refusing to connect.');
  }

  const test = parseMongoUri(testUri);
  if (test.databaseName === APPLICATION_DATABASE_NAME) {
    throw new Error('MONGODB_TEST_URI cannot target the application database; refusing to connect.');
  }
  if (productionUri) {
    const production = parseMongoUri(productionUri);
    if (production.uri === test.uri || production.databaseName === test.databaseName) {
      throw new Error('The test database must be distinct from MONGODB_URI; refusing to connect.');
    }
  }
  if (test.databaseName !== expectedDatabaseName) {
    throw new Error(`MONGODB_TEST_URI must target database ${expectedDatabaseName}; refusing to connect.`);
  }
  return test;
}

/** Validate before invoking the injected connector; URI credentials never enter diagnostics. */
export async function connectTestDatabase({
  expectedDatabaseName,
  testUri,
  connect = (uri, options) => mongoose.connect(uri, options),
  connectedDatabaseName = () => mongoose.connection.db?.databaseName,
  disconnect = () => mongoose.disconnect(),
} = {}) {
  const { uri, databaseName } = assertTestDatabaseConfig({ testUri, expectedDatabaseName });
  try {
    await connect(uri, { serverSelectionTimeoutMS: 5000, appName: 'AegisFit-IntegrationTests' });
  } catch {
    await Promise.resolve(disconnect()).catch(() => {});
    throw new Error('The isolated integration test database could not be reached; connection details were redacted.');
  }

  if (connectedDatabaseName() !== databaseName) {
    await disconnect();
    throw new Error('Connected database identity did not match the guarded test database; disconnected.');
  }
  return mongoose.connection;
}

export async function disconnectTestDatabase() {
  if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
}

export const APPLICATION_TEST_DATABASE_NAME = APPLICATION_DATABASE_NAME;
