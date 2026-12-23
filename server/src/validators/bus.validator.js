import { z } from 'zod';
import { baseListQuerySchema, objectIdSchema } from './common.validator.js';

export const busListQuerySchema = baseListQuerySchema.extend({
  status: z.enum(['active', 'maintenance', 'inactive']).optional()
});

const optionalId = z
  .union([objectIdSchema, z.literal(''), z.null()])
  .optional()
  .transform((v) => (v === '' ? null : v));

export const createBusSchema = z.object({
  busNumber: z
    .string()
    .trim()
    .toUpperCase()
    .min(2)
    .max(20)
    .regex(/^[A-Z0-9-]+$/, 'Bus number must contain only letters, numbers, and hyphens'),
  plateNumber: z.string().trim().toUpperCase().min(3).max(20),
  capacity: z.coerce.number().int().min(5).max(100),
  status: z.enum(['active', 'maintenance', 'inactive']).default('active'),
  driverId: optionalId,
  assignedRouteId: optionalId
});

export const updateBusSchema = createBusSchema.extend({
  status: createBusSchema.shape.status.removeDefault()
}).partial();
