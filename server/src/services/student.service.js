import { Bus } from '../models/Bus.js';
import { Route } from '../models/Route.js';
import { Student } from '../models/Student.js';
import { Trip } from '../models/Trip.js';
import { queryTrips } from './trip-query.service.js';
import { User } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { buildPaginationMeta, parsePagination } from '../utils/pagination.js';
import { computeStopEtas } from './trip.service.js';
import { listActiveStudentsForAccount } from './student-access.service.js';
import { createStudentSearchPrefixes, studentSearchTerms } from './student-search.js';
import { randomInt } from 'node:crypto';

function escapeRegex(value) {
  let escaped = '';
  for (const character of value) {
    if ('\\^$.*+?()[]{}|'.includes(character)) escaped += '\\';
    escaped += character;
  }
  return escaped;
}

async function validateStudentRefs({ parentId, routeId, pickupStopId, dropoffStopId }) {
  if (parentId) {
    const parent = await User.findById(parentId).select('_id role isActive approvalStatus').lean();
    if (!parent || parent.role !== 'parent' || !parent.isActive || (parent.approvalStatus && parent.approvalStatus !== 'approved')) {
      throw new ApiError(400, 'INVALID_PARENT', 'Assigned guardian must have the parent role', {
        parentId: ['Select a valid parent account']
      });
    }
  }
  if (routeId) {
    const route = await Route.findById(routeId).select('stops').lean();
    if (!route) {
      throw new ApiError(400, 'INVALID_ROUTE', 'Route does not exist', {
        routeId: ['Select a valid route']
      });
    }
    const stopIds = new Set(route.stops.map((s) => String(s._id)));
    if (pickupStopId && !stopIds.has(String(pickupStopId))) {
      throw new ApiError(400, 'INVALID_STOP', 'Pickup stop does not belong to the selected route', {
        pickupStopId: ['Select a stop from the assigned route']
      });
    }
    if (dropoffStopId && !stopIds.has(String(dropoffStopId))) {
      throw new ApiError(400, 'INVALID_STOP', 'Drop-off stop does not belong to the selected route', {
        dropoffStopId: ['Select a stop from the assigned route']
      });
    }
  }
}

export async function listStudents(query) {
  const { page, limit, skip } = parsePagination(query);
  const filter = {};

  if (query.routeId) filter.routeId = query.routeId;
  if (typeof query.isActive === 'boolean') filter.isActive = query.isActive;
  if (query.search) {
    const terms = studentSearchTerms(query.search);
    if (!terms.length) {
      return {
        items: [],
        meta: buildPaginationMeta({ page, limit, total: 0 })
      };
    }
    const candidates = await Student.find({ searchPrefixes: { $in: terms } }).lean();
    const matching = candidates
      .filter((student) => !query.routeId || String(student.routeId) === String(query.routeId))
      .filter((student) => typeof query.isActive !== 'boolean' || student.isActive === query.isActive)
      .sort((left, right) => String(left.fullName || '').localeCompare(String(right.fullName || ''), 'en-IN', { sensitivity: 'base' }));
    const pageRecords = matching.slice(skip, skip + limit);
    const hydrated = [];

    for (let offset = 0; offset < pageRecords.length; offset += 30) {
      const pageChunk = pageRecords.slice(offset, offset + 30);
      const batch = await Student.find({ _id: { $in: pageChunk.map((student) => student._id) } })
        .populate('parentId', 'name email phone')
        .populate('routeId', 'name code direction stops')
        .lean();
      const byId = new Map(batch.map((student) => [String(student._id), student]));
      hydrated.push(...pageChunk.map((student) => byId.get(String(student._id))).filter(Boolean));
    }

    return {
      items: hydrated,
      meta: buildPaginationMeta({ page, limit, total: matching.length })
    };
  }

  const [items, total] = await Promise.all([
    Student.find(filter)
      .populate('parentId', 'name email phone')
      .populate('routeId', 'name code direction stops')
      .sort({ fullName: 1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Student.countDocuments(filter)
  ]);

  return {
    items,
    meta: buildPaginationMeta({ page, limit, total })
  };
}

export async function createStudent(data) {
  await validateStudentRefs(data);
  if (data.guardianMobile) {
    const normalizedName = String(data.fullName || '').trim().replace(/\s+/g, ' ').toLowerCase();
    const normalizedGrade = String(data.grade || '').trim().replace(/\s+/g, ' ').toLowerCase();
    const existingForGuardian = await Student.find({ guardianMobile: data.guardianMobile })
      .select('_id fullName grade isActive')
      .lean();
    const duplicate = existingForGuardian.find(
      (student) =>
        student.isActive !== false &&
        String(student.fullName || '').trim().replace(/\s+/g, ' ').toLowerCase() === normalizedName &&
        String(student.grade || '').trim().replace(/\s+/g, ' ').toLowerCase() === normalizedGrade
    );
    if (duplicate) {
      throw new ApiError(409, 'DUPLICATE_STUDENT', 'A student with this name, class, and parent mobile number already exists.', {
        fullName: ['This student is already registered under the same parent mobile number']
      });
    }
  }
  const suppliedCode = data.studentCode;
  let created;
  for (let attempt = 0; attempt < (suppliedCode ? 1 : 8); attempt += 1) {
    const year = String(new Date().getFullYear()).slice(-2);
    const generatedCode = `SR${year}${String(randomInt(0, 1_000_000)).padStart(6, '0')}`;
    try {
      const studentCode = suppliedCode || generatedCode;
      created = await Student.create({
        ...data,
        studentCode,
        searchPrefixes: createStudentSearchPrefixes({ ...data, studentCode })
      });
      break;
    } catch (error) {
      const isGeneratedCodeCollision = !suppliedCode && error?.code === 11000 && (
        Boolean(error?.keyPattern?.studentCode) || error?.keyValue?.studentCode !== undefined
      );
      if (!isGeneratedCodeCollision || attempt === 7) throw error;
    }
  }
  return Student.findById(created._id)
    .populate('parentId', 'name email phone')
    .populate('routeId', 'name code direction stops')
    .lean();
}

export async function updateStudent(id, data) {
  await validateStudentRefs(data);
  const existing = await Student.findById(id).select('fullName studentCode grade').lean();
  if (!existing) throw new ApiError(404, 'NOT_FOUND', 'Student not found');
  const updatedData = {
    ...data,
    searchPrefixes: createStudentSearchPrefixes({ ...existing, ...data })
  };
  const updated = await Student.findByIdAndUpdate(
    id,
    { $set: updatedData },
    { returnDocument: 'after', runValidators: true }
  )
    .populate('parentId', 'name email phone')
    .populate('routeId', 'name code direction stops')
    .lean();

  if (!updated) {
    throw new ApiError(404, 'NOT_FOUND', 'Student not found');
  }
  return updated;
}

export async function deleteStudent(id) {
  const deleted = await Student.findByIdAndDelete(id).lean();
  if (!deleted) {
    throw new ApiError(404, 'NOT_FOUND', 'Student not found');
  }
  return { deleted: true };
}

export async function updateParentChild(parentId, studentId, data) {
  const student = await Student.findOne({ _id: studentId, parentId });
  if (!student) {
    throw new ApiError(404, 'NOT_FOUND', 'Student not found for this parent account');
  }
  if (data.fullName !== undefined) student.fullName = data.fullName;
  if (data.grade !== undefined) student.grade = data.grade;
  if (data.emergencyContact !== undefined) student.emergencyContact = data.emergencyContact;
  student.searchPrefixes = createStudentSearchPrefixes(student);
  await student.save();
  return student.toObject();
}

export async function getParentOverview(parentId) {
  const children = (await listActiveStudentsForAccount(parentId, { populate: [{ path: 'routeId' }] }))
    .sort((a, b) => String(a.fullName || '').localeCompare(String(b.fullName || '')));

  const routeIds = children.map((c) => c.routeId?._id).filter(Boolean);

  const [buses, trips] = await Promise.all([
    routeIds.length
      ? Bus.find({ assignedRouteId: { $in: routeIds } })
          .populate('driverId', 'name phone')
          .lean()
      : [],
    routeIds.length
      ? queryTrips(
          {
            routeId: { $in: routeIds },
            status: { $in: ['in_progress', 'delayed', 'scheduled', 'completed'] }
          },
          { sort: { updatedAt: -1 } }
        ).then(({ items }) => items)
      : []
  ]);

  const busByRoute = new Map();
  for (const bus of buses) {
    const key = String(bus.assignedRouteId);
    busByRoute.set(key, [...(busByRoute.get(key) || []), bus]);
  }

  const latestTripByRoute = new Map();
  for (const trip of trips) {
    const key = String(trip.routeId);
    const existing = latestTripByRoute.get(key);
    const priority = { in_progress: 3, delayed: 3, scheduled: 2, completed: 1 };
    const earlier = trip.status === 'scheduled' && existing?.status === 'scheduled' &&
      new Date(trip.scheduledStartAt) < new Date(existing.scheduledStartAt);
    if (!existing || earlier || (priority[trip.status] || 0) > (priority[existing.status] || 0)) {
      latestTripByRoute.set(key, trip);
    }
  }

  const enriched = await Promise.all(children.map(async (child) => {
    const route = child.routeId || null;
    const routeKey = route ? String(route._id) : null;
    const trip = routeKey ? latestTripByRoute.get(routeKey) || null : null;
    const available = busByRoute.get(routeKey) || [];
    let bus = trip ? available.find(item => String(item._id) === String(trip.busId)) || null :
      available.length === 1 ? available[0] : null;
    if (!bus && trip?.busId) {
      bus = await Bus.findById(trip.busId).populate('driverId', 'name phone').lean();
    }

    const stopEtas = route && trip ? computeStopEtas(route, trip) : [];
    const targetStopId = route?.direction === 'afternoon_dropoff'
      ? child.dropoffStopId || child.pickupStopId : child.pickupStopId || child.dropoffStopId;
    const childStopEta = stopEtas.find((s) => String(s.stopId) === String(targetStopId)) || null;
    const todayCheckin =
      trip?.studentCheckins?.find((c) => String(c.studentId) === String(child._id)) || null;

    return {
      student: {
        _id: child._id,
        fullName: child.fullName,
        studentCode: child.studentCode,
        grade: child.grade,
        pickupStopId: child.pickupStopId,
        dropoffStopId: child.dropoffStopId,
        emergencyContact: child.emergencyContact
      },
      route,
      bus,
      routeBusCount: available.length,
      activeTrip: trip ? {
        _id: trip._id, status: trip.status, scheduledStartAt: trip.scheduledStartAt,
        currentLocation: trip.currentLocation, delayMinutes: trip.delayMinutes, delayReason: trip.delayReason
      } : null,
      stopEtas,
      etaToChildStop: childStopEta,
      todayCheckin
    };
  }));

  return { children: enriched };
}
