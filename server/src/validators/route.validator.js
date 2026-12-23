import { z } from 'zod';
import { baseListQuerySchema } from './common.validator.js';

export const stopSchema = z.object({
  _id: z.string().optional(),
  name: z.string().trim().min(2, 'Stop name is required').max(100),
  address: z.string().trim().max(160).optional().default(''),
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  order: z.coerce.number().int().min(1).max(100),
  scheduledOffsetMinutes: z.coerce.number().int().min(0).max(300),
  stopType: z.enum(['pickup', 'dropoff', 'both']).default('both')
});

export const routeListQuerySchema = baseListQuerySchema.extend({
  direction: z.enum(['morning_pickup', 'afternoon_dropoff']).optional(),
  isActive: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true'))
});

export const createRouteSchema = z.object({
  name: z.string().trim().min(2, 'Route name is required').max(100),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .min(2)
    .max(24)
    .regex(/^[A-Z0-9-]+$/, 'Route code must use uppercase letters, numbers, and hyphens'),
  description: z.string().trim().max(400).optional().default(''),
  direction: z.enum(['morning_pickup', 'afternoon_dropoff']),
  estimatedDurationMinutes: z.coerce.number().int().min(5).max(300),
  isActive: z.boolean().optional().default(true),
  stops: z
    .array(stopSchema)
    .min(2, 'At least 2 stops are required')
    .max(30, 'Maximum 30 stops allowed')
});

export const updateRouteSchema = createRouteSchema.extend({
  description: createRouteSchema.shape.description.removeDefault(),
  isActive: createRouteSchema.shape.isActive.removeDefault()
}).partial();
