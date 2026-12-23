import mongoose from 'mongoose';
import { createFirestoreModel } from '../services/firestore-model.js';

export function registerModel(name, schema, collectionName, relations = {}) {
  const mongooseModel = mongoose.models[name] || mongoose.model(name, schema);
  return createFirestoreModel(mongooseModel, collectionName, relations);
}
