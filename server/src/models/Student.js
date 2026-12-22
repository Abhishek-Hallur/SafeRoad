import mongoose from 'mongoose';
import { registerModel } from './registerModel.js';

const emergencyContactSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    phone: { type: String, required: true, trim: true, maxlength: 30 },
    relation: { type: String, required: true, trim: true, maxlength: 40 }
  },
  { _id: false }
);

const studentLocationSchema = new mongoose.Schema(
  {
    lat: { type: Number, required: true, min: -90, max: 90 },
    lng: { type: Number, required: true, min: -180, max: 180 },
    address: { type: String, trim: true, maxlength: 200 }
  },
  { _id: false }
);

const studentSchema = new mongoose.Schema(
  {
    fullName: {
      type: String,
      required: [true, 'Student full name is required'],
      trim: true,
      minlength: 2,
      maxlength: 100
    },
    studentCode: {
      type: String,
      required: [true, 'Student code is required'],
      trim: true,
      uppercase: true
    },
    studentEmail: {
      type: String,
      trim: true,
      lowercase: true,
      maxlength: 254,
      default: ''
    },
    searchPrefixes: {
      type: [String],
      default: [],
      select: false
    },
    guardianMobile: {
      type: String,
      required: [true, 'Guardian mobile number is required'],
      trim: true,
      maxlength: 30
    },
    grade: {
      type: String,
      trim: true,
      maxlength: 20
    },
    parentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    linkedAccountIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    routeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Route',
      default: null
    },
    pickupStopId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null
    },
    dropoffStopId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null
    },
    pickupLocation: { type: studentLocationSchema, default: null },
    dropoffLocation: { type: studentLocationSchema, default: null },
    emergencyContact: {
      type: emergencyContactSchema,
      default: undefined
    },
    isActive: {
      type: Boolean,
      default: true
    }
  },
  {
    timestamps: true
  }
);

studentSchema.index({ studentCode: 1 }, { unique: true });
studentSchema.index({ parentId: 1 });
studentSchema.index({ routeId: 1 });
studentSchema.index({ searchPrefixes: 1 });

export const Student = registerModel('Student', studentSchema, 'students', {
  parentId: { collection: 'users' },
  routeId: { collection: 'routes' }
});
