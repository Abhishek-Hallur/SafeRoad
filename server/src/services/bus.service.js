import { Bus } from '../models/Bus.js';
import { Route } from '../models/Route.js';
import { User } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { buildPaginationMeta, parsePagination } from '../utils/pagination.js';
import { listActiveStudentsForAccount } from './student-access.service.js';
import { env } from '../config/env.js';
import { deleteStoredImage, saveUploadedImage } from './file-storage.service.js';

async function validateBusAssignments({ driverId, assignedRouteId }) {
  if (driverId) {
    const driver = await User.findById(driverId).select('_id role isActive approvalStatus').lean();
    if (!driver || driver.role !== 'driver' || !driver.isActive || (driver.approvalStatus && driver.approvalStatus !== 'approved')) {
      throw new ApiError(400, 'INVALID_DRIVER', 'Assigned user must be an active driver', {
        driverId: ['Select an active driver account']
      });
    }
  }
  if (assignedRouteId) {
    const route = await Route.findById(assignedRouteId).select('_id').lean();
    if (!route) {
      throw new ApiError(400, 'INVALID_ROUTE', 'Assigned route does not exist', {
        assignedRouteId: ['Select a valid route']
      });
    }
  }
}

export async function listBuses(user, query) {
  const { page, limit, skip } = parsePagination(query);
  const filter = {};
  let parentRouteIds = null;

  if (['parent', 'student'].includes(user.role)) {
    const students = await listActiveStudentsForAccount(user._id, { select: 'routeId' });
    parentRouteIds = [...new Set(students.map((s) => s.routeId && String(s.routeId)).filter(Boolean))];
    filter.assignedRouteId = { $in: parentRouteIds };
  }
  if (user.role === 'driver') filter.driverId = user._id;

  if (query.status) {
    filter.status = query.status;
  }

  if (query.search) {
    const regex = new RegExp(query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ busNumber: regex }, { plateNumber: regex }];
  }

  const sortMap = {
    busNumber: { busNumber: 1 },
    '-busNumber': { busNumber: -1 },
    capacity: { capacity: 1 },
    '-capacity': { capacity: -1 },
    createdAt: { createdAt: 1 },
    '-createdAt': { createdAt: -1 }
  };
  const sort = sortMap[query.sort] || { busNumber: 1 };

  const firestoreParentList = env.DATABASE_PROVIDER === 'firestore' && parentRouteIds !== null;
  const [items, total] = await Promise.all([
    firestoreParentList
      ? (parentRouteIds.length ? Bus.find({ assignedRouteId: { $in: parentRouteIds } }) : Promise.resolve([]))
        .then((rows) => rows)
      : Bus.find(filter)
      .populate('driverId', 'name email phone driverMeta')
      .populate('assignedRouteId', 'name code direction estimatedDurationMinutes')
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    firestoreParentList ? Promise.resolve(null) : Bus.countDocuments(filter)
  ]);

  if (firestoreParentList) {
    const candidates = parentRouteIds.length
      ? await Promise.all(items.map(async (bus) => ({
        ...bus,
        driverId: bus.driverId ? await User.findById(bus.driverId).select('name email phone driverMeta').lean() : null,
        assignedRouteId: bus.assignedRouteId ? await Route.findById(bus.assignedRouteId).select('name code direction estimatedDurationMinutes').lean() : null
      })))
      : [];
    const needle = query.search ? new RegExp(query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') : null;
    const matched = candidates
      .filter((bus) => !query.status || bus.status === query.status)
      .filter((bus) => !needle || needle.test(bus.busNumber || '') || needle.test(bus.plateNumber || ''))
      .sort((a, b) => {
        for (const [field, direction] of Object.entries(sort)) {
          if (a[field] === b[field]) continue;
          return (a[field] > b[field] ? 1 : -1) * direction;
        }
        return 0;
      });
    return { items: matched.slice(skip, skip + limit), meta: buildPaginationMeta({ page, limit, total: matched.length }) };
  }

  return {
    items,
    meta: buildPaginationMeta({ page, limit, total })
  };
}

export async function getBusById(id, user) {
  const bus = await Bus.findById(id)
    .populate('driverId', 'name email phone driverMeta')
    .populate('assignedRouteId', 'name code direction stops estimatedDurationMinutes')
    .lean();

  if (!bus) {
    throw new ApiError(404, 'NOT_FOUND', 'Bus not found');
  }
  if (user?.role === 'driver' && String(bus.driverId?._id || bus.driverId) !== String(user._id)) {
    throw new ApiError(403, 'FORBIDDEN', 'You can only view the bus assigned to you');
  }
  return bus;
}

export async function createBus(data, file) {
  await validateBusAssignments(data);

  const photoUrl = file ? await saveUploadedImage(file, 'buses') : '';
  const payload = {
    ...data,
    ...(file ? { photoUrl } : {})
  };

  let created;
  try {
    created = await Bus.create(payload);
  } catch (error) {
    await deleteStoredImage(photoUrl);
    throw error;
  }
  return getBusById(created._id);
}

export async function updateBus(id, data, file) {
  await validateBusAssignments(data);

  const existing = file ? await Bus.findById(id).select('photoUrl').lean() : null;
  if (file && !existing) throw new ApiError(404, 'NOT_FOUND', 'Bus not found');
  const photoUrl = file ? await saveUploadedImage(file, 'buses') : '';
  const updates = {
    ...data,
    ...(file ? { photoUrl } : {})
  };

  let updated;
  try {
    updated = await Bus.findByIdAndUpdate(
      id,
      { $set: updates },
      { returnDocument: 'after', runValidators: true }
    )
      .populate('driverId', 'name email phone driverMeta')
      .populate('assignedRouteId', 'name code direction estimatedDurationMinutes')
      .lean();
  } catch (error) {
    await deleteStoredImage(photoUrl);
    throw error;
  }

  if (!updated) {
    await deleteStoredImage(photoUrl);
    throw new ApiError(404, 'NOT_FOUND', 'Bus not found');
  }
  if (file && existing?.photoUrl) await deleteStoredImage(existing.photoUrl);
  return updated;
}

export async function deleteBus(id) {
  const existing = await Bus.findById(id).select('photoUrl').lean();
  const deleted = await Bus.findByIdAndDelete(id).lean();
  if (!deleted) {
    throw new ApiError(404, 'NOT_FOUND', 'Bus not found');
  }
  if (existing?.photoUrl) await deleteStoredImage(existing.photoUrl);
  return { deleted: true };
}
