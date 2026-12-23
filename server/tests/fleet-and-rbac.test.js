import * as passkeys from '../src/services/passkey.service.js';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { loginWithFirebase } from './firebase-auth-helpers.js';
vi.mock('../src/middleware/firebaseIdentity.js', () => ({
  requireFirebaseIdentity(req, _res, next) {
    const [, provider, encodedEmail] = (req.headers.authorization || '').slice('Bearer '.length).split(':');
    const email = decodeURIComponent(encodedEmail || '');
    req.firebaseIdentity = {
      uid: `test:${email}`,
      email,
      email_verified: provider === 'google',
      firebase: { sign_in_provider: provider === 'google' ? 'google.com' : 'password' }
    };
    next();
  }
}));
import { app } from '../src/app.js';
import { runSeed } from '../src/scripts/seed.js';
import { Bus } from '../src/models/Bus.js';
import { Student } from '../src/models/Student.js';
import { Trip } from '../src/models/Trip.js';
import { updateStudentSchema } from '../src/validators/student.validator.js';

async function loginAs(email) {
  const res = await loginWithFirebase(request, app, email);
  return {
    token: res.body.data.accessToken,
    user: res.body.data.user
  };
}

describe('Fleet, Trips, Parent Scoping, and RBAC', () => {
  it('limits passkey setup to drivers and returns a short-lived registration challenge', async () => {
    await runSeed({ silent: true });
    const driver = await loginAs('marcus.driver@saferoad.edu');
    const manager = await loginAs('manager@saferoad.edu');

    const devices = await request(app)
      .get('/api/v1/auth/passkeys')
      .set('Authorization', `Bearer ${driver.token}`);
    expect(devices.status).toBe(200);
    expect(devices.body.data).toEqual([]);

    const options = await request(app)
      .post('/api/v1/auth/passkeys/registration/options')
      .set('Authorization', `Bearer ${driver.token}`)
      .send({});
    expect(options.status, JSON.stringify(options.body)).toBe(200);
    expect(options.body.data.options.rp.id).toBe('localhost');
    expect(options.body.data.challengeToken).toBeTruthy();

    const failedSetup = await request(app)
      .post('/api/v1/auth/passkeys/registration/verify')
      .set('Authorization', `Bearer ${driver.token}`)
      .send({ challengeToken: options.body.data.challengeToken, credential: {} });
    expect(failedSetup.status).toBe(400);
    const replayedSetup = await request(app)
      .post('/api/v1/auth/passkeys/registration/verify')
      .set('Authorization', `Bearer ${driver.token}`)
      .send({ challengeToken: options.body.data.challengeToken, credential: {} });
    expect(replayedSetup.status).toBe(400);
    expect(replayedSetup.body.error.code).toBe('PASSKEY_CHALLENGE_EXPIRED');

    const blocked = await request(app)
      .post('/api/v1/auth/passkeys/registration/options')
      .set('Authorization', `Bearer ${manager.token}`)
      .send({});
    expect(blocked.status).toBe(403);
  });

  it('enforces parent scoping so parents only see their own children, buses, and notifications', async () => {
    await runSeed({ silent: true });
    const claire = await loginAs('claire.parent@saferoad.edu');
    const omar = await loginAs('omar.parent@saferoad.edu');

    const claireOverview = await request(app)
      .get('/api/v1/parent/overview')
      .set('Authorization', `Bearer ${claire.token}`);
    expect(claireOverview.status).toBe(200);
    expect(claireOverview.body.data.children).toHaveLength(2);
    for (const child of claireOverview.body.data.children) {
      expect(child.activeTrip).toBeTruthy();
      expect(child.activeTrip).not.toHaveProperty('studentCheckins');
      expect(child.bus.busNumber).toBe('SR-101');
    }
    expect(claireOverview.body.data.children.map((c) => c.student.fullName)).toEqual([
      'Aarohi Patil',
      'Vihaan Patil'
    ]);

    const claireTracking = await request(app)
      .get('/api/v1/tracking/live')
      .set('Authorization', `Bearer ${claire.token}`);
    expect(claireTracking.status).toBe(200);
    expect(claireTracking.body.data.buses).toHaveLength(1);
    for (const trip of claireTracking.body.data.activeTrips) expect(trip).not.toHaveProperty('studentCheckins');
    expect(claireTracking.body.data.buses[0].busNumber).toBe('SR-101');

    // Claire cannot access manager/admin student directory
    const forbiddenStudents = await request(app)
      .get('/api/v1/students')
      .set('Authorization', `Bearer ${claire.token}`);
    expect(forbiddenStudents.status).toBe(403);
    expect(forbiddenStudents.body.error.code).toBe('FORBIDDEN');

    // Claire cannot view Omar's route directly
    const omarOverview = await request(app)
      .get('/api/v1/parent/overview')
      .set('Authorization', `Bearer ${omar.token}`);
    const omarRouteId = omarOverview.body.data.children[0].route._id;

    const forbiddenRoute = await request(app)
      .get(`/api/v1/routes/${omarRouteId}`)
      .set('Authorization', `Bearer ${claire.token}`);
    expect(forbiddenRoute.status).toBe(403);
  });

  it('stores real driver GPS locations, updates live bus status, and blocks other drivers', async () => {
    await runSeed({ silent: true });
    const marcus = await loginAs('marcus.driver@saferoad.edu');
    const elena = await loginAs('elena.driver@saferoad.edu');
    const claire = await loginAs('claire.parent@saferoad.edu');

    const tripsRes = await request(app)
      .get('/api/v1/trips')
      .set('Authorization', `Bearer ${marcus.token}`);
    expect(tripsRes.status).toBe(200);
    const marcusTrip = tripsRes.body.data[0];

    const scheduledTrip = await Trip.create({
      busId: marcusTrip.busId._id || marcusTrip.busId,
      routeId: marcusTrip.routeId._id || marcusTrip.routeId,
      driverId: marcus.user._id,
      status: 'scheduled',
      scheduledStartAt: new Date(Date.now() + 60_000),
      studentCheckins: []
    });
    const unconfirmed = await request(app)
      .post(`/api/v1/trips/${scheduledTrip._id}/start`)
      .set('Authorization', `Bearer ${marcus.token}`)
      .send({ busNumber: marcusTrip.busId.busNumber });
    expect(unconfirmed.status).toBe(401);
    expect(unconfirmed.body.error.code).toBe('DRIVER_TRIP_CONFIRMATION_REQUIRED');

    const confirm = vi.spyOn(passkeys, 'verifyTripAction').mockResolvedValueOnce(true).mockResolvedValueOnce(true);
    const proof = { challengeToken: 'test-device-confirmation', credential: { id: 'test-device' } };
    const wrongBusStart = await request(app)
      .post(`/api/v1/trips/${scheduledTrip._id}/start`)
      .set('Authorization', `Bearer ${marcus.token}`)
      .send({ ...proof, busNumber: 'SR-999' });
    expect(wrongBusStart.status).toBe(400);
    expect(wrongBusStart.body.error.code).toBe('SCAN_ASSIGNED_BUS');

    const correctBusNumber = marcusTrip.busId.busNumber;
    const startedTrip = await request(app)
      .post(`/api/v1/trips/${scheduledTrip._id}/start`)
      .set('Authorization', `Bearer ${marcus.token}`)
      .send({ ...proof, busNumber: correctBusNumber });
    expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ action: 'start', tripId: String(scheduledTrip._id) }));
    confirm.mockRestore();
    expect(startedTrip.status, JSON.stringify(startedTrip.body)).toBe(200);
    expect(startedTrip.body.data.trip.status).toBe('in_progress');

    const marcusBuses = await request(app)
      .get('/api/v1/buses')
      .set('Authorization', `Bearer ${marcus.token}`);
    expect(marcusBuses.status).toBe(200);
    expect(marcusBuses.body.data).toHaveLength(1);
    expect(String(marcusBuses.body.data[0]._id)).toBe(String(marcusTrip.busId._id || marcusTrip.busId));

    const cannotSchedule = await request(app)
      .post('/api/v1/trips')
      .set('Authorization', `Bearer ${marcus.token}`)
      .send({ busId: marcusTrip.busId._id || marcusTrip.busId, routeId: marcusTrip.routeId._id || marcusTrip.routeId });
    expect(cannotSchedule.status).toBe(403);

    // Elena cannot send location for Marcus's bus
    const wrongDriver = await request(app)
      .patch(`/api/v1/trips/${marcusTrip._id}/location`)
      .set('Authorization', `Bearer ${elena.token}`)
      .send({ lat: 18.5601, lng: 73.8782, speedKmh: 24 });
    expect(wrongDriver.status).toBe(403);

    const locationRes = await request(app)
      .patch(`/api/v1/trips/${marcusTrip._id}/location`)
      .set('Authorization', `Bearer ${marcus.token}`)
      .send({ lat: 18.5601, lng: 73.8782, speedKmh: 24, heading: 180 });
    expect(locationRes.status).toBe(200);
    expect(locationRes.body.data.trip.currentLocation.lat).toBe(18.5601);
    expect(locationRes.body.data.trip.currentStopOrder).toBe(2);

    const updatedBus = await Bus.findById(marcusTrip.busId);
    expect(updatedBus.status).toBe('active');
    expect(updatedBus.currentLocation.lng).toBe(73.8782);
    await Bus.updateOne({ _id: updatedBus._id }, { $set: { 'currentLocation.updatedAt': new Date(Date.now() - 121_000) } });
    const staleTracking = await request(app)
      .get('/api/v1/tracking/live')
      .set('Authorization', `Bearer ${marcus.token}`);
    expect(staleTracking.body.data.buses[0].status).toBe('inactive');
    expect(staleTracking.body.data.buses[0].telemetryStatus).toBe('offline');

    const mayaId = marcusTrip.studentCheckins[0].studentId;
    const checkinRes = await request(app)
      .patch(`/api/v1/trips/${marcusTrip._id}/checkins/${mayaId}`)
      .set('Authorization', `Bearer ${marcus.token}`)
      .send({ status: 'checked_in' });
    expect(checkinRes.status, JSON.stringify(checkinRes.body)).toBe(200);
    expect(checkinRes.body.data.trip.studentCheckins.find((entry) => String(entry.studentId._id) === String(mayaId)).status).toBe('checked_in');

    const pickupRes = await request(app)
      .patch(`/api/v1/trips/${marcusTrip._id}/checkins/${mayaId}`)
      .set('Authorization', `Bearer ${marcus.token}`)
      .send({ status: 'picked_up' });
    expect(pickupRes.status).toBe(200);

    const manifestIds = marcusTrip.studentCheckins.map((entry) => String(entry.studentId?._id || entry.studentId));
    const studentOffRoute = await Student.findOne({ _id: { $nin: manifestIds }, isActive: true }).lean();
    if (studentOffRoute) {
      const offRouteCheckin = await request(app)
        .patch(`/api/v1/trips/${marcusTrip._id}/checkins/${studentOffRoute._id}`)
        .set('Authorization', `Bearer ${marcus.token}`)
        .send({ status: 'picked_up' });
      expect(offRouteCheckin.status).toBe(403);
      expect(offRouteCheckin.body.error.code).toBe('STUDENT_NOT_ON_ROUTE');
    }

    // Claire receives notification for pickup
    const notifRes = await request(app)
      .get('/api/v1/notifications')
      .set('Authorization', `Bearer ${claire.token}`);
    expect(notifRes.status).toBe(200);
    expect(notifRes.body.meta.unreadCount).toBeGreaterThanOrEqual(2);
    const badge = await request(app).get('/api/v1/notifications?view=unread-count')
      .set('Authorization', `Bearer ${claire.token}`).expect(200);
    expect(badge.body.data).toEqual([]);
    expect(badge.body.meta.unreadCount).toBe(notifRes.body.meta.unreadCount);
  });

  it('returns paged assignment options only to school staff, without trip data', async () => {
    await runSeed({ silent: true });
    const manager = await loginAs('manager@saferoad.edu');
    const parent = await loginAs('claire.parent@saferoad.edu');
    for (const role of ['parent', 'driver']) {
      const url = `/api/v1/users?view=picker&role=${role}&approvalStatus=approved&limit=1`;
      await request(app).get(url).set('Authorization', `Bearer ${parent.token}`).expect(403);
      const { body } = await request(app).get(url).set('Authorization', `Bearer ${manager.token}`).expect(200);
      expect(body.data).toHaveLength(1);
      expect(Object.keys(body.data[0]).sort()).toEqual(['_id', 'email', 'name']);
      expect(body.meta.totalPages).toBe(body.meta.total);
    }
  });

  it('allows manager to create routes/buses and resolve incidents, while only admin can manage users/settings', async () => {
    await runSeed({ silent: true });
    const manager = await loginAs('manager@saferoad.edu');
    const admin = await loginAs('admin@saferoad.edu');

    const newRoute = await request(app)
      .post('/api/v1/routes')
      .set('Authorization', `Bearer ${manager.token}`)
      .send({
        name: 'Civic Center Express',
        code: 'RT-CIVIC-09',
        direction: 'morning_pickup',
        estimatedDurationMinutes: 25,
        stops: [
          { name: 'Civic Plaza', lat: 18.5250, lng: 73.8500, order: 1, scheduledOffsetMinutes: 0, stopType: 'pickup' },
          { name: 'SafeRoad School', lat: 18.5204, lng: 73.8567, order: 2, scheduledOffsetMinutes: 25, stopType: 'dropoff' }
        ]
      });
    expect(newRoute.status).toBe(201);
    expect(newRoute.body.data.code).toBe('RT-CIVIC-09');

    const newBus = await request(app)
      .post('/api/v1/buses')
      .set('Authorization', `Bearer ${manager.token}`)
      .send({
        busNumber: 'SR-204',
        plateNumber: '7XYZ204',
        capacity: 40,
        status: 'active',
        assignedRouteId: newRoute.body.data._id
      });
    expect(newBus.status).toBe(201);

    // Manager cannot update system settings or create users
    const managerCreateUser = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${manager.token}`)
      .send({
        name: 'Blocked User',
        email: 'blocked@saferoad.edu',
        password: 'Password123',
        role: 'driver'
      });
    expect(managerCreateUser.status).toBe(403);

    const adminCreateUser = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        name: 'New Driver',
        email: 'newdriver@saferoad.edu',
        password: 'Password123',
        role: 'driver'
      });
    expect(adminCreateUser.status).toBe(201);
  });

  it('keeps the route, stops and inactive status after separate edits and a fresh list request', async () => {
    await runSeed({ silent: true });
    const manager = await loginAs('manager@saferoad.edu');
    const auth = { Authorization: `Bearer ${manager.token}` };
    const routes = '/api/v1/routes';
    const buses = '/api/v1/buses';
    const { body: { data: route } } = await request(app).post(routes).set(auth).send({
      name: 'Station Road', code: 'RT-TEST-21', direction: 'morning_pickup',
      description: 'Use the east gate', estimatedDurationMinutes: 20, isActive: false,
      stops: [
        { name: 'Station', lat: 18.52, lng: 73.85, order: 1, scheduledOffsetMinutes: 0 },
        { name: 'School', lat: 18.53, lng: 73.86, order: 2, scheduledOffsetMinutes: 20 }
      ]
    }).expect(201);
    await request(app).patch(`${routes}/${route._id}`).set(auth).send({
      stops: [route.stops[0], { ...route.stops[1], _id: undefined, name: 'East gate' }]
    }).expect(200);
    const refreshed = await request(app).get(routes).set(auth)
      .query({ direction: 'morning_pickup', search: route.code }).expect(200);
    expect(refreshed.body.data).toMatchObject([{
      _id: route._id, description: 'Use the east gate', isActive: false,
      stops: [{ _id: route.stops[0]._id }, { _id: expect.any(String), name: 'East gate' }]
    }]);
    const { body: { data: bus } } = await request(app).post(buses).set(auth)
      .send({ busNumber: 'SR-TEST-21', plateNumber: 'KA01AA2222', capacity: 40, status: 'inactive' }).expect(201);
    await request(app).patch(`${buses}/${bus._id}`).set(auth).field('assignedRouteId', route._id).expect(200);
    await request(app).patch(`${buses}/${bus._id}`).set(auth).field('capacity', '41').expect(200);
    const result = await request(app).get(buses).set(auth)
      .query({ status: 'inactive', search: bus.busNumber }).expect(200);
    expect(result.body.data).toMatchObject([{
      _id: bus._id, capacity: 41, status: 'inactive', assignedRouteId: { _id: route._id }
    }]);
  });

  it('does not clear the student email or reactivate the student when changing routes', () => {
    expect(updateStudentSchema.parse({ routeId: null })).toEqual({ routeId: null });
  });

  it('lets an assigned driver safely adjust a scheduled trip manifest only', async () => {
    await runSeed({ silent: true });
    const marcus = await loginAs('marcus.driver@saferoad.edu');
    const elena = await loginAs('elena.driver@saferoad.edu');
    const tripsRes = await request(app).get('/api/v1/trips').set('Authorization', `Bearer ${marcus.token}`);
    const trip = tripsRes.body.data[0];
    const firstStudentId = trip.studentCheckins[0].studentId._id || trip.studentCheckins[0].studentId;
    await Trip.findByIdAndUpdate(trip._id, { $set: { status: 'scheduled' } });

    const forbidden = await request(app)
      .get(`/api/v1/trips/${trip._id}/eligible-students`)
      .set('Authorization', `Bearer ${elena.token}`);
    expect(forbidden.status).toBe(403);

    const removed = await request(app)
      .delete(`/api/v1/trips/${trip._id}/students/${firstStudentId}`)
      .set('Authorization', `Bearer ${marcus.token}`);
    expect(removed.status).toBe(200);
    expect(removed.body.data.trip.studentCheckins.some((entry) => String(entry.studentId._id) === String(firstStudentId))).toBe(false);

    const eligible = await request(app)
      .get(`/api/v1/trips/${trip._id}/eligible-students`)
      .set('Authorization', `Bearer ${marcus.token}`);
    expect(eligible.status).toBe(200);
    expect(eligible.body.data.some((student) => String(student._id) === String(firstStudentId))).toBe(true);

    const added = await request(app)
      .post(`/api/v1/trips/${trip._id}/students`)
      .set('Authorization', `Bearer ${marcus.token}`)
      .send({ studentId: firstStudentId });
    expect(added.status).toBe(200);
    expect(added.body.data.trip.studentCheckins.some((entry) => String(entry.studentId._id) === String(firstStudentId))).toBe(true);

    await Trip.findByIdAndUpdate(trip._id, { $set: { status: 'in_progress' } });
    const locked = await request(app)
      .post(`/api/v1/trips/${trip._id}/students`)
      .set('Authorization', `Bearer ${marcus.token}`)
      .send({ studentId: firstStudentId });
    expect(locked.status).toBe(409);
    expect(locked.body.error.code).toBe('ROSTER_LOCKED');
  });

  it('accepts parent behavior complaints and driver breakdown reports', async () => {
    await runSeed({ silent: true });
    const claire = await loginAs('claire.parent@saferoad.edu');
    const marcus = await loginAs('marcus.driver@saferoad.edu');

    const parentComplaint = await request(app)
      .post('/api/v1/incidents')
      .set('Authorization', `Bearer ${claire.token}`)
      .send({
        title: 'Loud argument at pickup stop',
        category: 'behavior',
        severity: 'medium',
        description: 'Students were arguing near the bus door.'
      });
    expect(parentComplaint.status).toBe(201);
    expect(parentComplaint.body.data.category).toBe('behavior');

    const driverReport = await request(app)
      .post('/api/v1/incidents')
      .set('Authorization', `Bearer ${marcus.token}`)
      .send({
        title: 'Hydraulic door warning light',
        category: 'breakdown',
        severity: 'high',
        description: 'Door sensor warning came on after stop 2.'
      });
    expect(driverReport.status).toBe(201);
    expect(driverReport.body.data.category).toBe('breakdown');
  });

  it('saves student pickup/drop-off coordinates and serves manager-only operations alerts', async () => {
    await runSeed({ silent: true });
    const admin = await loginAs('admin@saferoad.edu');
    const driver = await loginAs('marcus.driver@saferoad.edu');
    const roster = await request(app)
      .get('/api/v1/students?limit=10')
      .set('Authorization', `Bearer ${admin.token}`);
    const student = roster.body.data[0];
    const locationUpdate = await request(app)
      .patch(`/api/v1/students/${student._id}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        routeId: null,
        pickupLocation: { lat: 18.5250, lng: 73.8500, address: 'Civic Plaza' },
        dropoffLocation: { lat: 18.5204, lng: 73.8567, address: 'SafeRoad School' }
      });
    expect(locationUpdate.status).toBe(200);
    expect(locationUpdate.body.data.pickupLocation.lat).toBe(18.5250);
    expect(locationUpdate.body.data.dropoffLocation.address).toBe('SafeRoad School');

    const alerts = await request(app)
      .get('/api/v1/dashboard/alerts')
      .set('Authorization', `Bearer ${admin.token}`);
    expect(alerts.status).toBe(200);
    expect(Array.isArray(alerts.body.data.issues)).toBe(true);
    expect(alerts.body.data.idleTimeoutSeconds).toBe(120);
    expect(alerts.body.data).toMatchObject({
      moving: expect.any(Number), stopped: expect.any(Number), openIncidents: expect.any(Number)
    });
    expect(alerts.body.data.issues.find(issue => issue.type === 'unassigned_students')?.href).toBe('/roster');
    expect(alerts.body.data.issues.map((issue) => issue.type)).toContain('unassigned_students');
    expect(alerts.body.data.issues.map((issue) => issue.type)).toContain('route_overlap');

    const forbiddenAlerts = await request(app)
      .get('/api/v1/dashboard/alerts')
      .set('Authorization', `Bearer ${driver.token}`);
    expect(forbiddenAlerts.status).toBe(403);

    const forbiddenGeocoding = await request(app)
      .get('/api/v1/geocoding/search?q=Oakridge')
      .set('Authorization', `Bearer ${driver.token}`);
    expect(forbiddenGeocoding.status).toBe(403);
    const invalidGeocoding = await request(app)
      .get('/api/v1/geocoding/search?q=x')
      .set('Authorization', `Bearer ${admin.token}`);
    expect(invalidGeocoding.status).toBe(400);
  });
});
