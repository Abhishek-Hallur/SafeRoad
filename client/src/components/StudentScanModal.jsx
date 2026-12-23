import jsQR from 'jsqr';
import { Camera, CheckCircle2, Image as ImageIcon, QrCode, Search, Users, XCircle } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from './Button.jsx';
import { Input } from './FormFields.jsx';
import { Modal } from './Modal.jsx';

const STATUS_LABELS = {
  pending: 'Waiting',
  checked_in: 'At pickup',
  picked_up: 'On bus',
  dropped_off: 'Got off',
  absent: 'Absent'
};

const NEXT_STATUS = {
  pending: 'checked_in',
  checked_in: 'picked_up',
  picked_up: 'dropped_off'
};

function decodeQrFromCanvas(canvas, imageSource, width, height) {
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(imageSource, 0, 0, width, height);
  const imageData = ctx.getImageData(0, 0, width, height);
  const result = jsQR(imageData.data, width, height, { inversionAttempts: 'attemptBoth' });
  return result?.data || '';
}

function parseStudentQr(raw) {
  const value = String(raw || '').trim();
  if (!value) return '';
  const prefixed = value.match(/^SAFEROAD:STUDENT:(.+)$/i);
  if (prefixed?.[1]) return prefixed[1].trim();
  if (value.startsWith('{')) {
    try {
      const parsed = JSON.parse(value);
      return String(parsed.studentCode || parsed.studentId || parsed._id || '').trim();
    } catch {
      return value;
    }
  }
  return value;
}

export function StudentScanModal({
  isOpen,
  studentCheckins = [],
  canUpdateBoarding = false,
  isUpdating = false,
  onMarkStatus,
  onClose
}) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const frameRef = useRef(0);
  const lastScanRef = useRef({ value: '', at: 0 });
  const [mode, setMode] = useState('camera');
  const [manualCode, setManualCode] = useState('');
  const [search, setSearch] = useState('');
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraMessage, setCameraMessage] = useState('Point your camera at a student QR pass.');
  const [feedback, setFeedback] = useState(null);

  const stopCamera = useCallback(() => {
    if (frameRef.current) {
      cancelAnimationFrame(frameRef.current);
      frameRef.current = 0;
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setCameraReady(false);
  }, []);

  const findStudentEntry = useCallback(
    (code) => {
      const needle = String(code || '').trim().toUpperCase();
      if (!needle) return null;
      return studentCheckins.find((entry) => {
        const st = entry.studentId;
        if (!st || typeof st !== 'object') return false;
        return (
          String(st.studentCode || '').trim().toUpperCase() === needle ||
          String(st._id || '').trim().toUpperCase() === needle
        );
      }) || null;
    },
    [studentCheckins]
  );

  const handleScanValue = useCallback(
    (rawValue) => {
      const code = parseStudentQr(rawValue);
      if (!code) {
        setFeedback({ ok: false, message: 'Could not read a valid student code from that QR.' });
        return;
      }
      const entry = findStudentEntry(code);
      if (!entry) {
        setFeedback({
          ok: false,
          message: `Student code "${code}" is not on this trip list.`
        });
        return;
      }
      const st = entry.studentId;
      const studentId = st?._id;
      const currentStatus = entry.status || 'pending';
      if (!canUpdateBoarding) {
        setFeedback({
          ok: true,
          message: `Found ${st.fullName} (${st.studentCode || code}). Start the trip first to mark boarding.`
        });
        return;
      }
      const next = NEXT_STATUS[currentStatus];
      if (!next) {
        setFeedback({
          ok: true,
          message: `${st.fullName} is already marked "${STATUS_LABELS[currentStatus] || currentStatus}". Use the List tab to change.`
        });
        return;
      }
      onMarkStatus?.(studentId, next);
      setFeedback({
        ok: true,
        message: `${st.fullName} updated to "${STATUS_LABELS[next]}".`
      });
    },
    [canUpdateBoarding, findStudentEntry, onMarkStatus]
  );

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      return undefined;
    }
    setMode('camera');
    setManualCode('');
    setSearch('');
    setFeedback(null);
    setCameraMessage('Point your camera at a student QR pass.');
    lastScanRef.current = { value: '', at: 0 };
    return stopCamera;
  }, [isOpen, stopCamera]);

  useEffect(() => {
    if (!isOpen || mode !== 'camera') {
      stopCamera();
      return undefined;
    }

    let stopped = false;
    let detector = null;
    if ('BarcodeDetector' in window) {
      try {
        detector = new window.BarcodeDetector({ formats: ['qr_code'] });
      } catch {
        detector = null;
      }
    }

    const scan = async () => {
      if (stopped) return;
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
        frameRef.current = requestAnimationFrame(scan);
        return;
      }
      try {
        let raw = '';
        if (detector) {
          const codes = await detector.detect(video);
          raw = codes[0]?.rawValue || '';
        } else if (canvas) {
          raw = decodeQrFromCanvas(canvas, video, video.videoWidth, video.videoHeight);
        }
        if (stopped) return;
        if (raw) {
          const now = Date.now();
          const isDuplicate = raw === lastScanRef.current.value && now - lastScanRef.current.at < 3000;
          if (!isDuplicate && !isUpdating) {
            lastScanRef.current = { value: raw, at: now };
            handleScanValue(raw);
          }
        }
      } catch {
        detector = null;
      }
      if (!stopped) frameRef.current = requestAnimationFrame(scan);
    };

    async function startCamera() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraMessage('Camera access is not available in this browser. Use Upload QR or List.');
        return;
      }
      try {
        setCameraMessage('Starting camera…');
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false
        });
        if (stopped) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        if (stopped) return;
        setCameraReady(true);
        setCameraMessage('Point camera at student QR pass.');
        frameRef.current = requestAnimationFrame(scan);
      } catch (cause) {
        if (stopped) return;
        stopCamera();
        setCameraMessage(
          cause?.name === 'NotAllowedError'
            ? 'Camera permission is off. Allow camera access or use Upload QR / List.'
            : 'Could not open the camera on this device. Use Upload QR or List.'
        );
      }
    }

    startCamera();
    return () => {
      stopped = true;
      stopCamera();
    };
  }, [isOpen, mode, isUpdating, handleScanValue, stopCamera]);

  function handleFileUpload(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = canvasRef.current || document.createElement('canvas');
        const raw = decodeQrFromCanvas(canvas, img, img.naturalWidth || img.width, img.naturalHeight || img.height);
        if (!raw) {
          setFeedback({ ok: false, message: 'No QR code found in that image. Try a clearer photo.' });
          return;
        }
        handleScanValue(raw);
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      setFeedback({ ok: false, message: 'Could not read that image file.' });
    };
    img.src = objectUrl;
  }

  const filteredList = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return studentCheckins.filter((entry) => {
      const st = entry.studentId;
      if (!needle) return true;
      return (
        String(st?.fullName || '').toLowerCase().includes(needle) ||
        String(st?.studentCode || '').toLowerCase().includes(needle)
      );
    });
  }, [studentCheckins, search]);

  return (
    <Modal
      isOpen={isOpen}
      title="Scan student QR"
      subtitle={
        canUpdateBoarding
          ? 'Scan a student pass to move them to At pickup, On bus, or Got off.'
          : 'Trip has not started yet. Scanning verifies a student on this trip list.'
      }
      onClose={onClose}
    >
      <div className="scanner-shell">
        <div className="scanner-tabs" role="tablist" aria-label="Student scanner mode">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'camera'}
            className={`scanner-tab ${mode === 'camera' ? 'active' : ''}`}
            onClick={() => setMode('camera')}
          >
            <Camera size={16} aria-hidden="true" /> Camera
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'upload'}
            className={`scanner-tab ${mode === 'upload' ? 'active' : ''}`}
            onClick={() => setMode('upload')}
          >
            <ImageIcon size={16} aria-hidden="true" /> Upload QR
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'list'}
            className={`scanner-tab ${mode === 'list' ? 'active' : ''}`}
            onClick={() => setMode('list')}
          >
            <Users size={16} aria-hidden="true" /> List ({studentCheckins.length})
          </button>
        </div>

        <canvas ref={canvasRef} style={{ display: 'none' }} aria-hidden="true" />

        {feedback ? (
          <div
            role="status"
            className={`scanner-result ${feedback.ok ? 'is-ok' : 'is-error'}`}
          >
            {feedback.ok ? <CheckCircle2 size={18} aria-hidden="true" /> : <XCircle size={18} aria-hidden="true" />}
            <span>{feedback.message}</span>
          </div>
        ) : null}

        {mode === 'camera' ? (
          <div className="scanner-view">
            <video
              ref={videoRef}
              muted
              playsInline
              aria-label="Student QR code camera"
              className="scanner-video"
              style={{ display: cameraReady ? 'block' : 'none' }}
            />
            {cameraReady ? (
              <div className="scanner-frame" aria-hidden="true">
                <span />
              </div>
            ) : (
              <div className="scanner-placeholder">
                <QrCode size={40} aria-hidden="true" />
                <p role="status">{cameraMessage}</p>
                <div className="school-buttons">
                  <Button type="button" variant="secondary" size="sm" onClick={() => setMode('upload')}>
                    <ImageIcon size={15} /> Upload QR image
                  </Button>
                  <Button type="button" variant="secondary" size="sm" onClick={() => setMode('list')}>
                    <Users size={15} /> Open list
                  </Button>
                </div>
              </div>
            )}
          </div>
        ) : null}

        {mode === 'upload' ? (
          <label className="scanner-upload">
            <ImageIcon size={32} aria-hidden="true" />
            <strong>Choose a student QR image</strong>
            <span>PNG, JPG, or WebP from Students → QR</span>
            <input type="file" accept="image/*" onChange={handleFileUpload} />
          </label>
        ) : null}

        {mode === 'list' ? (
          <div className="scanner-list">
            <Input
              aria-label="Search students"
              leadingIcon={Search}
              placeholder="Search name or student ID…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            <div className="scanner-list-items">
              {filteredList.length === 0 ? (
                <p style={{ color: 'var(--text-secondary)', margin: '12px 0', textAlign: 'center' }}>
                  No students match your search.
                </p>
              ) : (
                filteredList.map((entry, idx) => {
                  const st = entry.studentId;
                  const id = st?._id || st;
                  const next = NEXT_STATUS[entry.status || 'pending'];
                  return (
                    <div key={id || idx} className="scanner-list-row">
                      <div>
                        <strong>{st?.fullName || 'Student'}</strong>
                        <small>{st?.studentCode || 'No ID'} · {STATUS_LABELS[entry.status] || 'Waiting'}</small>
                      </div>
                      {canUpdateBoarding && id && next ? (
                        <Button
                          size="sm"
                          disabled={isUpdating}
                          onClick={() => {
                            onMarkStatus?.(id, next);
                            setFeedback({
                              ok: true,
                              message: `${st?.fullName || 'Student'} updated to "${STATUS_LABELS[next]}".`
                            });
                          }}
                        >
                          {STATUS_LABELS[next]}
                        </Button>
                      ) : (
                        <span className="badge badge-soft">{STATUS_LABELS[entry.status] || 'Waiting'}</span>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        ) : (
          <form
            className="scanner-manual"
            onSubmit={(event) => {
              event.preventDefault();
              handleScanValue(manualCode);
              setManualCode('');
            }}
          >
            <div style={{ flex: '1 1 190px' }}>
              <Input
                label="Or type student ID"
                value={manualCode}
                onChange={(event) => setManualCode(event.target.value)}
                placeholder="SR12345678"
                autoCapitalize="characters"
              />
            </div>
            <Button type="submit" disabled={!manualCode.trim() || isUpdating}>
              Check ID
            </Button>
          </form>
        )}
      </div>
    </Modal>
  );
}
