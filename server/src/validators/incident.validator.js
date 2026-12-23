import { z } from 'zod';
import { baseListQuerySchema, objectIdSchema } from './common.validator.js';

const optionalId = z
  .union([objectIdSchema, z.literal(''), z.null()])
  .optional()
  .transform((v) => (v === '' ? null : v));

const incidentCategoryEnum = z.enum([
  'delay',
  'mechanical',
  'breakdown',
  'traffic',
  'medical',
  'safety',
  'behavior',
  'other'
]);

export const incidentListQuerySchema = baseListQuerySchema.extend({
  status: z.enum(['open', 'investigating', 'resolved']).optional(),
  severity: z.enum(['low', 'medium', 'high', 'critical']).optional(),
  category: incidentCategoryEnum.optional()
});

export const createIncidentSchema = z.object({
  title: z.string().trim().min(3).max(120),
  description: z.string().trim().min(5).max(1000),
  severity: z.enum(['low', 'medium', 'high', 'critical']),
  category: incidentCategoryEnum,
  busId: optionalId,
  tripId: optionalId,
  locationLabel: z.string().trim().max(120).optional().default('')
});

export const updateIncidentStatusSchema = z.object({
  status: z.enum(['open', 'investigating', 'resolved']),
  resolutionNotes: z.string().trim().max(500).optional().default('')
});

export const notificationListQuerySchema = baseListQuerySchema.extend({
  view: z.enum(['unread-count']).optional(),
  isRead: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
  type: z
    .enum([
      'trip_started',
      'bus_arriving',
      'trip_delayed',
      'student_checked_in',
      'student_pickup',
      'student_dropoff',
      'incident_alert',
      'account_status',
      'system'
    ])
    .optional()
});
