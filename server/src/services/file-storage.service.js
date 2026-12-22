import { randomUUID } from 'node:crypto';
import { getStorage } from 'firebase-admin/storage';
import { env } from '../config/env.js';
import { getFirebaseAdminApp } from './firebase-admin.js';
import { ApiError } from '../utils/ApiError.js';

const MIME_TO_EXT = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp'
};

export async function saveUploadedImage(file, folder) {
  if (!file?.buffer || !file.mimetype) {
    throw new ApiError(400, 'FILE_REQUIRED', 'Choose a JPEG, PNG, or WebP image first.');
  }
  if (!env.FIREBASE_STORAGE_BUCKET) {
    throw new ApiError(503, 'FILE_STORAGE_NOT_CONFIGURED', 'Image storage is not ready. Ask the school administrator to finish setup.');
  }

  const safeFolder = String(folder || 'files').replace(/[^a-z0-9-]/gi, '-');
  const objectName = `${safeFolder}/${Date.now()}-${randomUUID()}${MIME_TO_EXT[file.mimetype] || '.bin'}`;
  const downloadToken = randomUUID();
  const bucket = getStorage(getFirebaseAdminApp()).bucket(env.FIREBASE_STORAGE_BUCKET);
  const object = bucket.file(objectName);

  try {
    await object.save(file.buffer, {
      resumable: false,
      metadata: {
        contentType: file.mimetype,
        cacheControl: 'public, max-age=31536000, immutable',
        metadata: { firebaseStorageDownloadTokens: downloadToken }
      }
    });
  } catch {
    throw new ApiError(503, 'FILE_STORAGE_UNAVAILABLE', 'The image could not be saved. Please try again or ask the school office for help.');
  }

  return `https://firebasestorage.googleapis.com/v0/b/${encodeURIComponent(bucket.name)}/o/${encodeURIComponent(objectName)}?alt=media&token=${downloadToken}`;
}

export async function deleteStoredImage(downloadUrl) {
  if (!downloadUrl || !env.FIREBASE_STORAGE_BUCKET) return;
  try {
    const url = new URL(downloadUrl);
    if (url.hostname !== 'firebasestorage.googleapis.com') return;
    const bucketMarker = '/b/';
    const bucketStart = url.pathname.indexOf(bucketMarker);
    const objectMarker = '/o/';
    const objectStart = url.pathname.indexOf(objectMarker);
    if (bucketStart < 0 || objectStart < 0) return;
    const urlBucket = decodeURIComponent(url.pathname.slice(bucketStart + bucketMarker.length, objectStart));
    if (urlBucket !== env.FIREBASE_STORAGE_BUCKET) return;
    const objectName = decodeURIComponent(url.pathname.slice(objectStart + objectMarker.length));
    await getStorage(getFirebaseAdminApp())
      .bucket(env.FIREBASE_STORAGE_BUCKET)
      .file(objectName)
      .delete({ ignoreNotFound: true });
  } catch {
    // Old links may point to local uploads; missing cleanup should not block a profile or record update.
  }
}
