import { randomUUID } from 'node:crypto';
import { del, put } from '@vercel/blob';
import { env } from '../config/env.js';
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
  if (!env.BLOB_READ_WRITE_TOKEN) {
    throw new ApiError(503, 'FILE_STORAGE_NOT_CONFIGURED', 'Image storage is not ready. Ask the school administrator to finish setup.');
  }

  const safeFolder = String(folder || 'files').replace(/[^a-z0-9-]/gi, '-');
  const objectName = `${safeFolder}/${Date.now()}-${randomUUID()}${MIME_TO_EXT[file.mimetype] || '.bin'}`;

  try {
    const blob = await put(objectName, file.buffer, {
      access: 'public',
      addRandomSuffix: false,
      contentType: file.mimetype,
      cacheControlMaxAge: 31536000,
      token: env.BLOB_READ_WRITE_TOKEN
    });
    return blob.url;
  } catch {
    throw new ApiError(503, 'FILE_STORAGE_UNAVAILABLE', 'The image could not be saved. Please try again or ask the school office for help.');
  }
}

export async function deleteStoredImage(downloadUrl) {
  if (!downloadUrl || !env.BLOB_READ_WRITE_TOKEN) return;
  try {
    const url = new URL(downloadUrl);
    if (!url.hostname.endsWith('.blob.vercel-storage.com')) return;
    await del(downloadUrl, { token: env.BLOB_READ_WRITE_TOKEN });
  } catch {
    // Old links may point to local uploads or previous storage; missing cleanup should not block updates.
  }
}
