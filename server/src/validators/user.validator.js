import { z } from 'zod';
import { strongPasswordSchema } from './auth.validator.js';
import { baseListQuerySchema } from './common.validator.js';

export const userListQuerySchema = baseListQuerySchema.extend({
  view: z.enum(['picker']).optional(),
  role: z.enum(['parent', 'student', 'driver', 'manager', 'admin']).optional(),
  approvalStatus: z.enum(['pending', 'approved', 'rejected', 'suspended']).optional(),
  isActive: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true'))
});

const driverMetaSchema = z
  .object({
    licenseNumber: z.string().trim().max(40).optional(),
    licenseExpiry: z.union([z.coerce.date(), z.literal(''), z.null()]).optional()
  })
  .optional();

export const createUserSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().toLowerCase(),
  password: strongPasswordSchema,
  role: z.enum(['parent', 'student', 'driver', 'manager', 'admin']),
  phone: z.string().trim().max(30).optional().default(''),
  isActive: z.boolean().optional().default(true),
  driverMeta: driverMetaSchema
});

export const updateUserSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  role: z.enum(['parent', 'student', 'driver', 'manager', 'admin']).optional(),
  phone: z.string().trim().max(30).optional(),
  isActive: z.boolean().optional(),
  driverMeta: driverMetaSchema
});

export const accountApprovalSchema = z.object({
  studentCode: z.string().trim().toUpperCase().min(2).max(24).optional(),
  status: z.enum(['pending', 'approved', 'rejected', 'suspended'])
});

export const accountApprovalQuerySchema = z.object({
  status: z.enum(['pending', 'approved', 'rejected', 'suspended']).optional().default('pending')
});

export const updateSettingsSchema = z.object({
  schoolName: z.string().trim().min(2).max(120).optional(),
  supportEmail: z.string().trim().email().or(z.literal('')).optional(),
  supportPhone: z.string().trim().max(30).optional(),
  delayAlertThresholdMinutes: z.coerce.number().int().min(1).max(120).optional(),
});
