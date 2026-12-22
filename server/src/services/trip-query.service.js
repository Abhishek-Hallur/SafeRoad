import { env } from '../config/env.js';
import { Trip } from '../models/Trip.js';

function equalValue(left, right) {
  return left === right || (left != null && right != null && String(left) === String(right));
}

function matchesTripFilter(trip, filter) {
  return Object.entries(filter).every(([field, expected]) => {
    const actual = trip[field];
    if (expected && typeof expected === 'object' && expected._bsontype !== 'ObjectId' && !Array.isArray(expected)) {
      if (Array.isArray(expected.$in)) return expected.$in.some((value) => equalValue(actual, value));
      if (expected.$ne !== undefined) return !equalValue(actual, expected.$ne);
      return false;
    }
    return equalValue(actual, expected);
  });
}

function sortTrips(trips, sort) {
  const fields = Object.entries(sort || {});
  return trips.sort((left, right) => {
    for (const [field, direction] of fields) {
      const a = left[field] == null ? null : new Date(left[field]).getTime();
      const b = right[field] == null ? null : new Date(right[field]).getTime();
      if (a === b) continue;
      if (a == null) return direction === -1 ? 1 : -1;
      if (b == null) return direction === -1 ? -1 : 1;
      return (a - b) * direction;
    }
    return 0;
  });
}

function applyPopulate(query, populate = []) {
  for (const entry of populate) query = query.populate(entry.path, entry.select);
  return query;
}

/**
 * Reads trips without requiring Firestore composite indexes. Firestore applies
 * at most one indexed field filter; the remaining filters and ordering are
 * applied to the narrowed result set in application code. MongoDB keeps its
 * normal indexed query and pagination path.
 */
export async function queryTrips(filter = {}, { sort = {}, skip = 0, limit = 0, populate = [] } = {}) {
  if (env.DATABASE_PROVIDER !== 'firestore' || env.isTest) {
    let query = applyPopulate(Trip.find(filter), populate).sort(sort);
    if (skip) query = query.skip(skip);
    if (limit) query = query.limit(limit);
    const [items, total] = await Promise.all([
      query.lean(),
      Trip.countDocuments(filter)
    ]);
    return { items, total };
  }

  const candidateField = ['driverId', 'routeId', 'busId', 'status']
    .find((field) => filter[field] !== undefined);
  const safeFilter = candidateField ? { [candidateField]: filter[candidateField] } : {};
  // Match plain IDs before replacing them with bus, driver or route records.
  const candidates = await Trip.find(safeFilter).lean();
  const matching = sortTrips(candidates.filter((trip) => matchesTripFilter(trip, filter)), sort);
  const page = matching.slice(skip, limit ? skip + limit : undefined);
  const relations = populate.map(({ path, select = '' }) => ({ field: path, select }));
  return {
    items: relations.length ? await Promise.all(page.map(item => Trip.populate(item, relations))) : page,
    total: matching.length
  };
}
