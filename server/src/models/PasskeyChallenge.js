import mongoose from 'mongoose';
import { registerModel } from './registerModel.js';

const passkeyChallengeSchema = new mongoose.Schema({
  tokenId: { type: String, required: true, trim: true },
  userId: { type: mongoose.Schema.Types.ObjectId, required: true, ref: 'User' },
  purpose: { type: String, required: true, enum: ['registration', 'authentication', 'trip_start', 'trip_complete'] },
  expiresAt: { type: Date, required: true },
  consumedAt: { type: Date, default: null }
}, { timestamps: true });

passkeyChallengeSchema.index({ tokenId: 1 }, { unique: true });
passkeyChallengeSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const PasskeyChallenge = registerModel('PasskeyChallenge', passkeyChallengeSchema, 'passkeyChallenges', {
  userId: { collection: 'users' }
});
