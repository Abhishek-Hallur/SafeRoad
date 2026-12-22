import { Bus } from '../models/Bus.js';
import { Incident } from '../models/Incident.js';
import { User } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { buildPaginationMeta, parsePagination } from '../utils/pagination.js';
import { createNotificationsForUsers } from './notification.service.js';
import { listActiveStudentsForAccount, listActiveStudentsForRoute } from './student-access.service.js';
import { deleteStoredImage, saveUploadedImage } from './file-storage.service.js';

export async function listIncidents(user, query) {
  const { page, limit, skip } = parsePagination(query);
  const filter = {};

  if (['parent', 'student'].includes(user.role)) {
    const children = await listActiveStudentsForAccount(user._id, { select: 'routeId' });
    const routeIds = children.map((c) => c.routeId).filter(Boolean);
    const buses = routeIds.length
      ? await Bus.find({ assignedRouteId: { $in: routeIds } }).select('_id').lean()
      : [];
    const busIds = buses.map((b) => b._id);
    filter.$or = [{ reportedBy: user._id }, ...(busIds.length ? [{ busId: { $in: busIds } }] : [])];
  } else if (user.role === 'driver') {
    const buses = await Bus.find({ driverId: user._id }).select('_id').lean();
    const busIds = buses.map((b) => b._id);
    filter.$or = [{ reportedBy: user._id }, ...(busIds.length ? [{ busId: { $in: busIds } }] : [])];
  }

  if (query.status) filter.status = query.status;
  if (query.severity) filter.severity = query.severity;
  if (query.category) filter.category = query.category;
  if (query.search) {
    const regex = new RegExp(query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const searchClause = [{ title: regex }, { description: regex }, { locationLabel: regex }];
    if (filter.$or) {
      filter.$and = [{ $or: filter.$or }, { $or: searchClause }];
      delete filter.$or;
    } else {
      filter.$or = searchClause;
    }
  }

  const [items, total] = await Promise.all([
    Incident.find(filter)
      .populate('reportedBy', 'name role email')
      .populate('busId', 'busNumber plateNumber')
      .populate('resolvedBy', 'name role')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Incident.countDocuments(filter)
  ]);

  return {
    items,
    meta: buildPaginationMeta({ page, limit, total })
  };
}

export async function createIncident(user, data, file) {
  const attachmentUrl = file ? await saveUploadedImage(file, 'incidents') : undefined;
  let created;
  try {
    created = await Incident.create({
      ...data,
      reportedBy: user._id,
      attachmentUrl
    });
  } catch (error) {
    await deleteStoredImage(attachmentUrl);
    throw error;
  }

  const managers = await User.find({
    role: { $in: ['manager', 'admin'] },
    isActive: true
  })
    .select('_id')
    .lean();

  const recipientIds = managers.map((m) => m._id);

  if (['high', 'critical'].includes(data.severity) && data.busId) {
    const bus = await Bus.findById(data.busId).select('assignedRouteId busNumber').lean();
    if (bus?.assignedRouteId) {
      const students = await listActiveStudentsForRoute(bus.assignedRouteId, { select: 'parentId linkedAccountIds' });
      recipientIds.push(...students.flatMap((s) => [s.parentId, ...(s.linkedAccountIds || [])]));
    }
  }

  await createNotificationsForUsers(recipientIds, {
    type: 'incident_alert',
    title: `[${data.severity.toUpperCase()}] ${data.title}`,
    message: data.description.slice(0, 220),
    relatedBusId: data.busId || null,
    relatedTripId: data.tripId || null,
    relatedIncidentId: created._id
  });

  return Incident.findById(created._id)
    .populate('reportedBy', 'name role email')
    .populate('busId', 'busNumber plateNumber')
    .lean();
}

export async function updateIncidentStatus(user, id, { status, resolutionNotes }) {
  const updates = {
    status,
    resolutionNotes: resolutionNotes || ''
  };

  if (status === 'resolved') {
    updates.resolvedBy = user._id;
    updates.resolvedAt = new Date();
  } else {
    updates.resolvedBy = null;
    updates.resolvedAt = null;
  }

  const updated = await Incident.findByIdAndUpdate(
    id,
    { $set: updates },
    { returnDocument: 'after', runValidators: true }
  )
    .populate('reportedBy', 'name role email')
    .populate('busId', 'busNumber plateNumber')
    .populate('resolvedBy', 'name role')
    .lean();

  if (!updated) {
    throw new ApiError(404, 'NOT_FOUND', 'Incident not found');
  }

  return updated;
}
