import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { initializeFirestore } from 'firebase-admin/firestore';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';

export function getFirebaseAdminApp() {
  const existing = getApps().find((candidate) => candidate.name === '[DEFAULT]');
  if (existing) return existing;

  const emulatorHost = process.env.FIRESTORE_EMULATOR_HOST;
  if (env.isTest) {
    if (!emulatorHost) {
      throw new ApiError(500, 'EMULATOR_REQUIRED', 'Tests must run against FIRESTORE_EMULATOR_HOST, never production Firebase.');
    }
    return initializeApp({ projectId: env.FIREBASE_PROJECT_ID || 'demo-saferoad-test' });
  }

  if (emulatorHost && String(env.FIREBASE_PROJECT_ID || '').startsWith('demo-')) {
    return initializeApp({ projectId: env.FIREBASE_PROJECT_ID });
  }

  if (!env.FIREBASE_PROJECT_ID || !env.FIREBASE_CLIENT_EMAIL || !env.FIREBASE_PRIVATE_KEY) {
    throw new ApiError(503, 'FIREBASE_NOT_CONFIGURED', 'Firebase sign-in is not ready. Add the Firebase Admin settings to the server environment.');
  }

  return initializeApp({
    credential: cert({
      projectId: env.FIREBASE_PROJECT_ID,
      clientEmail: env.FIREBASE_CLIENT_EMAIL,
      privateKey: env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n')
    })
  });
}

export function getFirebaseAdminAuth() {
  return getAuth(getFirebaseAdminApp());
}

let firestore;
export function getFirebaseFirestore() {
  if (firestore) return firestore;
  if (env.isTest && !process.env.FIRESTORE_EMULATOR_HOST) {
    throw new ApiError(500, 'EMULATOR_REQUIRED', 'Tests must run against FIRESTORE_EMULATOR_HOST, never production Firebase.');
  }
  // Avoid starting the gRPC stack on a cold function for ordinary reads.
  firestore = initializeFirestore(getFirebaseAdminApp(), process.env.FIRESTORE_EMULATOR_HOST ? {} : { preferRest: true });
  return firestore;
}
