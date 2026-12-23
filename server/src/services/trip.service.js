import { Bus } from '../models/Bus.js';
import { Route } from '../models/Route.js';
import { Student } from '../models/Student.js';
import { Trip } from '../models/Trip.js';
import { User } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { buildPaginationMeta, parsePagination } from '../utils/pagination.js';
import { createNotificationsForUsers } from './notification.service.js';
import { queryTrips } from './trip-query.service.js';
import { listActiveStudentsForAccount, listActiveStudentsForRoute } from './student-access.service.js';

function studentAccountRecipients(students) {
  return students.flatMap((student) => [student.parentId, ...(student.linkedAccountIds || [])]);
}

function haversineMeters(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function computeStopEtas(route, trip) {
  const stops = [...(route?.stops || [])].sort((a, b) => a.order - b.order);
  const currentOrder = trip?.currentStopOrder || 0;
  const currentLoc = trip?.currentLocation;
  const locationFresh = currentLoc?.updatedAt && Date.now() - new Date(currentLoc.updatedAt).getTime() <= 120_000;
  const speedMps = (currentLoc?.speedKmh || 0) * (1000 / 3600);
  const delayMinutes = trip?.delayMinutes || 0;

  let cumulativeMeters = 0;
  let prevLat = currentLoc?.lat ?? stops[0]?.lat ?? 0;
  let prevLng = currentLoc?.lng ?? stops[0]?.lng ?? 0;

  return stops.map((stop) => {
    let status = 'upcoming';
    let etaMinutes = 0;

    if (trip.status === 'completed' || stop.order <= currentOrder) {
      status = 'passed';
      etaMinutes = 0;
    } else if (!locationFresh || !currentLoc || speedMps <= 0) {
      etaMinutes = null;
    } else {
      const segmentMeters = haversineMeters(prevLat, prevLng, stop.lat, stop.lng);
      cumulativeMeters += segmentMeters;
      prevLat = stop.lat;
      prevLng = stop.lng;

      etaMinutes = Math.max(1, Math.round(cumulativeMeters / speedMps / 60) + delayMinutes);
      status = stop.order === currentOrder + 1 ? 'approaching' : 'upcoming';
    }

    return {
      stopId: stop._id,
      name: stop.name,
      order: stop.order,
      stopType: stop.stopType,
      etaMinutes,
      status
    };
  });
}

async function assertTripDriverOrManager(user, trip) {
  if (user.role === 'driver' && String(trip.driverId) !== String(user._id)) {
    throw new ApiError(403, 'FORBIDDEN', 'You can only manage trips assigned to you');
  }
}

export async function listTrips(user, query) {
  const { page, limit, skip } = parsePagination(query);
  const filter = {};

  if (user.role === 'driver') {
    filter.driverId = user._id;
  } else if (query.driverId) {
    filter.driverId = query.driverId;
  }

  if (query.status) filter.status = query.status;
  if (query.busId) filter.busId = query.busId;

  const sortMap = {
    scheduledStartAt: { scheduledStartAt: 1 },
    '-scheduledStartAt': { scheduledStartAt: -1 },
    startedAt: { startedAt: 1 },
    '-startedAt': { startedAt: -1 }
  };
  const sort = sortMap[query.sort] || { scheduledStartAt: -1 };

  const { items, total } = await queryTrips(filter, {
    sort,
    skip,
    limit,
    populate: [
      { path: 'busId', select: 'busNumber plateNumber capacity status currentLocation' },
      { path: 'routeId', select: 'name code direction estimatedDurationMinutes stops' },
      { path: 'driverId', select: 'name email phone' }
    ]
  });

  return {
    items,
    meta: buildPaginationMeta({ page, limit, total })
  };
}

export async function createTrip(user, { busId, routeId, driverId, scheduledStartAt }) {
  if (user.role === 'driver') {
    throw new ApiError(403, 'FORBIDDEN', 'Ask your school transport office to schedule your trip');
  }
  const [bus, route] = await Promise.all([
    Bus.findById(busId).lean(),
    Route.findById(routeId).lean()
  ]);

  if (!bus) {
    throw new ApiError(404, 'NOT_FOUND', 'Selected bus was not found', {
      busId: ['Bus not found']
    });
  }
  if (!route) {
    throw new ApiError(404, 'NOT_FOUND', 'Selected route was not found', {
      routeId: ['Route not found']
    });
  }

  const assignedDriverId =
    user.role === 'driver' ? user._id : driverId || bus.driverId;

  if (!assignedDriverId) {
    throw new ApiError(400, 'DRIVER_REQUIRED', 'A driver must be assigned to the trip', {
      driverId: ['Select a driver or assign a driver to this bus']
    });
  }

  const driver = await User.findById(assignedDriverId).select('role isActive approvalStatus').lean();
  if (!driver?.isActive || driver.role !== 'driver' || (driver.approvalStatus && driver.approvalStatus !== 'approved')) {
    throw new ApiError(400, 'INVALID_DRIVER', 'Choose an approved driver for this trip.');
  }
  const studentsOnRoute = await listActiveStudentsForRoute(routeId, { select: '_id pickupStopId dropoffStopId' });

  const studentCheckins = studentsOnRoute.map((s) => ({
    studentId: s._id,
    stopId:
      route.direction === 'morning_pickup'
        ? s.pickupStopId || s.dropoffStopId || null
        : s.dropoffStopId || s.pickupStopId || null,
    status: 'pending',
    updatedAt: new Date()
  }));

  const created = await Trip.create({
    busId,
    routeId,
    driverId: assignedDriverId,
    status: 'scheduled',
    scheduledStartAt: scheduledStartAt || new Date(),
    currentStopOrder: 0,
    studentCheckins
  });

  return getTripById(user, created._id);
}

export async function getTripById(user, tripId) {
  const trip = await Trip.findById(tripId)
    .populate('busId', 'busNumber plateNumber capacity status currentLocation')
    .populate('routeId')
    .populate('driverId', 'name email phone')
    .populate('studentCheckins.studentId', 'fullName studentCode grade parentId linkedAccountIds pickupStopId dropoffStopId pickupLocation dropoffLocation')
    .lean();

  if (!trip) {
    throw new ApiError(404, 'NOT_FOUND', 'Trip not found');
  }

  if (user.role === 'driver' && String(trip.driverId?._id || trip.driverId) !== String(user._id)) {
    throw new ApiError(403, 'FORBIDDEN', 'You can only view trips assigned to you');
  }

  if (['parent', 'student'].includes(user.role)) {
    const hasChild = (await listActiveStudentsForAccount(user._id, { select: 'routeId' }))
      .some((student) => String(student.routeId) === String(trip.routeId?._id || trip.routeId));
    if (!hasChild) {
      throw new ApiError(403, 'FORBIDDEN', 'You can only view trips for your assigned child');
    }
    trip.studentCheckins = (trip.studentCheckins || []).filter(
      (c) => String(c.studentId?.parentId) === String(user._id) || (c.studentId?.linkedAccountIds || []).some((id) => String(id) === String(user._id))
    );
  }

  const stopEtas = computeStopEtas(trip.routeId, trip);
  return { trip, stopEtas };
}

async function getTripForRosterEdit(user, tripId) {
  const trip = await Trip.findById(tripId);
  if (!trip) throw new ApiError(404, 'NOT_FOUND', 'Trip not found');
  await assertTripDriverOrManager(user, trip);
  if (trip.status !== 'scheduled') {
    throw new ApiError(409, 'ROSTER_LOCKED', 'The trip list can only be changed before the route starts');
  }
  return trip;
}

export async function listEligibleTripStudents(user, tripId) {
  const trip = await getTripForRosterEdit(user, tripId);
  const [route, students] = await Promise.all([
    Route.findById(trip.routeId).lean(),
    listActiveStudentsForRoute(trip.routeId, { select: 'fullName studentCode grade pickupStopId dropoffStopId pickupLocation' })
  ]);
  if (!route) throw new ApiError(404, 'NOT_FOUND', 'Route not found');
  const currentIds = new Set((trip.studentCheckins || []).map((entry) => String(entry.studentId)));
  return students.sort((a, b) => String(a.fullName || '').localeCompare(String(b.fullName || '')))
    .filter((student) => !currentIds.has(String(student._id)))
    .map((student) => {
      const stopId = route.direction === 'morning_pickup'
        ? student.pickupStopId || student.dropoffStopId
        : student.dropoffStopId || student.pickupStopId;
      const stop = route.stops.find((item) => String(item._id) === String(stopId));
      return {
        _id: student._id,
        fullName: student.fullName,
        studentCode: student.studentCode,
        grade: student.grade,
        pickupPoint: student.pickupLocation || (stop ? { name: stop.name, address: stop.address, lat: stop.lat, lng: stop.lng } : null)
      };
    });
}

export async function addTripStudent(user, tripId, studentId) {
  const trip = await getTripForRosterEdit(user, tripId);
  const student = await Student.findById(studentId).lean();
  if (student && (String(student.routeId) !== String(trip.routeId) || student.isActive === false)) {
    throw new ApiError(404, 'STUDENT_NOT_ON_ROUTE', 'Choose an active student assigned to this trip route');
  }
  if (!student) throw new ApiError(404, 'STUDENT_NOT_ON_ROUTE', 'Choose an active student assigned to this trip route');
  if ((trip.studentCheckins || []).some((entry) => String(entry.studentId) === String(studentId))) {
    throw new ApiError(409, 'STUDENT_ALREADY_ON_TRIP', 'This student is already on the trip list');
  }

  const route = await Route.findById(trip.routeId).lean();
  const stopId = route?.direction === 'morning_pickup'
    ? student.pickupStopId || student.dropoffStopId
    : student.dropoffStopId || student.pickupStopId;
  trip.studentCheckins.push({ studentId, stopId: stopId || null, status: 'pending', updatedAt: new Date() });
  await trip.save();
  return getTripById(user, trip._id);
}

export async function removeTripStudent(user, tripId, studentId) {
  const trip = await getTripForRosterEdit(user, tripId);
  const exists = (trip.studentCheckins || []).some((entry) => String(entry.studentId) === String(studentId));
  if (!exists) throw new ApiError(404, 'NOT_FOUND', 'Student is not on this trip list');
  trip.studentCheckins = trip.studentCheckins.filter((entry) => String(entry.studentId) !== String(studentId));
  await trip.save();
  return getTripById(user, trip._id);
}

export async function startTrip(user, tripId, { busNumber } = {}) {
  const trip = await Trip.findById(tripId);
  if (!trip) {
    throw new ApiError(404, 'NOT_FOUND', 'Trip not found');
  }
  await assertTripDriverOrManager(user, trip);

  if (user.role === 'driver') {
    const assignedBus = await Bus.findById(trip.busId).select('busNumber driverId').lean();
    if (!assignedBus || String(assignedBus.driverId) !== String(user._id)) {
      throw new ApiError(403, 'BUS_NOT_ASSIGNED', 'This bus is not assigned to your driver account. Ask the school office for help.');
    }
    if (String(busNumber || '').trim().toUpperCase() !== assignedBus.busNumber) {
      throw new ApiError(400, 'SCAN_ASSIGNED_BUS', `Scan bus ${assignedBus.busNumber} before starting this route.`);
    }
  }

  if (trip.status !== 'scheduled') {
    throw new ApiError(400, 'INVALID_TRANSITION', 'Only a scheduled trip can be started');
  }

  const route = await Route.findById(trip.routeId).lean();
  trip.status = 'in_progress';
  trip.startedAt = trip.startedAt || new Date();
  trip.currentStopOrder = trip.currentStopOrder || 0;
  trip.currentLocation = null;
  await Bus.updateOne(
    { _id: trip.busId },
    { $set: { currentLocation: null, status: 'active' } }
  );

  await trip.save();

  const students = await listActiveStudentsForRoute(trip.routeId, { select: 'parentId linkedAccountIds' });
  await createNotificationsForUsers(
    studentAccountRecipients(students),
    {
      type: 'trip_started',
      title: `Route ${route?.code || ''} trip started`,
      message: `Your child's school bus has departed on ${route?.name || 'its route'}.`,
      relatedTripId: trip._id,
      relatedBusId: trip.busId
    }
  );

  return getTripById(user, trip._id);
}

export async function completeTrip(user, tripId) {
  const trip = await Trip.findById(tripId);
  if (!trip) {
    throw new ApiError(404, 'NOT_FOUND', 'Trip not found');
  }
  await assertTripDriverOrManager(user, trip);

  if (!['in_progress', 'delayed'].includes(trip.status)) {
    throw new ApiError(400, 'INVALID_TRANSITION', 'Start the trip before marking it complete');
  }

  trip.status = 'completed';
  trip.endedAt = new Date();

  await Promise.all([
    trip.save(),
    Bus.updateOne({ _id: trip.busId }, { $set: { status: 'inactive' } })
  ]);
  return getTripById(user, trip._id);
}

export async function updateTripLocation(user, tripId, payload) {
  const trip = await Trip.findById(tripId);
  if (!trip) throw new ApiError(404, 'NOT_FOUND', 'Trip not found');
  await assertTripDriverOrManager(user, trip);
  if (!['in_progress', 'delayed'].includes(trip.status)) {
    throw new ApiError(400, 'TRIP_NOT_ACTIVE', 'Start the route before sharing GPS location');
  }

  const route = await Route.findById(trip.routeId).lean();
  const stops = [...(route?.stops || [])].sort((a, b) => a.order - b.order);
  const receivedAt = new Date();
  trip.currentLocation = {
    lat: payload.lat,
    lng: payload.lng,
    speedKmh: payload.speedKmh,
    updatedAt: receivedAt
  };

  const nextStop = stops.find((stop) => stop.order > (trip.currentStopOrder || 0));
  if (nextStop && haversineMeters(payload.lat, payload.lng, nextStop.lat, nextStop.lng) <= 80) {
    trip.currentStopOrder = nextStop.order;
  }

  const busLocation = {
    lat: payload.lat,
    lng: payload.lng,
    speedKmh: payload.speedKmh,
    updatedAt: receivedAt,
    heading: payload.heading ?? null
  };
  const [, busUpdate] = await Promise.all([
    trip.save(),
    Bus.updateOne(
      { _id: trip.busId, status: { $ne: 'maintenance' } },
      { $set: { currentLocation: busLocation, status: 'active' } }
    )
  ]);
  if (!busUpdate.matchedCount) {
    await Bus.updateOne({ _id: trip.busId }, { $set: { currentLocation: busLocation } });
  }
  return getTripById(user, trip._id);
}
export async function delayTrip(user, tripId, { delayMinutes, delayReason }) {
  const trip = await Trip.findById(tripId);
  if (!trip) {
    throw new ApiError(404, 'NOT_FOUND', 'Trip not found');
  }
  await assertTripDriverOrManager(user, trip);

  if (!['in_progress', 'delayed'].includes(trip.status)) {
    throw new ApiError(400, 'INVALID_TRANSITION', 'Start the trip before flagging a delay');
  }

  trip.status = 'delayed';
  trip.delayMinutes = delayMinutes;
  trip.delayReason = delayReason;
  await trip.save();

  const [students, managers, route] = await Promise.all([
    listActiveStudentsForRoute(trip.routeId, { select: 'parentId linkedAccountIds' }),
    User.find({ role: { $in: ['manager', 'admin'] }, isActive: true })
      .select('_id')
      .lean(),
    Route.findById(trip.routeId).select('name code').lean()
  ]);

  await createNotificationsForUsers(
    [...studentAccountRecipients(students), ...managers.map((m) => m._id)],
    {
      type: 'trip_delayed',
      title: `Delay alert: ${route?.name || 'School Bus'} (+${delayMinutes}m)`,
      message: `Trip delayed by ${delayMinutes} minutes. Reason: ${delayReason}`,
      relatedTripId: trip._id,
      relatedBusId: trip.busId
    }
  );

  return getTripById(user, trip._id);
}

export async function updateStudentCheckin(user, tripId, studentId, { status }) {
  const trip = await Trip.findById(tripId);
  if (!trip) {
    throw new ApiError(404, 'NOT_FOUND', 'Trip not found');
  }
  await assertTripDriverOrManager(user, trip);

  if (!['in_progress', 'delayed'].includes(trip.status)) {
    throw new ApiError(400, 'TRIP_NOT_ACTIVE', 'Start the trip before updating boarding status');
  }

  const student = await Student.findById(studentId).select('fullName parentId linkedAccountIds routeId isActive').lean();
  if (!student || !student.isActive) {
    throw new ApiError(404, 'NOT_FOUND', 'Student not found');
  }
  if (String(student.routeId) !== String(trip.routeId)) {
    throw new ApiError(403, 'STUDENT_NOT_ON_ROUTE', 'This student is not on the trip manifest');
  }

  const idx = trip.studentCheckins.findIndex(
    (c) => String(c.studentId) === String(studentId)
  );

  if (idx < 0) throw new ApiError(403, 'STUDENT_NOT_ON_TRIP', 'This student is not on the trip manifest');
  const previousStatus = trip.studentCheckins[idx].status;
  trip.studentCheckins[idx].status = status;
  trip.studentCheckins[idx].updatedAt = new Date();
  trip.studentCheckins[idx].updatedBy = user._id;

  await trip.save();

  if (previousStatus !== status && (status === 'checked_in' || status === 'picked_up' || status === 'dropped_off')) {
    const statusLabel = status === 'checked_in' ? 'checked in at the pickup point' : status.replace('_', ' ');
    await createNotificationsForUsers(studentAccountRecipients([student]), {
      type: status === 'checked_in' ? 'student_checked_in' : status === 'picked_up' ? 'student_pickup' : 'student_dropoff',
      title: `${student.fullName} ${status === 'checked_in' ? 'checked in' : status === 'picked_up' ? 'boarded bus' : 'dropped off'}`,
      message: `${student.fullName} was ${statusLabel} at ${new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}.`,
      relatedTripId: trip._id,
      relatedBusId: trip.busId
    });
  }

  return getTripById(user, trip._id);
}
