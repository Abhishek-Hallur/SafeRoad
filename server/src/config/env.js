import dotenv from 'dotenv';
import { createHmac } from 'node:crypto';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_PROVIDER: z.enum(['mongodb', 'firestore']).default('mongodb'),
  PORT: z.coerce.number().int().positive().default(5000),
  MONGO_URI: z.string().trim().min(1).optional(),
  MONGODB_URI: z.string().trim().min(1).optional(),
  CLIENT_URL: z.string().url('CLIENT_URL must be a valid URL').default('http://localhost:5173'),
  JWT_ACCESS_SECRET: z.string().min(16).optional(),
  JWT_REFRESH_SECRET: z.string().min(16).optional(),
  JWT_SECRET: z.string().min(16).optional(),
  FIREBASE_PROJECT_ID: z.string().trim().min(1).optional(),
  FIREBASE_CLIENT_EMAIL: z.string().trim().email().optional(),
  FIREBASE_PRIVATE_KEY: z.string().trim().min(1).optional(),
  FIREBASE_STORAGE_BUCKET: z.string().trim().min(1).optional(),
  BLOB_READ_WRITE_TOKEN: z.string().trim().min(1).optional(),
  WEBAUTHN_RP_ID: z.string().trim().min(1).optional(),
  ADMIN_EMAILS: z.string().default('').transform((value) =>
    value.split(',').map((email) => email.trim().toLowerCase()).filter(Boolean)
  ),
  ACCESS_TOKEN_TTL: z.string().default('15m'),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(7),
  COOKIE_SECURE: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true')
}).superRefine((values, ctx) => {
  const firebaseValues = [values.FIREBASE_PROJECT_ID, values.FIREBASE_CLIENT_EMAIL, values.FIREBASE_PRIVATE_KEY];
  if (firebaseValues.some(Boolean) && !firebaseValues.every(Boolean)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['FIREBASE_PROJECT_ID'], message: 'Set all Firebase Admin credentials together' });
  }
  if (values.DATABASE_PROVIDER === 'mongodb' && !values.MONGO_URI && !values.MONGODB_URI) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['MONGO_URI'], message: 'MONGO_URI is required' });
  }
  if (values.DATABASE_PROVIDER === 'firestore' && !firebaseValues.every(Boolean)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['FIREBASE_PROJECT_ID'], message: 'Firestore needs the Firebase Admin settings' });
  }
  if (!values.JWT_ACCESS_SECRET && !values.JWT_SECRET) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['JWT_ACCESS_SECRET'], message: 'JWT_ACCESS_SECRET is required' });
  }
  if (!values.JWT_REFRESH_SECRET && !values.JWT_SECRET) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['JWT_REFRESH_SECRET'], message: 'JWT_REFRESH_SECRET is required' });
  }
}).transform((values) => ({
  ...values,
  MONGO_URI: values.MONGO_URI || values.MONGODB_URI || '',
  JWT_ACCESS_SECRET: values.JWT_ACCESS_SECRET || values.JWT_SECRET,
  // Keep older deployments working while deriving a separate key for refresh tokens.
  JWT_REFRESH_SECRET: values.JWT_REFRESH_SECRET || createHmac('sha256', values.JWT_SECRET || '')
    .update('SafeRoad refresh token signing key')
    .digest('hex')
}));

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = {
  ...parsed.data,
  isProd: parsed.data.NODE_ENV === 'production',
  isTest: parsed.data.NODE_ENV === 'test',
  cookieSecure: parsed.data.NODE_ENV === 'production' ? true : Boolean(parsed.data.COOKIE_SECURE)
};
