import jsQR from 'jsqr';
import { Camera, CheckCircle2, Image as ImageIcon, Keyboard, QrCode } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from './Button.jsx';
import { Input } from './FormFields.jsx';
import { Modal } from './Modal.jsx';
import { ErrorState } from './StateBlocks.jsx';

export function decodeBusCode(value) {
  const raw = String(value || '').trim();
  const match = raw.match(/^SAFEROAD:BUS:(.+)$/i);
  return (match?.[1] || raw).trim().toUpperCase();
}

function decodeQrFromCanvas(canvas, imageSource, width, height) {
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(imageSource, 0, 0, width, height);
  const imageData = ctx.getImageData(0, 0, width, height);
  const result = jsQR(imageData.data, width, height, { inversionAttempts: 'attemptBoth' });
  return result?.data || '';
}

export function BusScanModal({ isOpen, busNumber, onClose, onConfirm }) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const frameRef = useRef(0);
  const [mode, setMode] = useState('camera');
  const [manualCode, setManualCode] = useState('');
  const [message, setMessage] = useState('Point your camera at the school bus QR code.');
  const [error, setError] = useState('');
  const [cameraReady, setCameraReady] = useState(false);
  const [inspectedCode, setInspectedCode] = useState('');

  const expectedBus = String(busNumber || '').trim().toUpperCase();

  const stopCamera = useCallback(() => {
    if (frameRef.current) {
      cancelAnimationFrame(frameRef.current);
      frameRef.current = 0;
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setCameraReady(false);
  }, []);

  const handleDecoded = useCallback(
    (rawValue) => {
      const code = decodeBusCode(rawValue);
      if (!code) {
        setError('Could not read a valid bus code from that QR.');
        return false;
      }
      if (!expectedBus) {
        stopCamera();
        setError('');
        setInspectedCode(code);
        setMessage(`Scanned bus ${code}. No bus is assigned to your account yet — ask the school office to assign bus ${code}.`);
        return true;
      }
      if (code !== expectedBus) {
        setError(`This code is for bus ${code}, not bus ${expectedBus}.`);
        return false;
      }
      stopCamera();
      setError('');
      setInspectedCode(code);
      onConfirm?.(code);
      return true;
    },
    [expectedBus, onConfirm, stopCamera]
  );

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      return undefined;
    }
    setMode('camera');
    setManualCode('');
    setError('');
    setInspectedCode('');
    setMessage('Point your camera at the school bus QR code.');
    return stopCamera;
  }, [isOpen, busNumber, stopCamera]);

  useEffect(() => {
    if (!isOpen || mode !== 'camera' || (inspectedCode && !expectedBus)) {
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
        if (raw && handleDecoded(raw)) return;
      } catch {
        if (!detector && !stopped) {
          stopCamera();
          setError('Camera scan failed. Upload a QR image or type the bus code instead.');
          return;
        }
        detector = null;
      }

      if (!stopped) frameRef.current = requestAnimationFrame(scan);
    };

    async function startCamera() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setMessage('Camera access is not available in this browser. Upload a QR image or enter the code.');
        return;
      }
      try {
        setError('');
        setMessage('Starting camera…');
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
        setMessage('Point your camera at the school bus QR sticker.');
        frameRef.current = requestAnimationFrame(scan);
      } catch (cause) {
        if (stopped) return;
        stopCamera();
        setMessage('Allow camera access, upload a QR image, or enter the code below.');
        setError(
          cause?.name === 'NotAllowedError'
            ? 'Camera permission is off. Allow camera access in your browser or use Upload QR.'
            : 'Could not open the camera on this device. Use Upload QR or Enter code.'
        );
      }
    }

    startCamera();
    return () => {
      stopped = true;
      stopCamera();
    };
  }, [isOpen, mode, expectedBus, inspectedCode, handleDecoded, stopCamera]);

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
          setError('No QR code found in that image. Try a clearer photo or enter the code.');
          return;
        }
        handleDecoded(raw);
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      setError('Could not read that image file.');
    };
    img.src = objectUrl;
  }

  return (
    <Modal
      isOpen={isOpen}
      title={expectedBus ? `Scan bus ${expectedBus}` : 'Bus QR scanner'}
      subtitle={
        expectedBus
          ? 'Scan the QR sticker inside your assigned bus, upload a photo, or type the code.'
          : 'Scan a SafeRoad bus QR code to inspect its bus number.'
      }
      onClose={onClose}
    >
      <div className="scanner-shell">
        <div className="scanner-tabs" role="tablist" aria-label="Scanner mode">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'camera'}
            className={`scanner-tab ${mode === 'camera' ? 'active' : ''}`}
            onClick={() => {
              setError('');
              setInspectedCode('');
              setMode('camera');
            }}
          >
            <Camera size={16} aria-hidden="true" /> Camera
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'upload'}
            className={`scanner-tab ${mode === 'upload' ? 'active' : ''}`}
            onClick={() => {
              setError('');
              setMode('upload');
            }}
          >
            <ImageIcon size={16} aria-hidden="true" /> Upload QR
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'manual'}
            className={`scanner-tab ${mode === 'manual' ? 'active' : ''}`}
            onClick={() => {
              setError('');
              setMode('manual');
            }}
          >
            <Keyboard size={16} aria-hidden="true" /> Enter code
          </button>
        </div>

        <canvas ref={canvasRef} style={{ display: 'none' }} aria-hidden="true" />

        {error ? <ErrorState title="Bus check" message={error} /> : null}

        {inspectedCode && !expectedBus ? (
          <div className="scanner-result">
            <CheckCircle2 size={20} aria-hidden="true" />
            <div>
              <strong>Bus {inspectedCode}</strong>
              <span>{message}</span>
            </div>
          </div>
        ) : null}

        {mode === 'camera' && !(inspectedCode && !expectedBus) ? (
          <div className="scanner-view">
            <video
              ref={videoRef}
              muted
              playsInline
              aria-label="Bus QR code camera"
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
                <p role="status">{message}</p>
                <div className="school-buttons">
                  <Button type="button" variant="secondary" size="sm" onClick={() => setMode('upload')}>
                    <ImageIcon size={15} /> Upload QR image
                  </Button>
                  <Button type="button" variant="secondary" size="sm" onClick={() => setMode('manual')}>
                    <Keyboard size={15} /> Enter code
                  </Button>
                </div>
              </div>
            )}
          </div>
        ) : null}

        {mode === 'upload' ? (
          <label className="scanner-upload">
            <ImageIcon size={32} aria-hidden="true" />
            <strong>Choose a bus QR image</strong>
            <span>PNG, JPG, or WebP from SafeRoad Buses → QR</span>
            <input type="file" accept="image/*" onChange={handleFileUpload} />
          </label>
        ) : null}

        <form
          className="scanner-manual"
          onSubmit={(event) => {
            event.preventDefault();
            handleDecoded(manualCode);
          }}
        >
          <div style={{ flex: '1 1 190px' }}>
            <Input
              label="Code next to the QR"
              value={manualCode}
              onChange={(event) => setManualCode(event.target.value)}
              placeholder={expectedBus ? `SAFEROAD:BUS:${expectedBus}` : 'SAFEROAD:BUS:SR-101'}
              autoCapitalize="characters"
            />
          </div>
          <Button type="submit" disabled={!manualCode.trim()}>
            Check code
          </Button>
        </form>
      </div>
    </Modal>
  );
}
