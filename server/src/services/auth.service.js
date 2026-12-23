import fs from 'node:fs/promises';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { UPLOADS_DIR } from '../middleware/upload.js';
import { RefreshToken } from '../models/RefreshToken.js';
import { Notification } from '../models/Notification.js';
import { Student } from '../models/Student.js';
import { SystemSetting } from '../models/SystemSetting.js';
import { User } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { normalizeIndianMobile } from '../utils/indianPhone.js';
import { generateOpaqueToken, hashToken, signAccessToken } from '../utils/tokens.js';
import { deleteStoredImage, saveUploadedImage } from './file-storage.service.js';
import { listBuses } from './bus.service.js';
import { listRoutes } from './route.service.js';

const BCRYPT_ROUNDS = 10;

async function issueAuthTokens(user) {
  const accessToken = signAccessToken(user);
  const rawRefreshToken = generateOpaqueToken();
  const tokenHash = hashToken(rawRefreshToken);
  const expiresAt = new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);

  await RefreshToken.create({
    userId: user._id,
    tokenHash,
    statusOnly: Boolean(user.approvalStatus && user.approvalStatus !== 'approved'),
    expiresAt
  });

  return { accessToken, refreshToken: rawRefreshToken, expiresAt };
}

export function sanitizeUser(userDoc) {
  const obj = typeof userDoc.toObject === 'function' ? userDoc.toObject() : { ...userDoc };
  delete obj.passwordHash;
  delete obj.resetTokenHash;
  delete obj.resetTokenExpiresAt;
  delete obj.passkeys;
  delete obj.__v;
  return obj;
}

export async function registerUser({ name, email, firebaseUid, phone, applicantType, studentCode, childName, childClass, licenseNumber, relationshipToStudent, consent }) {
  if (!firebaseUid || !email) {
    throw new ApiError(401, 'FIREBASE_IDENTITY_REQUIRED', 'Please sign in before submitting your registration');
  }
  if (env.ADMIN_EMAILS.includes(email)) {
    throw new ApiError(403, 'STAFF_SIGN_IN', 'Use your approved school account to sign in with Google.');
  }
  const existing = await User.findOne({ email }).select('_id').lean();
  if (existing) {
    throw new ApiError(409, 'EMAIL_EXISTS', 'An account with this email already exists', {
      email: ['Email is already registered']
    });
  }

  const driver = applicantType === 'school_driver';
  // Older clients send a school ID. New requests can be matched by staff at review.
  let student;
  if (!driver && studentCode) {
    student = await Student.findOne({ studentCode })
      .select('_id fullName studentCode guardianMobile emergencyContact isActive').lean();
    const mobile = normalizeIndianMobile(student?.guardianMobile || student?.emergencyContact?.phone);
    if (!student || student.isActive === false || !mobile || mobile !== normalizeIndianMobile(phone)) {
      throw new ApiError(400, 'STUDENT_RECORD_MISMATCH', 'Check the student ID and mobile number with the school.');
    }
  }
  if (!consent) {
    throw new ApiError(400, 'CONSENT_REQUIRED', 'Consent is required before registration can be submitted');
  }

  const user = await User.create({
    name,
    email,
    firebaseUid,
    role: driver ? 'driver' : 'parent',
    phone,
    isActive: true,
    approvalStatus: 'pending',
    accountType: applicantType,
    ...(driver ? { driverMeta: { licenseNumber } } : {
      childName,
      childClass,
      registrationStudentId: student?._id,
      registrationStudentCode: student?.studentCode,
      relationshipToStudent: relationshipToStudent || 'Parent or guardian'
    }),
    consentAt: new Date(),
    consentVersion: 'transport-account-consent-v1'
  });

  try {
    const approvers = await User.find({ role: { $in: ['admin', 'manager'] } }).select('_id isActive').lean();
    const notice = { type: 'account_status', relatedStudentId: student?._id || null };
    await Notification.insertMany([
      { ...notice, recipientId: user._id, title: 'Request sent', message: 'Your school will review your request.' },
      ...approvers.filter((item) => item.isActive !== false).map(({ _id }) => ({
        ...notice, recipientId: _id,
        title: driver ? 'New driver account request' : 'New parent account request',
        message: `${user.name} has asked to join. Open Account requests to review.`
      }))
    ]);
  } catch (error) {
    logger.error({ err: error, userId: String(user._id) }, 'Could not notify staff about the saved request');
  }

  const tokens = await issueAuthTokens(user);
  return { user: sanitizeUser(user), ...tokens };
}

// Read the first page while issuing tokens, only after the normal account checks.
// A slow or unavailable list must not prevent sign-in. The page can fetch it itself.
async function initialTransportList(user, name) {
  if (user.approvalStatus !== 'approved' || !['manager', 'admin'].includes(user.role)) return;
  if (name !== 'buses' && name !== 'routes') return;
  const read = name === 'routes' ? listRoutes : listBuses;
  let timer;
  try {
    const result = await Promise.race([
      read(user, { page: 1, limit: 8 }),
      new Promise(resolve => { timer = setTimeout(resolve, 750); })
    ]);
    if (result) return { name, data: result.items, meta: result.meta };
  } catch (error) {
    logger.warn({ list: name, code: error.code }, 'Initial list unavailable, using normal page request');
  } finally {
    clearTimeout(timer);
  }
}

export async function getUserByFirebaseIdentity({ uid, email, emailVerified, authTime, name, initialList }) {
  const normalizedEmail = String(email || '').trim().toLowerCase();
  let user = await User.findOne({ firebaseUid: uid }).lean();
  if (!user && emailVerified && email) {
    user = await User.findOneAndUpdate(
      { email: normalizedEmail, $or: [{ firebaseUid: { $exists: false } }, { firebaseUid: null }] },
      { $set: { firebaseUid: uid }, $unset: { passwordHash: 1 } },
      { returnDocument: 'after' }
    ).lean();
  }
  if (!user && emailVerified && env.ADMIN_EMAILS.includes(normalizedEmail)) {
    const existing = await User.findOne({ email: normalizedEmail }).lean();
    if (existing && existing.firebaseUid && existing.firebaseUid !== uid) {
      throw new ApiError(409, 'ADMIN_ACCOUNT_ALREADY_LINKED', 'This admin email is linked to a different sign-in. Contact the system owner.');
    }
    user = existing
      ? await User.findOneAndUpdate(
        { _id: existing._id, $or: [{ firebaseUid: { $exists: false } }, { firebaseUid: null }, { firebaseUid: uid }] },
        { $set: { firebaseUid: uid, role: 'admin', isActive: true, approvalStatus: 'approved', ...(name ? { name } : {}) }, $unset: { passwordHash: 1 } },
        { returnDocument: 'after' }
      ).lean()
      : await User.create({
        name: String(name || normalizedEmail.split('@')[0] || 'School Admin').trim().slice(0, 80),
        email: normalizedEmail,
        firebaseUid: uid,
        role: 'admin',
        isActive: true,
        approvalStatus: 'approved'
      }).then((created) => created.toObject());
  }
  if (user && user.email.toLowerCase() === normalizedEmail && emailVerified && env.ADMIN_EMAILS.includes(normalizedEmail) && user.role !== 'admin') {
    user = await User.findOneAndUpdate(
      { _id: user._id, firebaseUid: uid },
      { $set: { role: 'admin', isActive: true, approvalStatus: 'approved', ...(name ? { name } : {}) } },
      { returnDocument: 'after' }
    ).lean();
  }
  if (!user && !emailVerified && normalizedEmail && (env.ADMIN_EMAILS.includes(normalizedEmail) || await User.findOne({ email: normalizedEmail }).select('_id').lean())) {
    throw new ApiError(403, 'VERIFY_SCHOOL_EMAIL', 'Use Google with this email or verify your email before signing in.');
  }
  if (!user || user.email.toLowerCase() !== normalizedEmail) {
    throw new ApiError(404, 'SCHOOL_ACCOUNT_NOT_FOUND', 'This email is not linked to a SafeRoad school account. Ask your school for help.');
  }
  if (!user.isActive) throw new ApiError(403, 'ACCOUNT_DISABLED', 'Your account has been deactivated');
  if (user.approvalStatus === 'approved' && user.approvalReviewedAt &&
      Number(authTime) < Math.floor(new Date(user.approvalReviewedAt).getTime() / 1000)) {
    throw new ApiError(403, 'SIGN_IN_AGAIN', 'Your account was approved. Please sign in again.');
  }
  const [tokens, list] = await Promise.all([issueAuthTokens(user), initialTransportList(user, initialList)]);
  return { user: sanitizeUser(user), ...tokens, initialList: list };
}

export async function migrateLegacyAccount({ email, password }) {
  const normalizedEmail = String(email || '').trim().toLowerCase();
  const user = await User.findOne({ email: normalizedEmail }).select('+passwordHash');
  if (!user || !user.passwordHash || !await bcrypt.compare(password, user.passwordHash)) {
    throw new ApiError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect');
  }
  if (!user.isActive) throw new ApiError(403, 'ACCOUNT_DISABLED', 'Your account has been deactivated');
  if (user.firebaseUid) throw new ApiError(409, 'ACCOUNT_ALREADY_LINKED', 'This account is already linked. Please sign in again.');

  const { getFirebaseAdminAuth } = await import('./firebase-admin.js');
  const firebase = getFirebaseAdminAuth();
  let firebaseUser;
  try {
    firebaseUser = await firebase.createUser({
      email: normalizedEmail,
      password,
      displayName: user.name,
      emailVerified: true,
      disabled: false
    });
  } catch (error) {
    if (error?.code === 'auth/email-already-exists') {
      throw new ApiError(409, 'FIREBASE_EMAIL_EXISTS', 'This email already has a Firebase login. Contact your school to link it safely.');
    }
    throw error;
  }

  const linked = await User.findOneAndUpdate(
    { _id: user._id, firebaseUid: { $exists: false } },
    { $set: { firebaseUid: firebaseUser.uid }, $unset: { passwordHash: 1 } },
    { returnDocument: 'after' }
  ).lean();
  if (!linked) {
    await firebase.deleteUser(firebaseUser.uid).catch(() => {});
    throw new ApiError(409, 'ACCOUNT_ALREADY_LINKED', 'This account changed while it was being linked. Please sign in again.');
  }
  const customToken = await firebase.createCustomToken(firebaseUser.uid);
  return { customToken };
}

export async function getApprovalStatus(userId) {
  const user = await User.findById(userId)
    .select('approvalStatus accountType registrationStudentCode updatedAt')
    .populate('registrationStudentId', 'fullName studentCode')
    .lean();
  if (!user) throw new ApiError(404, 'NOT_FOUND', 'Account not found');
  const [school, notices] = await Promise.all([
    SystemSetting.findOne({ key: 'platform' }).select('schoolName supportEmail supportPhone').lean(),
    Notification.find({ recipientId: userId, type: 'account_status' }).select('title message createdAt').lean()
  ]);
  const latestNotice = notices.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))[0];
  return { ...user, latestNotice, school };
}

export async function loginUser({ email, password }) {
  const user = await User.findOne({ email }).select('+passwordHash');
  if (!user) {
    throw new ApiError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
  }

  if (!user.isActive) {
    throw new ApiError(403, 'ACCOUNT_DISABLED', 'Your account has been deactivated');
  }

  const passwordMatches = await bcrypt.compare(password, user.passwordHash);
  if (!passwordMatches) {
    throw new ApiError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
  }

  const tokens = await issueAuthTokens(user);
  return { user: sanitizeUser(user), ...tokens };
}

export async function refreshSession(rawRefreshToken) {
  if (!rawRefreshToken) {
    throw new ApiError(401, 'UNAUTHORIZED', 'Refresh token is missing');
  }

  const tokenHash = hashToken(rawRefreshToken);
  const stored = await RefreshToken.findOne({ tokenHash });

  if (!stored || stored.revokedAt || stored.expiresAt <= new Date()) {
    throw new ApiError(401, 'INVALID_REFRESH_TOKEN', 'Session expired, please log in again');
  }

  const user = await User.findById(stored.userId).lean();
  if (!user || !user.isActive) {
    throw new ApiError(401, 'UNAUTHORIZED', 'Account is inactive or no longer exists');
  }

  if (stored.statusOnly && user.approvalStatus === 'approved') {
    throw new ApiError(401, 'SIGN_IN_AGAIN', 'Your account was approved. Please sign in again.');
  }
  stored.revokedAt = new Date();
  await stored.save();

  const tokens = await issueAuthTokens(user);
  return { user: sanitizeUser(user), ...tokens };
}

export async function logoutSession(rawRefreshToken) {
  if (!rawRefreshToken) return;
  const tokenHash = hashToken(rawRefreshToken);
  await RefreshToken.updateOne(
    { tokenHash, revokedAt: null },
    { $set: { revokedAt: new Date() } }
  );
}

export async function getUserProfile(userId) {
  const user = await User.findById(userId).lean();
  if (!user) {
    throw new ApiError(404, 'NOT_FOUND', 'User not found');
  }
  return sanitizeUser(user);
}

export async function updateUserProfile(userId, updates) {
  const user = await User.findByIdAndUpdate(
    userId,
    { $set: updates },
    { returnDocument: 'after', runValidators: true }
  ).lean();

  if (!user) {
    throw new ApiError(404, 'NOT_FOUND', 'User not found');
  }
  return sanitizeUser(user);
}

async function unlinkLocalUpload(uploadUrl) {
  if (!uploadUrl || !uploadUrl.startsWith('/uploads/')) return;
  const safeName = path.basename(uploadUrl);
  if (!safeName || safeName === '.' || safeName === '..') return;
  const filePath = path.join(UPLOADS_DIR, safeName);
  try {
    await fs.unlink(filePath);
  } catch {
    // Ignore missing files on disk during cleanup
  }
}

export async function updateUserAvatar(userId, file) {
  if (!file) {
    throw new ApiError(400, 'FILE_REQUIRED', 'Please choose an image file to upload', {
      avatar: ['Please select a JPEG, PNG, or WebP image']
    });
  }

  const existing = await User.findById(userId).select('avatarUrl').lean();
  if (!existing) {
    throw new ApiError(404, 'NOT_FOUND', 'User not found');
  }

  const nextAvatarUrl = await saveUploadedImage(file, 'avatars');
  let updated;
  try {
    updated = await User.findByIdAndUpdate(
      userId,
      { $set: { avatarUrl: nextAvatarUrl } },
      { returnDocument: 'after', runValidators: true }
    ).lean();
  } catch (error) {
    await deleteStoredImage(nextAvatarUrl);
    throw error;
  }

  if (existing.avatarUrl && existing.avatarUrl !== nextAvatarUrl) {
    await deleteStoredImage(existing.avatarUrl);
    await unlinkLocalUpload(existing.avatarUrl);
  }

  return sanitizeUser(updated);
}

export async function removeUserAvatar(userId) {
  const existing = await User.findById(userId).select('avatarUrl').lean();
  if (!existing) {
    throw new ApiError(404, 'NOT_FOUND', 'User not found');
  }

  const updated = await User.findByIdAndUpdate(
    userId,
    { $set: { avatarUrl: '' } },
    { returnDocument: 'after', runValidators: true }
  ).lean();

  if (existing.avatarUrl) {
    await deleteStoredImage(existing.avatarUrl);
    await unlinkLocalUpload(existing.avatarUrl);
  }

  return sanitizeUser(updated);
}

export async function changeUserPassword(userId, { currentPassword, newPassword }) {
  const user = await User.findById(userId).select('+passwordHash');
  if (!user) {
    throw new ApiError(404, 'NOT_FOUND', 'User not found');
  }

  const matches = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!matches) {
    throw new ApiError(400, 'INVALID_PASSWORD', 'Current password is incorrect', {
      currentPassword: ['Current password is incorrect']
    });
  }

  user.passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
  await user.save();

  await RefreshToken.updateMany(
    { userId: user._id, revokedAt: null },
    { $set: { revokedAt: new Date() } }
  );
}

export async function requestPasswordReset(email) {
  const user = await User.findOne({ email });
  if (!user) {
    return {
      message: 'If an account matches that email, password reset instructions have been generated.'
    };
  }

  const rawToken = generateOpaqueToken().slice(0, 32);
  user.resetTokenHash = hashToken(rawToken);
  user.resetTokenExpiresAt = new Date(Date.now() + 30 * 60 * 1000);
  await user.save();

  logger.info(
    {
      email: user.email,
      ...(env.isProd ? {} : { devResetToken: rawToken })
    },
    'Password reset requested'
  );

  return {
    message: 'If an account matches that email, password reset instructions have been generated.',
    ...(env.isProd ? {} : { devResetToken: rawToken })
  };
}

export async function resetUserPassword({ token, newPassword }) {
  const resetTokenHash = hashToken(token);
  const user = await User.findOne({
    resetTokenHash,
    resetTokenExpiresAt: { $gt: new Date() }
  }).select('+passwordHash +resetTokenHash +resetTokenExpiresAt');

  if (!user) {
    throw new ApiError(400, 'INVALID_RESET_TOKEN', 'Reset token is invalid or has expired', {
      token: ['Reset token is invalid or has expired']
    });
  }

  user.passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
  user.resetTokenHash = undefined;
  user.resetTokenExpiresAt = undefined;
  await user.save();

  await RefreshToken.updateMany(
    { userId: user._id, revokedAt: null },
    { $set: { revokedAt: new Date() } }
  );

  return { message: 'Password has been reset successfully' };
}
