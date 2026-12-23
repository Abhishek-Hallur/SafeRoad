import mongoose from 'mongoose';
import { env } from './env.js';
import { getFirebaseFirestore } from '../services/firebase-admin.js';
import { logger } from './logger.js';

let firestoreReady = false;

export async function connectDb(uri) {
  if (env.DATABASE_PROVIDER === 'firestore' && !env.isTest) {
    // The first real request establishes the connection. Only the health
    // endpoint needs an extra round trip to verify connectivity.
    getFirebaseFirestore();
    firestoreReady = true;
    logger.info({ project: env.FIREBASE_PROJECT_ID }, 'Firestore client initialized');
    return;
  }
  mongoose.set('strictQuery', true);
  await mongoose.connect(uri);
  logger.info({ db: mongoose.connection.name }, 'MongoDB connected');
}

export async function disconnectDb() {
  if (env.DATABASE_PROVIDER === 'firestore' && !env.isTest) {
    firestoreReady = false;
    return;
  }
  await mongoose.disconnect();
  logger.info('MongoDB disconnected');
}

export async function isDatabaseConnected() {
  if (env.DATABASE_PROVIDER === 'firestore' && !env.isTest) {
    if (!firestoreReady) return false;
    try {
      await getFirebaseFirestore().listCollections();
      return true;
    } catch {
      return false;
    }
  }
  return mongoose.connection.readyState === 1;
}
