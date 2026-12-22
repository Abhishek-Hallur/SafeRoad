import { z } from 'zod';
import { formatIndianMobile } from '../utils/indianPhone.js';

export const strongPasswordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(72, 'Password must be under 72 characters')
  .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
  .regex(/[a-z]/, 'Password must contain at least one lowercase letter')
  .regex(/[0-9]/, 'Password must contain at least one number');

export const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
  email: z.string().trim().email('Please provide a valid email address').toLowerCase(),
  phone: z.string().trim().max(30).transform(formatIndianMobile).refine(Boolean, 'Enter a valid 10-digit Indian mobile number'),
  applicantType: z.enum(['school_parent', 'school_driver']),
  studentCode: z.string().trim().toUpperCase().min(2).max(24).optional(),
  childName: z.string().trim().min(2).max(100).optional(),
  childClass: z.string().trim().min(1).max(20).optional(),
  licenseNumber: z.string().trim().toUpperCase().min(5).max(40).regex(/^[A-Z0-9 -]+$/).optional(),
  relationshipToStudent: z.string().trim().max(40).optional().default(''),
  consent: z.literal(true, { errorMap: () => ({ message: 'Consent is required to submit this registration' }) })
}).superRefine((data, ctx) => {
  if (data.applicantType === 'school_driver') {
    if (!data.licenseNumber) ctx.addIssue({ code: 'custom', path: ['licenseNumber'], message: 'Enter your driving licence number' });
    return;
  }
  if (!data.studentCode) {
    if (!data.childName) ctx.addIssue({ code: 'custom', path: ['childName'], message: 'Enter your child’s name' });
    if (!data.childClass) ctx.addIssue({ code: 'custom', path: ['childClass'], message: 'Enter your child’s class' });
  }
});

export const loginSchema = z.object({
  email: z.string().trim().email('Valid email is required').toLowerCase(),
  password: z.string().min(1, 'Password is required')
});

export const updateProfileSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  phone: z.string().trim().max(30).optional()
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: strongPasswordSchema
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Valid email is required').toLowerCase()
});

export const resetPasswordSchema = z.object({
  token: z.string().min(10, 'Reset token is required'),
  newPassword: strongPasswordSchema
});
