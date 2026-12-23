import { afterAll, beforeAll, beforeEach, expect } from 'vitest';

process.env.NODE_ENV = 'test';
process.env.DATABASE_PROVIDER = 'firestore';
process.env.FIREBASE_PROJECT_ID = 'demo-saferoad-test';
// Strip production credentials so tests can never touch real Firebase.
delete process.env.FIREBASE_CLIENT_EMAIL;
delete process.env.FIREBASE_PRIVATE_KEY;
process.env.JWT_ACCESS_SECRET = 'test_access_secret_key_for_vitest_12345';
process.env.JWT_REFRESH_SECRET = 'test_refresh_secret_key_for_vitest_12345';
process.env.CLIENT_URL = 'http://localhost:5173';

const UNIT_TEST_FILES = ['firestore-model.test.js', 'trip-query.test.js'];

function isUnitTest() {
  const testPath = expect.getState().testPath || '';
  return UNIT_TEST_FILES.some((name) => testPath.endsWith(name));
}

async function clearFirestoreEmulator() {
  const host = process.env.FIRESTORE_EMULATOR_HOST;
  const projectId = process.env.FIREBASE_PROJECT_ID;
  const response = await fetch(
    `http://${host}/emulator/v1/projects/${projectId}/databases/(default)/documents`,
    { method: 'DELETE' }
  );
  if (!response.ok) {
    throw new Error(`Failed to clear Firestore emulator (${response.status})`);
  }
}

beforeAll(async () => {
  if (isUnitTest()) return;
  if (!process.env.FIRESTORE_EMULATOR_HOST) {
    throw new Error(
      'FIRESTORE_EMULATOR_HOST is not set. Run integration tests with "npm test" so Firebase Firestore Emulator Suite starts automatically.'
    );
  }
  const { connectDb } = await import('../src/config/db.js');
  await connectDb();
}, 60000);

beforeEach(async () => {
  if (isUnitTest()) return;
  await clearFirestoreEmulator();
});

afterAll(async () => {
  if (isUnitTest()) return;
  const { disconnectDb } = await import('../src/config/db.js');
  await disconnectDb();
});
