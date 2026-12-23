import bcrypt from 'bcryptjs';
import { Bus } from '../models/Bus.js';
import { SystemSetting } from '../models/SystemSetting.js';
import { Student } from '../models/Student.js';
import { Notification } from '../models/Notification.js';
import { RefreshToken } from '../models/RefreshToken.js';
import { Trip } from '../models/Trip.js';
import { User } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { buildPaginationMeta, parsePagination } from '../utils/pagination.js';
import { sanitizeUser } from './auth.service.js';
import { normalizeIndianMobile } from '../utils/indianPhone.js';
import { logger } from '../config/logger.js';
import { env } from '../config/env.js';

export async function listUsers(query) {
  const { page, limit, skip } = parsePagination(query);
  const filter = {};

  if (query.role) filter.role = query.role;
  if (query.approvalStatus) filter.approvalStatus = query.approvalStatus;
  if (typeof query.isActive === 'boolean') filter.isActive = query.isActive;
  if (query.search) {
    const regex = new RegExp(query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ name: regex }, { email: regex }, { phone: regex }];
  }

  // Assignment forms need names and email addresses, not driver trip histories.
  if (query.view === 'picker') {
    const options = User.find(filter).select('_id name email').sort({ createdAt: -1 });
    if (env.DATABASE_PROVIDER === 'firestore') {
      // Filtered Firestore results are already sorted in memory by the adapter.
      const matches = await options.lean();
      return {
        items: matches.slice(skip, skip + limit),
        meta: buildPaginationMeta({ page, limit, total: matches.length })
      };
    }
    const [items, total] = await Promise.all([
      options.skip(skip).limit(limit).lean(),
      User.countDocuments(filter)
    ]);
    return { items, meta: buildPaginationMeta({ page, limit, total }) };
  }

  const usersPromise = env.DATABASE_PROVIDER === 'firestore'
    // Firestore needs a composite index for role + createdAt. Filter by role on
    // the server, then sort and page here so the admin picker still works even
    // before that optional index has finished building.
    ? User.find(filter).lean().then((items) => items
      .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
      .slice(skip, skip + limit))
    : User.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean();
  const [users, total] = await Promise.all([usersPromise, User.countDocuments(filter)]);

  // Batch driver bus/trip summaries in 2 queries (no N+1)
  const driverIds = users.filter((u) => u.role === 'driver').map((u) => u._id);
  const busByDriver = new Map();
  const tripCountByDriver = new Map();

  if (driverIds.length > 0) {
    const [buses, tripAgg] = await Promise.all([
      Bus.find({ driverId: { $in: driverIds } })
        .select('busNumber plateNumber driverId status')
        .lean(),
      Trip.aggregate([
        { $match: { driverId: { $in: driverIds } } },
        { $group: { _id: '$driverId', count: { $sum: 1 } } }
      ])
    ]);

    for (const b of buses) {
      busByDriver.set(String(b.driverId), b);
    }
    for (const row of tripAgg) {
      tripCountByDriver.set(String(row._id), row.count);
    }
  }

  const items = users.map((u) => {
    const clean = sanitizeUser(u);
    if (clean.role === 'driver') {
      clean.assignedBus = busByDriver.get(String(clean._id)) || null;
      clean.tripCount = tripCountByDriver.get(String(clean._id)) || 0;
    }
    return clean;
  });

  return {
    items,
    meta: buildPaginationMeta({ page, limit, total })
  };
}

export async function listAccountApprovals(status = 'pending') {
  const users = await User.find({ approvalStatus: status })
    .populate('registrationStudentId', 'fullName studentCode grade guardianMobile emergencyContact').lean();
  const requests = users.filter(isApplicant).sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt)).map(sanitizeUser);
  if (status !== 'pending') return requests;

  // Suggest only records with the registered guardian phone. Staff choose the child.
  const phones = [...new Set(requests.filter((r) => r.role === 'parent' && !r.registrationStudentId).map((r) => r.phone).filter(Boolean))];
  const matches = [];
  for (let i = 0; i < phones.length; i += 30) {
    matches.push(...await Student.find({ guardianMobile: { $in: phones.slice(i, i + 30) } })
      .select('fullName studentCode grade guardianMobile isActive').lean());
  }
  for (const request of requests) {
    if (request.role === 'parent' && !request.registrationStudentId) {
      request.matches = matches.filter((s) => s.isActive !== false && s.guardianMobile === request.phone);
    }
  }
  return requests;
}

function isApplicant(user) {
  return (user.role === 'driver' && user.accountType === 'school_driver') ||
    (user.role === 'parent' && user.accountType === 'school_parent') ||
    (user.role === 'student' && user.accountType === 'college_student');
}

export async function updateAccountApproval(id, status, reviewerId, studentCode) {
  const applicant = await User.findById(id).lean();
  if (!applicant || !isApplicant(applicant)) {
    throw new ApiError(404, 'APPROVAL_NOT_FOUND', 'Registration request not found');
  }
  if (applicant.approvalStatus === status) return sanitizeUser(applicant);
  const driver = applicant.role === 'driver';
  let student = null;
  if (!driver && applicant.registrationStudentId) {
    student = await Student.findById(applicant.registrationStudentId).lean();
  } else if (!driver && status === 'approved' && studentCode) {
    student = await Student.findOne({ studentCode }).lean();
  }
  if (!driver && status === 'approved') {
    if (!student || student.isActive === false || student.studentCode !== (applicant.registrationStudentCode || studentCode)) {
      throw new ApiError(409, 'ROSTER_RECORD_CHANGED', 'Choose an active student from the school records before approving.');
    }
    const mobile = normalizeIndianMobile(student.guardianMobile || student.emergencyContact?.phone);
    if (applicant.role === 'parent' && (!mobile || mobile !== normalizeIndianMobile(applicant.phone))) {
      throw new ApiError(409, 'GUARDIAN_MISMATCH', 'The mobile number does not match. Check the student record with the parent.');
    }
    if (applicant.role === 'parent' && !student.parentId) {
      await Student.updateOne(
        { _id: student._id, parentId: null },
        { $set: { parentId: applicant._id } }
      );
    }
    await Student.updateOne({ _id: student._id }, { $addToSet: { linkedAccountIds: applicant._id } });
  } else if (applicant.approvalStatus === 'approved' && student) {
    const linkedStudents = await Student.find({ linkedAccountIds: applicant._id }).select('_id parentId').lean();
    const studentsToUnlink = new Map([[String(student._id), student], ...linkedStudents.map((item) => [String(item._id), item])]);
    for (const linkedStudent of studentsToUnlink.values()) {
      await Student.updateOne({ _id: linkedStudent._id }, { $pull: { linkedAccountIds: applicant._id } });
      if (applicant.role === 'parent' && String(linkedStudent.parentId || '') === String(applicant._id)) {
        await Student.updateOne({ _id: linkedStudent._id, parentId: applicant._id }, { $set: { parentId: null } });
      }
    }
  }

  const updated = await User.findOneAndUpdate(
    { _id: id, approvalStatus: applicant.approvalStatus },
    { $set: {
      approvalStatus: status, approvalReviewedBy: reviewerId, approvalReviewedAt: new Date(),
      ...(student && status === 'approved' ? { registrationStudentId: student._id, registrationStudentCode: student.studentCode } : {})
    } },
    { returnDocument: 'after', runValidators: true }
  ).lean();
  if (!updated) throw new ApiError(409, 'REQUEST_CHANGED', 'Another staff member reviewed this request. Refresh the list.');
  await RefreshToken.updateMany({ userId: id, revokedAt: null }, { $set: { revokedAt: new Date() } });

  const stage = {
    pending: ['Waiting for school approval', 'The school will check your account request.'],
    approved: ['Account approved', 'Sign in again to open your account.'],
    rejected: ['Account not approved', 'Email or visit the school office and ask for another review.'],
    suspended: ['Account paused', 'Please contact the school office if you need help.']
  }[status];
  try {
    await Notification.create({
      recipientId: updated._id, type: 'account_status', title: stage[0], message: stage[1],
      relatedStudentId: student?._id || applicant.registrationStudentId || null
    });
  } catch (error) {
    logger.error({ err: error, userId: id }, 'Could not notify applicant about saved review');
  }
  return sanitizeUser(updated);
}

export async function createUserByAdmin(data) {
  const existing = await User.findOne({ email: data.email }).select('_id').lean();
  if (existing) {
    throw new ApiError(409, 'EMAIL_EXISTS', 'An account with this email already exists', {
      email: ['Email is already registered']
    });
  }

  const passwordHash = await bcrypt.hash(data.password, 10);
  const created = await User.create({
    name: data.name,
    email: data.email,
    passwordHash,
    role: data.role,
    phone: data.phone || '',
    isActive: data.isActive ?? true,
    driverMeta: data.driverMeta
  });

  return sanitizeUser(created);
}

export async function updateUserByAdmin(id, data) {
  const updated = await User.findByIdAndUpdate(
    id,
    { $set: data },
    { returnDocument: 'after', runValidators: true }
  ).lean();

  if (!updated) {
    throw new ApiError(404, 'NOT_FOUND', 'User not found');
  }
  return sanitizeUser(updated);
}

export async function getPlatformSettings() {
  let settings = await SystemSetting.findOne({ key: 'platform' }).lean();
  if (!settings) {
    settings = await SystemSetting.create({ key: 'platform' });
  }
  return settings;
}

export async function updatePlatformSettings(userId, data) {
  const updated = await SystemSetting.findOneAndUpdate(
    { key: 'platform' },
    { $set: { ...data, updatedBy: userId } },
    { returnDocument: 'after', upsert: true, runValidators: true }
  ).lean();
  return updated;
}
