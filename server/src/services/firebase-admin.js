import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { initializeFirestore } from 'firebase-admin/firestore';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';

export function getFirebaseAdminApp() {
  if (!env.FIREBASE_PROJECT_ID || !env.FIREBASE_CLIENT_EMAIL || !env.FIREBASE_PRIVATE_KEY) {
    throw new ApiError(503, 'FIREBASE_NOT_CONFIGURED', 'Firebase sign-in is not ready. Add the Firebase Admin settings to the server environment.');
  }

  return getApps().find((candidate) => candidate.name === '[DEFAULT]') || initializeApp({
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
  // Avoid starting the gRPC stack on a cold function for ordinary reads.
  return firestore ??= initializeFirestore(getFirebaseAdminApp(), { preferRest: true });
}
