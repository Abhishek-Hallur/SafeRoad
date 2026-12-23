import { env } from './env.js';
import { getFirebaseFirestore } from '../services/firebase-admin.js';
import { logger } from './logger.js';

let firestoreReady = false;

export async function connectDb() {
  // The first real request establishes the connection. Only the health
  // endpoint needs an extra round trip to verify connectivity.
  getFirebaseFirestore();
  firestoreReady = true;
  logger.info({ project: env.FIREBASE_PROJECT_ID }, 'Firestore client initialized');
}

export async function disconnectDb() {
  firestoreReady = false;
}

export async function isDatabaseConnected() {
  if (!firestoreReady) return false;
  try {
    await getFirebaseFirestore().listCollections();
    return true;
  } catch {
    return false;
  }
}
