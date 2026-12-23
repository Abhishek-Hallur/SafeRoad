import { env } from '../config/env.js';
import * as authService from '../services/auth.service.js';
import * as passkeyService from '../services/passkey.service.js';
import { ApiError, sendSuccess } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const REFRESH_COOKIE_NAME = 'saferoad_refresh';

function setRefreshCookie(res, token) {
  res.cookie(REFRESH_COOKIE_NAME, token, {
    httpOnly: true,
    secure: env.cookieSecure,
    sameSite: 'lax',
    path: '/api/v1/auth',
    maxAge: env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000
  });
}

function clearRefreshCookie(res) {
  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    secure: env.cookieSecure,
    sameSite: 'lax',
    path: '/api/v1/auth'
  });
}

export const register = asyncHandler(async (req, res) => {
  const result = await authService.registerUser({
    ...req.body,
    email: String(req.firebaseIdentity.email || '').trim().toLowerCase(),
    firebaseUid: req.firebaseIdentity.uid
  });
  setRefreshCookie(res, result.refreshToken);
  return sendSuccess(res, { user: result.user, accessToken: result.accessToken }, 201);
});

export const firebaseSession = asyncHandler(async (req, res) => {
  const result = await authService.getUserByFirebaseIdentity({
    initialList: req.body?.initialList,
    uid: req.firebaseIdentity.uid,
    email: req.firebaseIdentity.email,
    emailVerified: req.firebaseIdentity.email_verified,
    authTime: req.firebaseIdentity.auth_time,
    signInProvider: req.firebaseIdentity.firebase?.sign_in_provider,
    name: req.firebaseIdentity.name
  });
  setRefreshCookie(res, result.refreshToken);
  res.set('Cache-Control', 'private, no-store');
  return sendSuccess(res, {
    user: result.user, accessToken: result.accessToken, initialList: result.initialList
  });
});

export const migrateFirebaseAccount = asyncHandler(async (req, res) => {
  const result = await authService.migrateLegacyAccount(req.body);
  return sendSuccess(res, result);
});

export const refresh = asyncHandler(async (req, res) => {
  const rawToken = req.cookies?.[REFRESH_COOKIE_NAME];
  const result = await authService.refreshSession(rawToken);
  setRefreshCookie(res, result.refreshToken);
  return sendSuccess(res, { user: result.user, accessToken: result.accessToken }, 200);
});

export const logout = asyncHandler(async (req, res) => {
  const rawToken = req.cookies?.[REFRESH_COOKIE_NAME];
  await authService.logoutSession(rawToken);
  clearRefreshCookie(res);
  return sendSuccess(res, { message: 'Logged out successfully' }, 200);
});

export const getMe = asyncHandler(async (req, res) => {
  const user = await authService.getUserProfile(req.user._id);
  return sendSuccess(res, { user });
});

export const getApprovalStatus = asyncHandler(async (req, res) => {
  const status = await authService.getApprovalStatus(req.user._id);
  return sendSuccess(res, status);
});

export const updateMe = asyncHandler(async (req, res) => {
  const user = await authService.updateUserProfile(req.user._id, req.body);
  return sendSuccess(res, { user });
});

export const uploadAvatar = asyncHandler(async (req, res) => {
  if (!req.file) {
    throw new ApiError(400, 'FILE_REQUIRED', 'Please select a JPEG, PNG, or WebP image', {
      avatar: ['Image file is required']
    });
  }
  const user = await authService.updateUserAvatar(req.user._id, req.file);
  return sendSuccess(res, { user });
});

export const deleteAvatar = asyncHandler(async (req, res) => {
  const user = await authService.removeUserAvatar(req.user._id);
  return sendSuccess(res, { user });
});

export const listPasskeys = asyncHandler(async (req, res) => {
  const passkeys = await passkeyService.listPasskeys(req.user._id);
  return sendSuccess(res, passkeys);
});

export const passkeyRegistrationOptions = asyncHandler(async (req, res) => {
  const result = await passkeyService.makeRegistrationOptions(req.user._id);
  return sendSuccess(res, result);
});

export const savePasskey = asyncHandler(async (req, res) => {
  const passkey = await passkeyService.saveRegistration(req.user._id, req.body);
  return sendSuccess(res, passkey, 201);
});

export const removePasskey = asyncHandler(async (req, res) => {
  const result = await passkeyService.removePasskey(req.user._id, req.params.credentialId);
  return sendSuccess(res, result);
});

export const passkeyAuthenticationOptions = asyncHandler(async (req, res) => {
  const result = await passkeyService.makeAuthenticationOptions(req.body.email);
  return sendSuccess(res, result);
});

export const passkeyAuthenticationVerify = asyncHandler(async (req, res) => {
  const result = await passkeyService.verifyAuthentication(req.body);
  return sendSuccess(res, result);
});

export const tripPasskeyOptions = asyncHandler(async (req, res) => {
  const result = await passkeyService.makeTripActionOptions(req.user._id, req.body.tripId, req.body.action);
  return sendSuccess(res, result);
});

export const changePassword = asyncHandler(async (req, res) => {
  await authService.changeUserPassword(req.user._id, req.body);
  clearRefreshCookie(res);
  return sendSuccess(res, { message: 'Password updated. Please log in again.' });
});

export const forgotPassword = asyncHandler(async (req, res) => {
  const result = await authService.requestPasswordReset(req.body.email);
  return sendSuccess(res, result);
});

export const resetPassword = asyncHandler(async (req, res) => {
  const result = await authService.resetUserPassword(req.body);
  return sendSuccess(res, result);
});
