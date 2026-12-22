import * as dashboardService from '../services/dashboard.service.js';
import * as userService from '../services/user.service.js';
import * as geocodingService from '../services/geocoding.service.js';
import { sendSuccess } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const dashboardSummary = asyncHandler(async (req, res) => {
  const summary = await dashboardService.getDashboardSummary(req.user);
  return sendSuccess(res, summary);
});

export const operationalAlerts = asyncHandler(async (_req, res) => {
  const alerts = await dashboardService.getAdminOperationalAlerts();
  return sendSuccess(res, alerts);
});

export const liveTracking = asyncHandler(async (req, res) => {
  const data = await dashboardService.getLiveTrackingData(req.user);
  return sendSuccess(res, data);
});

export const searchAddress = asyncHandler(async (req, res) => {
  const result = await geocodingService.searchAddress(req.query.q);
  return sendSuccess(res, result);
});

export const listUsers = asyncHandler(async (req, res) => {
  const { items, meta } = await userService.listUsers(req.query);
  return sendSuccess(res, items, 200, meta);
});

export const createUser = asyncHandler(async (req, res) => {
  const user = await userService.createUserByAdmin(req.body);
  return sendSuccess(res, user, 201);
});

export const updateUser = asyncHandler(async (req, res) => {
  const user = await userService.updateUserByAdmin(req.params.id, req.body);
  return sendSuccess(res, user);
});

export const listAccountApprovals = asyncHandler(async (req, res) => {
  const requests = await userService.listAccountApprovals(req.query.status);
  return sendSuccess(res, requests);
});

export const updateAccountApproval = asyncHandler(async (req, res) => {
  const user = await userService.updateAccountApproval(req.params.id, req.body.status, req.user._id, req.body.studentCode);
  return sendSuccess(res, user);
});

export const getSettings = asyncHandler(async (_req, res) => {
  const settings = await userService.getPlatformSettings();
  return sendSuccess(res, settings);
});

export const updateSettings = asyncHandler(async (req, res) => {
  const settings = await userService.updatePlatformSettings(req.user._id, req.body);
  return sendSuccess(res, settings);
});
