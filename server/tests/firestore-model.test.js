import mongoose from 'mongoose';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockState = vi.hoisted(() => ({
  docs: [],
  calls: []
}));

vi.mock('../src/services/firebase-admin.js', () => ({
  getFirebaseFirestore: () => ({
    collection: (name) => {
      const makeQuery = (state = { where: null, orders: [], offset: null, limit: null }) => ({
        doc(id) {
          return { async get() {
            mockState.calls.push({ op: 'doc', id });
            const record = mockState.docs.find(row => row._id === id);
            return { exists: Boolean(record), id, data: () => record };
          } };
        },
        where(constraint) {
          mockState.calls.push({ op: 'where', name, constraint });
          return makeQuery({ ...state, where: constraint });
        },
        orderBy(field, direction) {
          mockState.calls.push({ op: 'orderBy', name, field, direction });
          return makeQuery({ ...state, orders: [...state.orders, { field, direction }] });
        },
        offset(count) {
          mockState.calls.push({ op: 'offset', name, count });
          return makeQuery({ ...state, offset: count });
        },
        limit(count) {
          mockState.calls.push({ op: 'limit', name, count });
          return makeQuery({ ...state, limit: count });
        },
        count() {
          return {
            async get() {
              mockState.calls.push({ op: 'count', name });
              return { data: () => ({ count: mockState.docs.length }) };
            }
          };
        },
        async get() {
          mockState.calls.push({ op: 'get', name, ...state });
          let rows = mockState.docs.map((item) => ({ id: item._id, data: () => item }));
          if (state.orders.length) {
            rows.sort((a, b) => {
              for (const { field, direction } of state.orders) {
                const av = a.data()[field];
                const bv = b.data()[field];
                if (av === bv) continue;
                return (av > bv ? 1 : -1) * (direction === 'desc' ? -1 : 1);
              }
              return 0;
            });
          }
          if (state.offset != null) rows = rows.slice(state.offset);
          if (state.limit != null) rows = rows.slice(0, state.limit);
          return { docs: rows };
        }
      });
      return makeQuery();
    }
  })
}));

import { createFirestoreModel } from '../src/services/firestore-model.js';

const testSchema = new mongoose.Schema({
  busNumber: String,
  status: String,
  driverId: String,
  assignedRouteId: String
});
const TestMongooseBus = mongoose.models.TestFirestoreBus || mongoose.model('TestFirestoreBus', testSchema);
const TestBus = createFirestoreModel(TestMongooseBus, 'buses');

describe('firestore-model adapter', () => {
  beforeEach(() => {
    mockState.calls = [];
    mockState.docs = [
      { _id: '1', busNumber: 'B-03', status: 'active', driverId: 'd1', assignedRouteId: 'r1' },
      { _id: '2', busNumber: 'B-01', status: 'active', driverId: 'd2', assignedRouteId: 'r2' },
      { _id: '3', busNumber: 'B-02', status: 'inactive', driverId: 'd1', assignedRouteId: 'r3' },
      { _id: '4', busNumber: 'B-04', status: 'active', driverId: 'd1', assignedRouteId: 'r4' }
    ];
  });

  it('uses a single aggregate for the complete list count without downloading records', async () => {
    expect(await TestBus.countDocuments()).toBe(4);
    expect(mockState.calls.map(call => call.op)).toEqual(['count']);
  });

  it('uses direct document reads for single IDs without skipping field selection or other filters', async () => {
    const id = '1234567890abcdef12345678';
    mockState.docs[0]._id = id;
    expect(await TestBus.findById(id).select('busNumber').lean()).toEqual({ _id: id, busNumber: 'B-03' });
    expect(await TestBus.findById('111111111111111111111111').lean()).toBeNull();
    expect(mockState.calls.map(call => call.op)).toEqual(['doc', 'doc']);
    expect(await TestBus.findOne({ _id: id, driverId: 'other' }).lean()).toBeNull();
    expect(mockState.calls.some(call => call.op === 'where')).toBe(true);
  });

  it('supports Model.exists()', async () => {
    const found = await TestBus.exists({ driverId: 'd1', assignedRouteId: 'r1' });
    const missing = await TestBus.exists({ driverId: 'd2', assignedRouteId: 'r1' });
    expect(found).toEqual({ _id: '1' });
    expect(missing).toBeNull();
  });

  it('avoids composite-index orderBy when filtering and sorts/paginates in memory', async () => {
    const rows = await TestBus.find({ status: 'active' }).sort({ busNumber: 1 }).skip(1).limit(2).lean();
    expect(rows.map((row) => row.busNumber)).toEqual(['B-03', 'B-04']);
    expect(mockState.calls.some((call) => call.op === 'where')).toBe(true);
    expect(mockState.calls.some((call) => call.op === 'orderBy')).toBe(false);
    expect(mockState.calls.some((call) => call.op === 'offset')).toBe(false);
    expect(mockState.calls.some((call) => call.op === 'limit')).toBe(false);
  });

  it('short-circuits empty $in filters for find, findOne, and countDocuments', async () => {
    expect(await TestBus.find({ assignedRouteId: { $in: [] } }).lean()).toEqual([]);
    expect(await TestBus.findOne({ assignedRouteId: { $in: [] } }).lean()).toBeNull();
    expect(await TestBus.countDocuments({ $and: [{ status: 'active' }, { assignedRouteId: { $in: [] } }] })).toBe(0);
    expect(mockState.calls).toEqual([]);
  });

  it('falls back to in-memory filtering when $in exceeds Firestore 30-item limit', async () => {
    const manyIds = Array.from({ length: 35 }, (_, i) => `r${i}`);
    const rows = await TestBus.find({ assignedRouteId: { $in: manyIds } }).sort({ busNumber: 1 }).lean();
    expect(rows.map((row) => row.busNumber)).toEqual(['B-01', 'B-02', 'B-03', 'B-04']);
    expect(mockState.calls.some((call) => call.op === 'where')).toBe(false);
  });

  it('keeps native orderBy for unfiltered single-field sorts', async () => {
    const rows = await TestBus.find({}).sort({ busNumber: 1 }).limit(2).lean();
    expect(rows.map((row) => row.busNumber)).toEqual(['B-01', 'B-02']);
    expect(mockState.calls.some((call) => call.op === 'orderBy' && call.field === 'busNumber')).toBe(true);
    expect(mockState.calls.some((call) => call.op === 'limit' && call.count === 2)).toBe(true);
  });
});
