import { Types } from 'mongoose';
import { Route } from '../models/Route.js';
import { Bus } from '../models/Bus.js';
import { ApiError } from '../utils/ApiError.js';
import { buildPaginationMeta, parsePagination } from '../utils/pagination.js';
import { listActiveStudentsForAccount } from './student-access.service.js';
import { env } from '../config/env.js';

function normalizeStops(stops) {
  if (!Array.isArray(stops)) return stops;
  return [...stops]
    .sort((a, b) => a.order - b.order)
    .map((stop, idx) => ({
      ...stop,
      _id: stop._id || new Types.ObjectId().toString(),
      order: idx + 1
    }));
}

export async function listRoutes(user, query) {
  const { page, limit, skip } = parsePagination(query);
  const filter = {};

  if (['parent', 'student'].includes(user.role)) {
    const students = await listActiveStudentsForAccount(user._id, { select: 'routeId' });
    const routeIds = [...new Set(students.map((s) => s.routeId && String(s.routeId)).filter(Boolean))];
    filter._id = { $in: routeIds };
  }
  if (user.role === 'driver') {
    const buses = await Bus.find({ driverId: user._id }).select('assignedRouteId').lean();
    filter._id = { $in: buses.map((bus) => bus.assignedRouteId).filter(Boolean) };
  }

  if (query.direction) filter.direction = query.direction;
  if (typeof query.isActive === 'boolean') filter.isActive = query.isActive;
  if (query.search) {
    const regex = new RegExp(query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ name: regex }, { code: regex }, { 'stops.name': regex }];
  }

  const [items, total] = await Promise.all([
    env.DATABASE_PROVIDER === 'firestore' && ['parent', 'student'].includes(user.role)
      ? Promise.all((filter._id?.$in || []).map((routeId) => Route.findById(routeId).lean()))
        .then((routes) => routes.filter(Boolean)
          .filter((route) => !query.direction || route.direction === query.direction)
          .filter((route) => query.isActive === undefined || route.isActive === query.isActive)
          .filter((route) => !query.search || [route.name, route.code, ...(route.stops || []).map((stop) => stop.name)]
            .some((value) => new RegExp(query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i').test(value || '')))
          .sort((a, b) => String(a.code || '').localeCompare(String(b.code || '')))
          .slice(skip, skip + limit))
      : Route.find(filter).sort({ code: 1 }).skip(skip).limit(limit).lean(),
    env.DATABASE_PROVIDER === 'firestore' && ['parent', 'student'].includes(user.role)
      ? Promise.resolve(filter._id?.$in?.length || 0)
      : Route.countDocuments(filter)
  ]);

  return {
    items,
    meta: buildPaginationMeta({ page, limit, total })
  };
}

export async function getRouteById(user, id) {
  const route = await Route.findById(id).lean();
  if (!route) {
    throw new ApiError(404, 'NOT_FOUND', 'Route not found');
  }

  if (['parent', 'student'].includes(user.role)) {
    const assigned = (await listActiveStudentsForAccount(user._id, { select: 'routeId' }))
      .some((student) => String(student.routeId) === String(id));
    if (!assigned) {
      throw new ApiError(403, 'FORBIDDEN', 'You can only view routes assigned to your child');
    }
  }
  if (user.role === 'driver') {
    const assigned = await Bus.exists({ driverId: user._id, assignedRouteId: id });
    if (!assigned) throw new ApiError(403, 'FORBIDDEN', 'You can only view the route assigned to your bus');
  }

  return route;
}

export async function createRoute(data) {
  const payload = {
    ...data,
    stops: normalizeStops(data.stops)
  };
  return Route.create(payload);
}

export async function updateRoute(id, data) {
  const payload = {
    ...data,
    ...(data.stops ? { stops: normalizeStops(data.stops) } : {})
  };

  const updated = await Route.findByIdAndUpdate(
    id,
    { $set: payload },
    { returnDocument: 'after', runValidators: true }
  ).lean();

  if (!updated) {
    throw new ApiError(404, 'NOT_FOUND', 'Route not found');
  }
  return updated;
}

export async function deleteRoute(id) {
  const deleted = await Route.findByIdAndDelete(id).lean();
  if (!deleted) {
    throw new ApiError(404, 'NOT_FOUND', 'Route not found');
  }
  return { deleted: true };
}
