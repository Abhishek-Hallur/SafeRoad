import { expect, it, vi } from 'vitest';
import { Trip } from '../src/models/Trip.js';
import { queryTrips } from '../src/services/trip-query.service.js';

vi.mock('../src/config/env.js', () => ({ env: { DATABASE_PROVIDER: 'firestore', isTest: false } }));
vi.mock('../src/models/Trip.js', () => ({ Trip: { find: vi.fn(), populate: vi.fn() } }));

it('matches Firestore trip IDs before loading related records and skips unrelated trips', async () => {
  const records = [
    { driverId: 'd', routeId: 'r', status: 'completed' },
    { driverId: 'd', routeId: 'r', status: 'scheduled' },
    { driverId: 'd', routeId: 'other', status: 'scheduled' }
  ];
  Trip.find.mockReturnValue({ lean: async () => records });
  Trip.populate.mockImplementation(async trip => ({ ...trip, driverId: { _id: trip.driverId } }));
  const result = await queryTrips({
    driverId: 'd', status: { $in: ['scheduled', 'in_progress'] }, routeId: { $in: ['r'] }
  }, { populate: [{ path: 'driverId', select: 'name' }] });
  expect(Trip.find).toHaveBeenCalledWith({ driverId: 'd' });
  expect(Trip.populate).toHaveBeenCalledExactlyOnceWith(records[1], [{ field: 'driverId', select: 'name' }]);
  expect(result).toEqual({ total: 1, items: [{ ...records[1], driverId: { _id: 'd' } }] });
});
