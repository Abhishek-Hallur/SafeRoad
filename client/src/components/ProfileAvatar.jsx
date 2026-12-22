import { Camera, Trash2, Upload, User as UserIcon, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { api, getApiErrorMessage, resolveAssetUrl } from '../api/client.js';
import { Button } from './Button.jsx';

const SIZE_MAP = {
  sm: 36,
  md: 48,
  lg: 76,
  xl: 96
};

const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_BYTES = 2 * 1024 * 1024;

export function getInitials(name) {
  if (!name) return '';
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');
}

export function ProfileAvatar({
  user,
  size = 'md',
  editable = false,
  interactive = false,
  onUpdated
}) {
  const inputId = useId();
  const fileInputRef = useRef(null);
  const [imgError, setImgError] = useState(false);
  const [selectedFile, setSelectedFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [uploading, setUploading] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  const dim = SIZE_MAP[size] || SIZE_MAP.md;
  const resolvedRemoteUrl = user?.avatarUrl ? resolveAssetUrl(user.avatarUrl) : '';
  const activeSrc = previewUrl || (!imgError ? resolvedRemoteUrl : '');
  const initials = getInitials(user?.name);

  useEffect(() => {
    setImgError(false);
  }, [user?.avatarUrl]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  function clearPreview() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl('');
    setSelectedFile(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  function handleFileChange(event) {
    setErrorMsg('');
    setStatusMsg('');
    const file = event.target.files?.[0];
    if (!file) return;

    if (!ALLOWED_TYPES.has(file.type)) {
      setErrorMsg('Please choose a JPEG, PNG, or WebP image.');
      event.target.value = '';
      return;
    }
    if (file.size > MAX_BYTES) {
      setErrorMsg('Image must be 2 MB or smaller.');
      event.target.value = '';
      return;
    }

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  }

  async function handleUpload() {
    if (!selectedFile) return;
    setUploading(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const fd = new FormData();
      fd.append('avatar', selectedFile);
      const res = await api.post('/auth/me/avatar', fd, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      clearPreview();
      setStatusMsg('Profile photo updated.');
      if (onUpdated) await onUpdated(res.data.data.user);
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err, 'Could not upload profile photo'));
    } finally {
      setUploading(false);
    }
  }

  async function handleRemove() {
    setRemoving(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const res = await api.delete('/auth/me/avatar');
      clearPreview();
      setStatusMsg('Profile photo removed.');
      if (onUpdated) await onUpdated(res.data.data.user);
    } catch (err) {
      setErrorMsg(getApiErrorMessage(err, 'Could not remove profile photo'));
    } finally {
      setRemoving(false);
    }
  }

  const avatarVisual = (
    <div
      className={`profile-avatar-shell ${editable || interactive ? 'is-interactive' : ''}`}
      style={{ width: dim, height: dim, flexShrink: 0 }}
    >
      <div className="profile-avatar-frame">
        {activeSrc ? (
          <img
            src={activeSrc}
            alt={user?.name ? `${user.name} avatar` : 'User avatar'}
            className="profile-avatar-img"
            onError={() => setImgError(true)}
          />
        ) : (
          <span
            aria-hidden="true"
            style={{
              width: '100%',
              height: '100%',
              display: 'grid',
              placeItems: 'center',
              backgroundColor: 'var(--primary-fixed)',
              color: 'var(--primary-ink)',
              fontFamily: 'var(--font-display)',
              fontWeight: 700,
              fontSize: dim >= 72 ? '1.35rem' : dim >= 48 ? '0.95rem' : '0.75rem'
            }}
          >
            {initials || <UserIcon size={Math.round(dim * 0.44)} strokeWidth={1.75} />}
          </span>
        )}
      </div>
    </div>
  );

  if (!editable) {
    return avatarVisual;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 16
        }}
      >
        <label htmlFor={inputId} style={{ cursor: 'pointer', position: 'relative', display: 'inline-block' }}>
          {avatarVisual}
          <span
            aria-hidden="true"
            style={{
              position: 'absolute',
              right: -2,
              bottom: -2,
              width: 28,
              height: 28,
              borderRadius: '50%',
              backgroundColor: 'var(--primary)',
              color: 'var(--on-primary)',
              border: '2px solid var(--bg-surface)',
              display: 'grid',
              placeItems: 'center',
              boxShadow: 'var(--shadow-sm)'
            }}
          >
            <Camera size={14} strokeWidth={2} />
          </span>
        </label>

        <div style={{ flex: '1 1 220px', minWidth: 0 }}>
          <div style={{ fontWeight: 600, fontSize: 'var(--text-card-title)', color: 'var(--text-primary)' }}>
            {user?.name || 'SafeRoad Member'}
          </div>
          <p style={{ margin: '2px 0 10px', fontSize: 'var(--text-caption)', color: 'var(--text-muted)' }}>
            Choose a JPG, PNG or WebP photo up to 2 MB.
          </p>

          <input
            ref={fileInputRef}
            id={inputId}
            aria-label="Profile photo"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={handleFileChange}
            className="sr-only"
          />

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading || removing}
            >
              <Camera size={16} aria-hidden="true" />
              <span>{user?.avatarUrl || previewUrl ? 'Change photo' : 'Choose photo'}</span>
            </Button>

            {selectedFile ? (
              <>
                <Button size="sm" loading={uploading} onClick={handleUpload}>
                  <Upload size={16} aria-hidden="true" />
                  <span>Save photo</span>
                </Button>
                <Button variant="ghost" size="sm" onClick={clearPreview} disabled={uploading}>
                  <X size={16} aria-hidden="true" />
                  <span>Cancel</span>
                </Button>
              </>
            ) : user?.avatarUrl ? (
              <Button variant="ghost" size="sm" loading={removing} onClick={handleRemove}>
                <Trash2 size={16} aria-hidden="true" />
                <span>Remove</span>
              </Button>
            ) : null}
          </div>
        </div>
      </div>

      {errorMsg ? (
        <div role="alert" style={{ fontSize: 'var(--text-label)', color: 'var(--danger-ink)', fontWeight: 500 }}>
          {errorMsg}
        </div>
      ) : null}
      {statusMsg ? (
        <div role="status" style={{ fontSize: 'var(--text-label)', color: 'var(--emerald-ink)', fontWeight: 500 }}>
          {statusMsg}
        </div>
      ) : null}
    </div>
  );
}
