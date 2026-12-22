import { z } from 'zod';
import { baseListQuerySchema, objectIdSchema } from './common.validator.js';

export const tripListQuerySchema = baseListQuerySchema.extend({
  status: z.enum(['scheduled', 'in_progress', 'delayed', 'completed', 'cancelled']).optional(),
  busId: objectIdSchema.optional(),
  driverId: objectIdSchema.optional()
});

export const createTripSchema = z.object({
  busId: objectIdSchema,
  routeId: objectIdSchema,
  driverId: objectIdSchema.optional(),
  scheduledStartAt: z.coerce.date().optional()
});

export const startTripSchema = z.object({
  busNumber: z.string().trim().min(2).max(24).optional(),
  challengeToken: z.string().min(20).max(2000).optional(),
  credential: z.record(z.unknown()).optional()
});

export const completeTripSchema = z.object({
  challengeToken: z.string().min(20).max(2000).optional(),
  credential: z.record(z.unknown()).optional()
});

export const tripLocationSchema = z.object({
  lat: z.coerce.number().finite().min(-90).max(90),
  lng: z.coerce.number().finite().min(-180).max(180),
  speedKmh: z.coerce.number().finite().min(0).max(140).nullable().optional().default(null),
  heading: z.coerce.number().finite().min(0).max(360).optional().nullable()
});

export const delayTripSchema = z.object({
  delayMinutes: z.coerce.number().int().min(1).max(240),
  delayReason: z.string().trim().min(3).max(240)
});

export const checkinParamsSchema = z.object({
  id: objectIdSchema,
  studentId: objectIdSchema
});

export const updateCheckinSchema = z.object({
  status: z.enum(['pending', 'checked_in', 'picked_up', 'dropped_off', 'absent'])
});

export const tripStudentSchema = z.object({ studentId: objectIdSchema });
