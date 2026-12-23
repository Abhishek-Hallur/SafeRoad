import { Bus } from '../models/Bus.js';
import { Incident } from '../models/Incident.js';
import { Student } from '../models/Student.js';
import { Trip } from '../models/Trip.js';
import { Route } from '../models/Route.js';
import { queryTrips } from './trip-query.service.js';
import { listActiveStudentsForAccount } from './student-access.service.js';
import { env } from '../config/env.js';

export const BUS_GPS_IDLE_TIMEOUT_MS = 120_000;

async function expireIdleBuses() {
  const cutoff = Date.now() - BUS_GPS_IDLE_TIMEOUT_MS;
  const activeBuses = await Bus.find({ status: 'active' }).select('_id currentLocation').lean();
  const staleBuses = activeBuses.filter((bus) => {
    const updatedAt = bus.currentLocation?.updatedAt
      ? new Date(bus.currentLocation.updatedAt).getTime()
      : 0;
    return !updatedAt || updatedAt <= cutoff;
  });

  await Promise.all(staleBuses.map((bus) =>
    Bus.findByIdAndUpdate(bus._id, { $set: { status: 'inactive' } })
  ));
}

function telemetryStatus(bus, now = Date.now()) {
  if (bus.status === 'maintenance') return 'maintenance';
  const updatedAt = bus.currentLocation?.updatedAt ? new Date(bus.currentLocation.updatedAt).getTime() : 0;
  if (!updatedAt || now - updatedAt > BUS_GPS_IDLE_TIMEOUT_MS || bus.status === 'inactive') return 'offline';
  return Number(bus.currentLocation?.speedKmh || 0) < 1 ? 'idle' : 'active';
}

function haversineMeters(a, b) {
  const rad = (value) => (value * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function findNearbyRoutePairs(routes, maxDistanceMeters = 150) {
  const stops = routes.flatMap((route) => (route.stops || []).map((stop) => ({ ...stop, routeId: String(route._id), routeCode: route.code })));
  if (!stops.length) return [];
  const maxAbsLat = Math.max(...stops.map((stop) => Math.abs(stop.lat)));
  const latStep = maxDistanceMeters / 111_132;
  const lngStep = maxDistanceMeters / (111_320 * Math.max(0.01, Math.cos((maxAbsLat * Math.PI) / 180)));
  const grid = new Map();
  const routePairs = new Map();
  for (const stop of stops) {
    const cellLat = Math.floor(stop.lat / latStep);
    const cellLng = Math.floor(stop.lng / lngStep);
    for (let dLat = -1; dLat <= 1; dLat += 1) {
      for (let dLng = -1; dLng <= 1; dLng += 1) {
        const nearby = grid.get(`${cellLat + dLat}:${cellLng + dLng}`) || [];
        for (const other of nearby) {
          if (other.routeId === stop.routeId || haversineMeters(other, stop) > maxDistanceMeters) continue;
          const ids = [other.routeId, stop.routeId].sort();
          const pairKey = ids.join(':');
          if (!routePairs.has(pairKey)) routePairs.set(pairKey, `${other.routeCode} / ${stop.routeCode} near ${other.name}`);
        }
      }
    }
    const key = `${cellLat}:${cellLng}`;
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push(stop);
  }
  return [...routePairs.values()];
}

export async function getDashboardSummary(user) {
  await expireIdleBuses();
  const isDriver = user.role === 'driver';
  const busFilter = isDriver ? { driverId: user._id } : {};
  const tripFilter = isDriver ? { driverId: user._id } : {};

  const [
    totalBuses,
    activeTripsCount,
    completedTripsCount,
    delayedBusesCount,
    openIncidentsCount,
    activeTrips,
    recentIncidents
  ] = await Promise.all([
    Bus.countDocuments(busFilter),
    Trip.countDocuments({ ...tripFilter, status: { $in: ['in_progress', 'delayed'] } }),
    Trip.countDocuments({ ...tripFilter, status: 'completed' }),
    Trip.countDocuments({ ...tripFilter, status: 'delayed' }),
    Incident.countDocuments({ status: { $in: ['open', 'investigating'] } }),
    queryTrips(
      { ...tripFilter, status: { $in: ['in_progress', 'delayed', 'scheduled'] } },
      {
        sort: { updatedAt: -1 },
        limit: 6,
        populate: [
          { path: 'busId', select: 'busNumber plateNumber status currentLocation' },
          { path: 'routeId', select: 'name code direction estimatedDurationMinutes stops' },
          { path: 'driverId', select: 'name phone' }
        ]
      }
    ).then(({ items }) => items),
    Incident.find(isDriver ? { reportedBy: user._id } : {})
      .populate('busId', 'busNumber')
      .populate('reportedBy', 'name role')
      .sort({ createdAt: -1 })
      .limit(5)
      .lean()
  ]);

  return {
    counts: {
      totalBuses,
      activeTrips: activeTripsCount,
      completedTrips: completedTripsCount,
      delayedBuses: delayedBusesCount,
      openIncidents: openIncidentsCount
    },
    activeTrips,
    recentIncidents
  };
}

export async function getAdminOperationalAlerts() {
  await expireIdleBuses();
  const [buses, unassignedStudents, unassignedCount, routes, openIncidents] = await Promise.all([
    Bus.find({ status: { $ne: 'maintenance' } }).select('busNumber status currentLocation').lean(),
    Student.find({ isActive: true, $or: [{ routeId: null }, { routeId: { $exists: false } }] })
      .select('fullName studentCode').limit(20).lean(),
    Student.countDocuments({ isActive: true, $or: [{ routeId: null }, { routeId: { $exists: false } }] }),
    Route.find({ isActive: true }).select('name code stops').lean(),
    Incident.countDocuments({ status: { $in: ['open', 'investigating'] } })
  ]);
  const now = Date.now();
  const issues = [];
  const offline = buses.filter((bus) => telemetryStatus(bus, now) === 'offline');
  if (offline.length) issues.push({
    type: 'offline_buses', severity: 'error', title: `${offline.length} bus${offline.length === 1 ? '' : 'es'} without a fresh GPS signal`,
    message: `${offline.slice(0, 4).map((bus) => bus.busNumber).join(', ')}${offline.length > 4 ? ` and ${offline.length - 4} more` : ''}. Signals expire after 2 minutes.`, href: '/buses'
  });
  if (unassignedStudents.length) issues.push({
    type: 'unassigned_students', severity: 'warning', title: `${unassignedCount} student${unassignedCount === 1 ? '' : 's'} need a route`,
    message: `${unassignedStudents.slice(0, 3).map((student) => student.fullName).join(', ')}${unassignedCount > 3 ? ' and others' : ''}.`, href: '/roster'
  });

  const overlaps = findNearbyRoutePairs(routes);
  if (overlaps.length) issues.push({
    type: 'route_overlap', severity: 'warning', title: `${overlaps.length} route pair${overlaps.length === 1 ? '' : 's'} share nearby stops`,
    message: `${overlaps.slice(0, 3).join('; ')}${overlaps.length > 3 ? '; review remaining pairs in Routes' : ''}. Stops within 150 m are flagged for review.`, href: '/routes'
  });
  const moving = buses.filter(bus => telemetryStatus(bus, now) === 'active').length;
  const stopped = buses.length - offline.length - moving;
  return { moving, stopped, openIncidents, issues, checkedAt: new Date(now).toISOString(), idleTimeoutSeconds: BUS_GPS_IDLE_TIMEOUT_MS / 1000 };
}

export async function getLiveTrackingData(user) {
  await expireIdleBuses();
  let busFilter = {};
  let tripFilter = { status: { $in: ['in_progress', 'delayed', 'scheduled'] } };
  let childrenSummary = null;

  if (['parent', 'student'].includes(user.role)) {
    const children = await listActiveStudentsForAccount(user._id, { select: 'fullName grade routeId pickupStopId dropoffStopId' });
    const routeIds = children.map((c) => c.routeId).filter(Boolean);
    if (!routeIds.length) {
      return { buses: [], activeTrips: [], childrenSummary: children };
    }
    busFilter = { assignedRouteId: { $in: routeIds } };
    tripFilter = { ...tripFilter, routeId: { $in: routeIds } };
    childrenSummary = children;
  } else if (user.role === 'driver') {
    busFilter = { driverId: user._id };
    tripFilter = { ...tripFilter, driverId: user._id };
  }

  const busQuery = Bus.find(busFilter)
    .populate('driverId', 'name phone')
    .populate('assignedRouteId');
  const busesPromise = env.DATABASE_PROVIDER === 'firestore'
    ? busQuery.lean().then((items) => items.sort((a, b) => String(a.busNumber || '').localeCompare(String(b.busNumber || ''))))
    : busQuery.sort({ busNumber: 1 }).lean();
  const [buses, tripResult] = await Promise.all([
    busesPromise,
    queryTrips(tripFilter, {
      sort: { updatedAt: -1 },
      populate: [
        { path: 'busId', select: 'busNumber plateNumber currentLocation' },
        { path: 'routeId' },
        { path: 'driverId', select: 'name phone' }
      ]
    })
  ]);
  const activeTrips = childrenSummary ? tripResult.items.map(({ studentCheckins, ...trip }) => trip) : tripResult.items;

  const now = Date.now();
  return {
    buses: buses.map((bus) => ({ ...bus, telemetryStatus: telemetryStatus(bus, now), lastSignalAt: bus.currentLocation?.updatedAt || null })),
    activeTrips,
    ...(childrenSummary ? { childrenSummary } : {})
  };
}
