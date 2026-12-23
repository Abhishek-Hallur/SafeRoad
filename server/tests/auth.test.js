import { del, put } from '@vercel/blob';
vi.mock('@vercel/blob', () => ({ put: vi.fn(), del: vi.fn() }));
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { firebaseTestToken, googleFirebaseTestToken, loginWithFirebase } from './firebase-auth-helpers.js';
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
import { Student } from '../src/models/Student.js';
import { Notification } from '../src/models/Notification.js';
import { Route } from '../src/models/Route.js';
import { User } from '../src/models/User.js';
import { env } from '../src/config/env.js';

describe('Health & Auth API', () => {
  it('only includes the requested first transport page for approved staff', async () => {
    await runSeed({ silent: true });
    const session = (email, initialList) => request(app).post('/api/v1/auth/firebase/session')
      .set('Authorization', `Bearer ${firebaseTestToken(email)}`).send({ initialList }).expect(200);
    const manager = 'manager@saferoad.edu';
    await loginWithFirebase(request, app, manager);
    for (const name of ['buses', 'routes']) {
      const response = await session(manager, name);
      expect(response.headers['cache-control']).toContain('no-store');
      const { initialList, accessToken } = response.body.data;
      const direct = await request(app).get(`/api/v1/${name}?limit=8`)
        .set('Authorization', `Bearer ${accessToken}`).expect(200);
      expect(initialList).toEqual({ name, ...direct.body });
    }
    expect((await session(manager, 'users')).body.data.initialList).toBeUndefined();
    for (const email of ['claire.parent@saferoad.edu', 'marcus.driver@saferoad.edu']) {
      await loginWithFirebase(request, app, email);
      expect((await session(email, 'routes')).body.data.initialList).toBeUndefined();
    }
    await User.updateOne({ email: manager }, { $set: { approvalStatus: 'pending' } });
    expect((await session(manager, 'buses')).body.data.initialList).toBeUndefined();
  });

  it('still signs in if the optional first page is unavailable', async () => {
    await runSeed({ silent: true });
    const email = 'manager@saferoad.edu';
    await loginWithFirebase(request, app, email);
    const query = vi.spyOn(Route, 'find').mockImplementationOnce(() => { throw new Error('offline'); });
    try {
      const response = await request(app).post('/api/v1/auth/firebase/session')
        .set('Authorization', `Bearer ${firebaseTestToken(email)}`).send({ initialList: 'routes' }).expect(200);
      expect(query).toHaveBeenCalledOnce();
      expect(response.body.data.accessToken).toBeTruthy();
      expect(response.body.data.initialList).toBeUndefined();
    } finally {
      query.mockRestore();
    }
  });

  it('returns 200 on /api/v1/health when connected', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('ok');
    expect(res.body.data.db).toBe('connected');
  });

  it('registers a parent account, prevents duplicate email, and strips passwordHash', async () => {
    await runSeed({ silent: true });
    const registration = { email: 'jordan@example.com' };
    const res = await request(app).post('/api/v1/auth/register').set('Authorization', `Bearer ${firebaseTestToken(registration.email)}`).send({
      name: 'Jordan Patil',
      ...registration,
      phone: '+91 98765 43210',
      applicantType: 'school_parent',
      studentCode: 'STU-1001',
      relationshipToStudent: 'Parent',
      consent: true
    });

    expect(res.status).toBe(201);
    expect(res.body.data.user.role).toBe('parent');
    expect(res.body.data.user.approvalStatus).toBe('pending');
    expect(res.body.data.user.passwordHash).toBeUndefined();
    expect(res.body.data.accessToken).toBeTruthy();
    expect(res.headers['set-cookie']).toBeDefined();

    const token = res.body.data.accessToken;
    const restricted = await request(app).get('/api/v1/parent/overview').set('Authorization', `Bearer ${token}`);
    expect(restricted.status).toBe(403);
    expect(restricted.body.error.code).toBe('ACCOUNT_RESTRICTED');

    const status = await request(app).get('/api/v1/auth/approval-status').set('Authorization', `Bearer ${token}`);
    expect(status.status).toBe(200);
    expect(status.body.data.approvalStatus).toBe('pending');

    const managerLogin = await loginWithFirebase(request, app, 'manager@saferoad.edu');
    const approved = await request(app).patch(`/api/v1/users/${res.body.data.user._id}/approval`)
      .set('Authorization', `Bearer ${managerLogin.body.data.accessToken}`)
      .send({ status: 'approved' });
    expect(approved.status).toBe(200);
    expect(approved.body.data.approvalStatus).toBe('approved');
    const oldSession = await request(app).get('/api/v1/parent/overview').set('Authorization', `Bearer ${token}`);
    expect(oldSession.status).toBe(403);
    const again = await loginWithFirebase(request, app, registration.email);
    const overview = await request(app).get('/api/v1/parent/overview').set('Authorization', `Bearer ${again.body.data.accessToken}`);
    expect(overview.status).toBe(200);
    expect(overview.body.data.children).toHaveLength(1);

    const dup = await request(app).post('/api/v1/auth/register').set('Authorization', `Bearer ${firebaseTestToken(registration.email)}`).send({
      name: 'Jordan Lee',
      ...registration,
      phone: '9876543210', applicantType: 'school_parent', studentCode: 'STU-1001', relationshipToStudent: 'Parent', consent: true
    });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('EMAIL_EXISTS');
    expect(dup.body.error.fields.email).toBeDefined();
  });

  it('validates input with standard error shape and blocks unmatched roster IDs', async () => {
    const res = await request(app).post('/api/v1/auth/register').set('Authorization', `Bearer ${firebaseTestToken('not-an-email')}`).send({
      name: 'A',
      email: 'not-an-email',
    });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.fields.email).toBeDefined();

    await runSeed({ silent: true });
    const mismatch = await request(app).post('/api/v1/auth/register').set('Authorization', `Bearer ${firebaseTestToken('riya@example.com')}`).send({
      name: 'Riya Joshi', email: 'riya@example.com', phone: '9876543000',
      applicantType: 'school_parent', studentCode: 'STU-1001', relationshipToStudent: 'Guardian', consent: true
    });
    expect(mismatch.status).toBe(400);
    expect(mismatch.body.error.code).toBe('STUDENT_RECORD_MISMATCH');

    const noConsent = await request(app).post('/api/v1/auth/register').set('Authorization', `Bearer ${firebaseTestToken('consent@example.com')}`).send({
      name: 'Riya Joshi', email: 'consent@example.com', phone: '9876543210',
      applicantType: 'school_parent', studentCode: 'STU-1001', relationshipToStudent: 'Guardian', consent: false
    });
    expect(noConsent.status).toBe(400);
    expect(noConsent.body.error.fields.consent).toBeDefined();
  });

  it('lets staff enroll a student before a parent account exists, then links the approved parent request', async () => {
    await runSeed({ silent: true });
    const manager = await loginWithFirebase(request, app, 'manager@saferoad.edu');
    const enrolled = await request(app)
      .post('/api/v1/students')
      .set('Authorization', `Bearer ${manager.body.data.accessToken}`)
      .send({
        fullName: 'Nisha Desai',
        studentEmail: ' NISHA.DESAI@SCHOOL.EXAMPLE ',
        guardianMobile: '+91 98765 43432',
        grade: ''
      });

    expect(enrolled.status, JSON.stringify(enrolled.body)).toBe(201);
    expect(enrolled.body.data.parentId).toBeNull();
    expect(enrolled.body.data.studentCode).toMatch(/^SR\d{8}$/);
    const studentCode = enrolled.body.data.studentCode;
    const secondEnrolled = await request(app)
      .post('/api/v1/students')
      .set('Authorization', `Bearer ${manager.body.data.accessToken}`)
      .send({ fullName: 'Ishaan Kulkarni', guardianMobile: '9876543433' });
    expect(secondEnrolled.status, JSON.stringify(secondEnrolled.body)).toBe(201);
    expect(secondEnrolled.body.data.studentCode).toMatch(/^SR\d{8}$/);
    expect(secondEnrolled.body.data.studentCode).not.toBe(studentCode);
    expect(enrolled.body.data.studentEmail).toBe('nisha.desai@school.example');
    expect(enrolled.body.data.guardianMobile).toBe('+91 98765 43432');

    const updatedEmail = await request(app)
      .patch(`/api/v1/students/${enrolled.body.data._id}`)
      .set('Authorization', `Bearer ${manager.body.data.accessToken}`)
      .send({ studentEmail: ' NISHA.UPDATED@SCHOOL.EXAMPLE ' });
    expect(updatedEmail.status, JSON.stringify(updatedEmail.body)).toBe(200);
    expect(updatedEmail.body.data.studentEmail).toBe('nisha.updated@school.example');

    const invalidEmail = await request(app)
      .post('/api/v1/students')
      .set('Authorization', `Bearer ${manager.body.data.accessToken}`)
      .send({
        fullName: 'Invalid Email Student',
        studentCode: 'STU-9091',
        studentEmail: 'not-an-email',
        guardianMobile: '9876543432'
      });
    expect(invalidEmail.status).toBe(400);
    expect(invalidEmail.body.error.fields.studentEmail).toBeDefined();

    const signup = await request(app)
      .post('/api/v1/auth/register')
      .set('Authorization', `Bearer ${firebaseTestToken('kavita@example.com')}`)
      .send({
        name: 'Kavita Desai',
        email: 'kavita@example.com',
        phone: '+91 98765 43432',
        applicantType: 'school_parent',
        studentCode,
        relationshipToStudent: 'Mother',
        consent: true
      });
    expect(signup.status, JSON.stringify(signup.body)).toBe(201);
    expect(signup.body.data.user.approvalStatus).toBe('pending');
    expect(signup.body.data.user.email).toBe('kavita@example.com');
    const adminNotice = await Notification.findOne({ recipientId: manager.body.data.user._id, title: 'New parent account request' }).lean();
    expect(adminNotice).toBeTruthy();
    const approvalQueue = await request(app)
      .get('/api/v1/users/approvals?status=pending')
      .set('Authorization', `Bearer ${manager.body.data.accessToken}`);
    expect(approvalQueue.status, JSON.stringify(approvalQueue.body)).toBe(200);
    const pendingRequest = approvalQueue.body.data.find((user) => user._id === signup.body.data.user._id);
    expect(pendingRequest.registrationStudentId.guardianMobile).toBe('+91 98765 43432');
    expect(pendingRequest.consentAt).toBeTruthy();

    const approved = await request(app)
      .patch(`/api/v1/users/${signup.body.data.user._id}/approval`)
      .set('Authorization', `Bearer ${manager.body.data.accessToken}`)
      .send({ status: 'approved' });
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);

    const savedStudent = await Student.findOne({ studentCode }).lean();
    expect(savedStudent.studentEmail).toBe('nisha.updated@school.example');
    expect(savedStudent.guardianMobile).toBe('+91 98765 43432');
    expect(String(savedStudent.parentId)).toBe(String(signup.body.data.user._id));

    const again = await loginWithFirebase(request, app, 'kavita@example.com');
    const overview = await request(app)
      .get('/api/v1/parent/overview')
      .set('Authorization', `Bearer ${again.body.data.accessToken}`);
    expect(overview.status).toBe(200);
    expect(overview.body.data.children.map((entry) => entry.student.fullName)).toContain('Nisha Desai');
  });

  it('lets a parent register directly with Google and the student ID and mobile saved by the school', async () => {
    await runSeed({ silent: true });
    // Older student documents only have the emergency-contact number.
    await Student.updateOne({ studentCode: 'STU-1001' }, { $unset: { guardianMobile: 1 } });
    const manager = await loginWithFirebase(request, app, 'manager@saferoad.edu');
    const parentEmail = 'parent.google@example.com';
    const routeList = await request(app).get('/api/v1/routes?limit=50')
      .set('Authorization', `Bearer ${manager.body.data.accessToken}`);
    expect(routeList.status).toBe(200);
    const assignedRouteId = routeList.body.data[0]._id;
    const enrolled = await request(app)
      .post('/api/v1/students')
      .set('Authorization', `Bearer ${manager.body.data.accessToken}`)
      .send({ fullName: 'Anaya Kulkarni', studentCode: 'STU-9201', guardianMobile: '9876543432', grade: 'Grade 4', routeId: assignedRouteId, emergencyContact: { name: 'Kavita Kulkarni', phone: '9876543432', relation: 'Parent' } });
    expect(enrolled.status, JSON.stringify(enrolled.body)).toBe(201);

    const signup = await request(app)
      .post('/api/v1/auth/register')
      .set('Authorization', `Bearer ${googleFirebaseTestToken(parentEmail)}`)
      .send({ name: 'Kavita Kulkarni', email: parentEmail, phone: '9876543432', applicantType: 'school_parent', studentCode: 'STU-9201', relationshipToStudent: 'Mother', consent: true });
    expect(signup.status, JSON.stringify(signup.body)).toBe(201);
    expect(signup.body.data.user.approvalStatus).toBe('pending');
    const adminNotice = await Notification.findOne({ recipientId: manager.body.data.user._id, title: 'New parent account request' }).lean();
    expect(adminNotice).toBeTruthy();

    const approved = await request(app)
      .patch(`/api/v1/users/${signup.body.data.user._id}/approval`)
      .set('Authorization', `Bearer ${manager.body.data.accessToken}`)
      .send({ status: 'approved' });
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);
    const savedStudent = await Student.findOne({ studentCode: 'STU-9201' }).lean();
    expect(String(savedStudent.parentId)).toBe(String(signup.body.data.user._id));

    const fresh = await loginWithFirebase(request, app, parentEmail);
    const previousProvider = env.DATABASE_PROVIDER;
    env.DATABASE_PROVIDER = 'firestore';
    try {
      const overview = await request(app).get('/api/v1/parent/overview')
        .set('Authorization', `Bearer ${fresh.body.data.accessToken}`);
      expect(overview.status, JSON.stringify(overview.body)).toBe(200);
      expect(overview.body.data.children.map((entry) => entry.student.fullName)).toContain('Anaya Kulkarni');
      const routes = await request(app).get('/api/v1/routes?limit=50')
        .set('Authorization', `Bearer ${fresh.body.data.accessToken}`);
      expect(routes.status, JSON.stringify(routes.body)).toBe(200);
      expect(routes.body.data.some((route) => route._id === assignedRouteId)).toBe(true);
      const buses = await request(app).get('/api/v1/buses?limit=50')
        .set('Authorization', `Bearer ${fresh.body.data.accessToken}`);
      expect(buses.status, JSON.stringify(buses.body)).toBe(200);
      expect(buses.body.data.length).toBeGreaterThan(0);
      const live = await request(app).get('/api/v1/tracking/live')
        .set('Authorization', `Bearer ${fresh.body.data.accessToken}`);
      expect(live.status, JSON.stringify(live.body)).toBe(200);
    } finally {
      env.DATABASE_PROVIDER = previousProvider;
    }
  });
  it('loads admin parent and approval lists without Firestore composite sort indexes', async () => {
    await runSeed({ silent: true });
    const manager = await loginWithFirebase(request, app, 'manager@saferoad.edu');
    const signup = await request(app)
      .post('/api/v1/auth/register')
      .set('Authorization', `Bearer ${firebaseTestToken('index-check@example.com')}`)
      .send({
        name: 'Index Check Parent', email: 'index-check@example.com', phone: '9876543210',
        applicantType: 'school_parent', studentCode: 'STU-1001', relationshipToStudent: 'Parent', consent: true
      });
    expect(signup.status).toBe(201);
    const previousProvider = env.DATABASE_PROVIDER;
    env.DATABASE_PROVIDER = 'firestore';
    try {
      const result = await request(app)
        .get('/api/v1/users?role=parent&limit=50')
        .set('Authorization', `Bearer ${manager.body.data.accessToken}`);
      expect(result.status, JSON.stringify(result.body)).toBe(200);
      expect(result.body.data.length).toBeGreaterThan(0);
      expect(result.body.data.every((user) => user.role === 'parent')).toBe(true);
      const approvals = await request(app)
        .get('/api/v1/users/approvals?status=pending')
        .set('Authorization', `Bearer ${manager.body.data.accessToken}`);
      expect(approvals.status, JSON.stringify(approvals.body)).toBe(200);
      expect(approvals.body.data.some((user) => user._id === signup.body.data.user._id)).toBe(true);
    } finally {
      env.DATABASE_PROVIDER = previousProvider;
    }
  });

  it('keeps rejected and suspended accounts on the status-only path and records a status notification', async () => {
    await runSeed({ silent: true });
    const signup = await request(app).post('/api/v1/auth/register').set('Authorization', `Bearer ${firebaseTestToken('review@example.com')}`).send({
      name: 'Riya Joshi', email: 'review@example.com', phone: '9876543210',
      applicantType: 'school_parent', studentCode: 'STU-1001', relationshipToStudent: 'Guardian', consent: true
    });
    const manager = await loginWithFirebase(request, app, 'manager@saferoad.edu');
    const reject = await request(app).patch(`/api/v1/users/${signup.body.data.user._id}/approval`)
      .set('Authorization', `Bearer ${manager.body.data.accessToken}`).send({ status: 'rejected' });
    expect(reject.status).toBe(200);
    expect(reject.body.data.approvalStatus).toBe('rejected');
    const blocked = await request(app).get('/api/v1/parent/overview').set('Authorization', `Bearer ${signup.body.data.accessToken}`);
    expect(blocked.status).toBe(403);
    const status = await request(app).get('/api/v1/auth/approval-status').set('Authorization', `Bearer ${signup.body.data.accessToken}`);
    expect(status.body.data.approvalStatus).toBe('rejected');
    expect(status.body.data.latestNotice.title).toMatch(/not approved/i);
    const suspended = await request(app).patch(`/api/v1/users/${signup.body.data.user._id}/approval`)
      .set('Authorization', `Bearer ${manager.body.data.accessToken}`).send({ status: 'suspended' });
    expect(suspended.status).toBe(200);
    expect(suspended.body.data.approvalStatus).toBe('suspended');
  });

  it('rejects college self-registration', async () => {
    const signup = await request(app).post('/api/v1/auth/register')
      .set('Authorization', `Bearer ${firebaseTestToken('college@example.com')}`)
      .send({ name: 'Aarohi Patil', email: 'college@example.com', phone: '9876543210', applicantType: 'college_student', studentCode: 'STU-1001', consent: true });
    expect(signup.status).toBe(400);
  });
  it('creates a Firebase-linked session, refreshes it, and removes legacy password endpoints', async () => {
    await runSeed({ silent: true });

    const agent = request.agent(app);
    const seeded = await loginWithFirebase(agent, app, 'claire.parent@saferoad.edu');
    const loginRes = seeded;
    expect(loginRes.status).toBe(200);
    const token1 = loginRes.body.data.accessToken;

    const meRes = await agent
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${token1}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.user.email).toBe('claire.parent@saferoad.edu');

    const refreshRes = await agent.post('/api/v1/auth/refresh');
    expect(refreshRes.status).toBe(200);
    expect(refreshRes.body.data.accessToken).toBeTruthy();

    const legacyLogin = await request(app).post('/api/v1/auth/login').send({ email: 'claire.parent@saferoad.edu', password: 'unused-test-input' });
    expect(legacyLogin.status).toBe(404);
    const legacyReset = await request(app).post('/api/v1/auth/reset-password').send({ token: 'unused-token', newPassword: 'NewSafePassword99' });
    expect(legacyReset.status).toBe(404);
  });

  it('links a verified Google identity to its matching school account', async () => {
    await runSeed({ silent: true });
    const googleSession = await request(app)
      .post('/api/v1/auth/firebase/session')
      .set('Authorization', `Bearer ${googleFirebaseTestToken('claire.parent@saferoad.edu')}`);

    expect(googleSession.status).toBe(200);
    expect(googleSession.body.data.user.email).toBe('claire.parent@saferoad.edu');
    expect(googleSession.body.data.accessToken).toBeTruthy();
  });

  it('rejects missing, invalid, and expired tokens', async () => {
    const noAuth = await request(app).get('/api/v1/auth/me');
    expect(noAuth.status).toBe(401);
    expect(noAuth.body.error.code).toBe('UNAUTHORIZED');

    const expiredToken = jwt.sign(
      { sub: '507f1f77bcf86cd799439011', role: 'parent', email: 'x@y.com' },
      process.env.JWT_ACCESS_SECRET,
      { expiresIn: '-10s' }
    );
    const expiredRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${expiredToken}`);
    expect(expiredRes.status).toBe(401);
    expect(expiredRes.body.error.code).toBe('TOKEN_EXPIRED');
  });

  it('uses the saved role even when the opposite sign-in button was used', async () => {
    await runSeed({ silent: true });
    for (const [email, role] of [['admin@saferoad.edu', 'admin'], ['claire.parent@saferoad.edu', 'parent'], ['marcus.driver@saferoad.edu', 'driver']]) {
      for (const portal of ['parent', 'driver']) {
        const response = await request(app).post('/api/v1/auth/firebase/session')
          .set('Authorization', 'Bearer ' + googleFirebaseTestToken(email)).send({ portal });
        expect(response.status).toBe(200);
        expect(response.body.data.user.role).toBe(role);
        const staff = await request(app).get('/api/v1/users/approvals').set('Authorization', 'Bearer ' + response.body.data.accessToken);
        expect(staff.status).toBe(role === 'admin' ? 200 : 403);
      }
    }
  });

  it('supports driver review and fresh login', async () => {
    await runSeed({ silent: true });
    const email = 'new.driver@example.com';
    const identity = 'Bearer ' + googleFirebaseTestToken(email);
    const session = () => request(app).post('/api/v1/auth/firebase/session').set('Authorization', identity);
    expect((await session()).body.error.code).toBe('SCHOOL_ACCOUNT_NOT_FOUND');
    const signup = (details) => request(app).post('/api/v1/auth/register').set('Authorization', identity)
      .send({ name: 'Manoj Patil', email, phone: '9876543210', applicantType: 'school_driver', consent: true, ...details });
    expect((await signup({})).status).toBe(400);
    const res = await signup({ licenseNumber: 'KA01 20200000001', role: 'admin', approvalStatus: 'approved' });
    expect(res.status, JSON.stringify(res.body.error)).toBe(201);
    expect(res.body.data.user).toMatchObject({ role: 'driver', approvalStatus: 'pending' });
    const pending = 'Bearer ' + res.body.data.accessToken;
    const id = res.body.data.user._id;
    const live = (token) => request(app).get('/api/v1/tracking/live').set('Authorization', token);
    expect((await live(pending)).status).toBe(403);
    expect((await request(app).patch('/api/v1/auth/me').set('Authorization', pending).send({ name: 'Changed' })).status).toBe(403);
    const manager = await loginWithFirebase(request, app, 'manager@saferoad.edu');
    const staff = 'Bearer ' + manager.body.data.accessToken;
    const list = await request(app).get('/api/v1/users/approvals').set('Authorization', staff);
    expect(list.body.data.find(r => r._id === id).driverMeta.licenseNumber).toBe('KA01 20200000001');
    for (const status of ['rejected', 'pending', 'approved']) {
      const review = await request(app).patch('/api/v1/users/' + id + '/approval').set('Authorization', staff).send({ status });
      expect(review.status, JSON.stringify(review.body.error)).toBe(200);
      expect(review.body.data.approvalStatus).toBe(status);
      const check = await request(app).get('/api/v1/auth/approval-status').set('Authorization', pending);
      expect(check.body.data.approvalStatus).toBe(status);
      expect((await live(pending)).status).toBe(403);
    }
    const fresh = await session();
    expect(fresh.body.data.user.role).toBe('driver');
    expect((await live('Bearer ' + fresh.body.data.accessToken)).status).toBe(200);
  });

  it('accepts child name and class and requires school confirmation of a matching child', async () => {
    await runSeed({ silent: true });
    const email = 'new.parent@example.com';
    const identity = 'Bearer ' + firebaseTestToken(email);
    const signup = await request(app).post('/api/v1/auth/register').set('Authorization', identity)
      .send({ email, name: 'Riya Patil', phone: '9876543210', applicantType: 'school_parent', consent: true, childName: 'Asha Patil', childClass: '4 A' });
    expect(signup.status, JSON.stringify(signup.body.error)).toBe(201);
    const id = signup.body.data.user._id;
    const manager = await loginWithFirebase(request, app, 'manager@saferoad.edu');
    const staff = 'Bearer ' + manager.body.data.accessToken;
    const approve = studentCode => request(app).patch('/api/v1/users/' + id + '/approval').set('Authorization', staff).send({ status: 'approved', studentCode });
    expect((await approve()).status).toBe(409);
    await Student.create({ studentCode: 'STU-9999', fullName: 'Asha Patil', guardianMobile: '+91 98765 43211' });
    expect((await approve('STU-9999')).status).toBe(409);
    await Student.updateOne({ studentCode: 'STU-9999' }, { $set: { guardianMobile: '+91 98765 43210' } });
    const list = await request(app).get('/api/v1/users/approvals').set('Authorization', staff);
    expect(list.body.data.find(r => r._id === id).matches.some(s => s.studentCode === 'STU-9999')).toBe(true);
    expect((await approve('STU-9999')).status).toBe(200);
    const fresh = await request(app).post('/api/v1/auth/firebase/session').set('Authorization', identity);
    const overview = await request(app).get('/api/v1/parent/overview').set('Authorization', 'Bearer ' + fresh.body.data.accessToken);
    expect(overview.body.data.children.map(c => c.student.studentCode)).toEqual(['STU-9999']);
  });

  it('uploads and removes a profile avatar image', async ({ onTestFinished }) => {
    const previousToken = env.BLOB_READ_WRITE_TOKEN;
    env.BLOB_READ_WRITE_TOKEN = 'test-blob-token';
    put.mockImplementation(async (objectName) => ({
      url: `https://test-store.public.blob.vercel-storage.com/${objectName}`
    }));
    del.mockResolvedValue(undefined);
    onTestFinished(() => {
      env.BLOB_READ_WRITE_TOKEN = previousToken;
      put.mockReset();
      del.mockReset();
    });
    await runSeed({ silent: true });
    const loginRes = await loginWithFirebase(request, app, 'claire.parent@saferoad.edu');
    const token = loginRes.body.data.accessToken;

    // 1x1 PNG buffer
    const pngBuffer = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      'base64'
    );

    const uploadRes = await request(app)
      .post('/api/v1/auth/me/avatar')
      .set('Authorization', `Bearer ${token}`)
      .attach('avatar', pngBuffer, { filename: 'avatar.png', contentType: 'image/png' });

    expect(uploadRes.status).toBe(200);
    const uploadedUrl = uploadRes.body.data.user.avatarUrl;
    const url = new URL(uploadedUrl);
    expect(url.hostname).toBe('test-store.public.blob.vercel-storage.com');
    expect(url.pathname).toMatch(/^\/avatars\/.+\.png$/);
    expect(put).toHaveBeenCalledWith(
      expect.stringMatching(/^avatars\/.+\.png$/),
      pngBuffer,
      expect.objectContaining({
        access: 'public',
        contentType: 'image/png',
        token: 'test-blob-token'
      })
    );

    const badTypeRes = await request(app)
      .post('/api/v1/auth/me/avatar')
      .set('Authorization', `Bearer ${token}`)
      .attach('avatar', Buffer.from('hello'), { filename: 'bad.txt', contentType: 'text/plain' });

    expect(badTypeRes.status).toBe(400);
    expect(badTypeRes.body.error.code).toBe('INVALID_FILE_TYPE');

    const delRes = await request(app)
      .delete('/api/v1/auth/me/avatar')
      .set('Authorization', `Bearer ${token}`);

    expect(delRes.status).toBe(200);
    expect(delRes.body.data.user.avatarUrl).toBe('');
    expect(del).toHaveBeenCalledWith(uploadedUrl, { token: 'test-blob-token' });
  });
});
