import mongoose from 'mongoose';
import { registerModel } from './registerModel.js';

const driverMetaSchema = new mongoose.Schema(
  {
    licenseNumber: { type: String, trim: true, maxlength: 40 },
    licenseExpiry: { type: Date }
  },
  { _id: false }
);

const passkeySchema = new mongoose.Schema(
  {
    credentialId: { type: String, required: true, maxlength: 256 },
    publicKey: { type: String, required: true, maxlength: 2048 },
    counter: { type: Number, min: 0, default: 0 },
    transports: [{ type: String, maxlength: 30 }],
    deviceType: { type: String, enum: ['singleDevice', 'multiDevice'], default: 'singleDevice' },
    backedUp: { type: Boolean, default: false },
    name: { type: String, trim: true, maxlength: 60, default: 'My phone' },
    createdAt: { type: Date, default: Date.now }
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      minlength: 2,
      maxlength: 80
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      trim: true,
      lowercase: true,
      match: [/^\S+@\S+\.\S+$/, 'Please provide a valid email address']
    },
    passwordHash: {
      type: String,
      select: false
    },
    firebaseUid: { type: String, trim: true, sparse: true, unique: true },
    role: {
      type: String,
      enum: ['parent', 'student', 'driver', 'manager', 'admin'],
      default: 'parent',
      required: true
    },
    phone: {
      type: String,
      trim: true,
      maxlength: 30
    },
    avatarUrl: {
      type: String,
      trim: true,
      default: ''
    },
    isActive: {
      type: Boolean,
      default: true
    },
    approvalStatus: {
      type: String,
      enum: ['pending', 'approved', 'rejected', 'suspended'],
      default: 'approved',
      index: true
    },
    accountType: { type: String, enum: ['school_parent', 'school_driver', 'college_student'], default: null },
    childName: { type: String, trim: true, maxlength: 100 },
    childClass: { type: String, trim: true, maxlength: 20 },
    registrationStudentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', default: null },
    registrationStudentCode: { type: String, trim: true, uppercase: true, default: '' },
    relationshipToStudent: { type: String, trim: true, maxlength: 40, default: '' },
    consentAt: { type: Date, default: null },
    consentVersion: { type: String, maxlength: 40, default: '' },
    passkeys: { type: [passkeySchema], default: [], select: false },
    approvalReviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    approvalReviewedAt: { type: Date, default: null },
    driverMeta: {
      type: driverMetaSchema,
      default: undefined
    },
    resetTokenHash: {
      type: String,
      select: false
    },
    resetTokenExpiresAt: {
      type: Date,
      select: false
    }
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.passwordHash;
        delete ret.resetTokenHash;
        delete ret.resetTokenExpiresAt;
        delete ret.__v;
        return ret;
      }
    }
  }
);

userSchema.index({ email: 1 }, { unique: true });
userSchema.index({ role: 1, isActive: 1 });

export const User = registerModel('User', userSchema, 'users', {
  registrationStudentId: { collection: 'students' },
  approvalReviewedBy: { collection: 'users' }
});
