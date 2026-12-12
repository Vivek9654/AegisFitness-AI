import { assertTestDatabaseConfig, connectTestDatabase, disconnectTestDatabase } from './testDatabase.js';

export const PHASE6_TEST_DATABASE_NAME = 'aegisfit_phase6_test';

export function assertPhase6TestDatabaseConfig(options = {}) {
  return assertTestDatabaseConfig({ ...options, expectedDatabaseName: PHASE6_TEST_DATABASE_NAME });
}

export function connectPhase6TestDatabase(options = {}) {
  return connectTestDatabase({ ...options, expectedDatabaseName: PHASE6_TEST_DATABASE_NAME });
}

export const disconnectPhase6TestDatabase = disconnectTestDatabase;
