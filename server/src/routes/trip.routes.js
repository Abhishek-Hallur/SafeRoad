import { Router } from 'express';
import * as tripController from '../controllers/trip.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { requireRoles } from '../middleware/rbac.js';
import { validate } from '../middleware/validate.js';
import { idParamSchema } from '../validators/common.validator.js';
import {
  checkinParamsSchema,
  completeTripSchema,
  createTripSchema,
  delayTripSchema,
  tripLocationSchema,
  tripListQuerySchema,
  startTripSchema,
  tripStudentSchema,
  updateCheckinSchema
} from '../validators/trip.validator.js';

const router = Router();

router.use(requireAuth);

router.get(
  '/',
  requireRoles('driver', 'manager', 'admin'),
  validate({ query: tripListQuerySchema }),
  tripController.list
);
router.post(
  '/',
  requireRoles('manager', 'admin'),
  validate({ body: createTripSchema }),
  tripController.create
);
router.get(
  '/:id/eligible-students',
  requireRoles('driver', 'manager', 'admin'),
  validate({ params: idParamSchema }),
  tripController.eligibleStudents
);
router.post(
  '/:id/students',
  requireRoles('driver', 'manager', 'admin'),
  validate({ params: idParamSchema, body: tripStudentSchema }),
  tripController.addStudent
);
router.delete(
  '/:id/students/:studentId',
  requireRoles('driver', 'manager', 'admin'),
  validate({ params: checkinParamsSchema }),
  tripController.removeStudent
);
router.get('/:id', validate({ params: idParamSchema }), tripController.getOne);
router.post(
  '/:id/start',
  requireRoles('driver', 'manager', 'admin'),
  validate({ params: idParamSchema, body: startTripSchema }),
  tripController.start
);
router.post(
  '/:id/complete',
  requireRoles('driver', 'manager', 'admin'),
  validate({ params: idParamSchema, body: completeTripSchema }),
  tripController.complete
);
router.patch(
  '/:id/location',
  requireRoles('driver', 'manager', 'admin'),
  validate({ params: idParamSchema, body: tripLocationSchema }),
  tripController.updateLocation
);
router.patch(
  '/:id/delay',
  requireRoles('driver', 'manager', 'admin'),
  validate({ params: idParamSchema, body: delayTripSchema }),
  tripController.flagDelay
);
router.patch(
  '/:id/checkins/:studentId',
  requireRoles('driver', 'manager', 'admin'),
  validate({ params: checkinParamsSchema, body: updateCheckinSchema }),
  tripController.updateCheckin
);

export default router;
