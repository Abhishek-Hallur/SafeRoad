import axios from 'axios';

const BASE_URL = import.meta.env.VITE_API_URL || '/api/v1';

export const API_ORIGIN = BASE_URL.replace(/\/api\/v1\/?$/, '');

export function resolveAssetUrl(assetPath) {
  if (!assetPath) return '';
  if (/^(https?:|blob:|data:)/i.test(assetPath)) return assetPath;
  if (!API_ORIGIN) return assetPath;
  return `${API_ORIGIN}${assetPath.startsWith('/') ? '' : '/'}${assetPath}`;
}

let inMemoryAccessToken = null;
let onUnauthorizedCallback = null;

export function setAccessToken(token) {
  inMemoryAccessToken = token || null;
}

export function getAccessToken() {
  return inMemoryAccessToken;
}

export function registerUnauthorizedHandler(handler) {
  onUnauthorizedCallback = handler;
}

export const api = axios.create({
  baseURL: BASE_URL,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json'
  }
});

api.interceptors.request.use((config) => {
  if (inMemoryAccessToken && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${inMemoryAccessToken}`;
  }
  return config;
});

let refreshPromise = null;

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    const status = error.response?.status;
    const isAuthRefresh = originalRequest?.url?.includes('/auth/refresh');
    const isFirebaseAuthRequest = originalRequest?.url?.includes('/auth/firebase/') || originalRequest?.url === '/auth/register';

    if (status === 401 && !originalRequest._retry && !isAuthRefresh && !isFirebaseAuthRequest) {
      originalRequest._retry = true;
      try {
        if (!refreshPromise) {
          refreshPromise = axios
            .post(`${BASE_URL}/auth/refresh`, {}, { withCredentials: true })
            .finally(() => {
              refreshPromise = null;
            });
        }
        const refreshRes = await refreshPromise;
        const nextToken = refreshRes.data?.data?.accessToken;
        if (nextToken) {
          setAccessToken(nextToken);
          originalRequest.headers.Authorization = `Bearer ${nextToken}`;
          return api(originalRequest);
        }
      } catch (_refreshError) {
        setAccessToken(null);
        if (onUnauthorizedCallback) onUnauthorizedCallback();
      }
    }

    return Promise.reject(error);
  }
);

export function getApiErrorMessage(err, fallback = 'Something went wrong') {
  if (err?.code === 'ECONNABORTED' || err?.code === 'ETIMEDOUT') {
    return 'Request timed out. Please check your connection and try again.';
  }
  if (!err?.response && err?.message === 'Network Error') {
    return 'Unable to reach the server. Check your internet connection and try again.';
  }
  return err?.response?.data?.error?.message || err?.message || fallback;
}

export function extractApiFieldErrors(err) {
  const fields = err?.response?.data?.error?.fields;
  if (!fields || typeof fields !== 'object') return {};
  const mapped = {};
  for (const [key, messages] of Object.entries(fields)) {
    if (key !== '_root') {
      mapped[key] = Array.isArray(messages) ? messages[0] : String(messages);
    }
  }
  return mapped;
}

export function applyApiErrorsToForm(err, setError) {
  const mapped = extractApiFieldErrors(err);
  const entries = Object.entries(mapped);
  for (const [fieldName, msg] of entries) {
    setError(fieldName, { type: 'server', message: msg });
  }
  return entries.length > 0;
}
