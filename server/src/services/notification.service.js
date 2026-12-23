import { Notification } from '../models/Notification.js';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';
import { buildPaginationMeta, parsePagination } from '../utils/pagination.js';

export async function createNotificationsForUsers(recipientIds, payload) {
  const uniqueIds = [...new Set(recipientIds.filter(Boolean).map((id) => String(id)))];
  if (uniqueIds.length === 0) return [];

  const docs = uniqueIds.map((recipientId) => ({
    recipientId,
    type: payload.type,
    title: payload.title,
    message: payload.message,
    relatedTripId: payload.relatedTripId || null,
    relatedBusId: payload.relatedBusId || null,
    relatedIncidentId: payload.relatedIncidentId || null
  }));

  return Notification.insertMany(docs);
}

export async function listUserNotifications(userId, query) {
  const { page, limit, skip } = parsePagination(query);
  if (query.view === 'unread-count') {
    const unreadCount = await Notification.countDocuments({ recipientId: userId, isRead: false });
    return { items: [], meta: { unreadCount } };
  }
  const filter = { recipientId: userId };

  if (typeof query.isRead === 'boolean') {
    filter.isRead = query.isRead;
  }
  if (query.type) {
    filter.type = query.type;
  }

  if (env.DATABASE_PROVIDER === 'firestore' && !env.isTest) {
    // Firestore needs a composite index for recipient + createdAt sorting. Load
    // only this user's notices, then apply filters and paging in application
    // code so a new school does not need a console-side index setup step.
    const recipientNotifications = await Notification.find({ recipientId: userId }).lean();
    const filtered = recipientNotifications
      .filter((notification) => typeof query.isRead !== 'boolean' || notification.isRead === query.isRead)
      .filter((notification) => !query.type || notification.type === query.type)
      .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
    const items = filtered.slice(skip, skip + limit);
    const unreadCount = recipientNotifications.filter((notification) => !notification.isRead).length;
    return {
      items,
      meta: buildPaginationMeta({ page, limit, total: filtered.length, extra: { unreadCount } })
    };
  }

  const [items, total, unreadCount] = await Promise.all([
    Notification.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Notification.countDocuments(filter),
    Notification.countDocuments({ recipientId: userId, isRead: false })
  ]);

  return {
    items,
    meta: buildPaginationMeta({ page, limit, total, extra: { unreadCount } })
  };
}

export async function markNotificationRead(userId, notificationId) {
  const updated = await Notification.findOneAndUpdate(
    { _id: notificationId, recipientId: userId },
    { $set: { isRead: true, readAt: new Date() } },
    { returnDocument: 'after' }
  ).lean();

  if (!updated) {
    throw new ApiError(404, 'NOT_FOUND', 'Notification not found');
  }
  return updated;
}

export async function markAllNotificationsRead(userId) {
  const result = await Notification.updateMany(
    { recipientId: userId, isRead: false },
    { $set: { isRead: true, readAt: new Date() } }
  );
  return { modifiedCount: result.modifiedCount || 0 };
}
