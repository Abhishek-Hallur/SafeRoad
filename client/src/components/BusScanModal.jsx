import { useEffect, useRef, useState } from 'react';
import { Button } from './Button.jsx';
import { Input } from './FormFields.jsx';
import { Modal } from './Modal.jsx';
import { ErrorState } from './StateBlocks.jsx';

function decodeBusCode(value) {
  const raw = String(value || '').trim();
  const match = raw.match(/^SAFEROAD:BUS:(.+)$/i);
  return (match?.[1] || raw).trim().toUpperCase();
}

export function BusScanModal({ isOpen, busNumber, onClose, onConfirm }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const frameRef = useRef(0);
  const [manualCode, setManualCode] = useState('');
  const [message, setMessage] = useState('Point your camera at the school bus QR code.');
  const [error, setError] = useState('');
  const [cameraReady, setCameraReady] = useState(false);

  useEffect(() => {
    if (!isOpen) return undefined;
    let stopped = false;
    let detector;
    const stopCamera = () => {
      stopped = true;
      if (frameRef.current) cancelAnimationFrame(frameRef.current);
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      setCameraReady(false);
    };
    const confirm = (value) => {
      const code = decodeBusCode(value);
      if (code !== String(busNumber || '').trim().toUpperCase()) {
        setError(`This code is for bus ${code || 'unknown'}, not bus ${busNumber}.`);
        return false;
      }
      stopCamera();
      setError('');
      onConfirm();
      return true;
    };
    const scan = async () => {
      if (stopped || !videoRef.current || videoRef.current.readyState < 2) {
        if (!stopped) frameRef.current = requestAnimationFrame(scan);
        return;
      }
      try {
        const codes = await detector.detect(videoRef.current);
        if (stopped) return;
        if (codes[0]?.rawValue && confirm(codes[0].rawValue)) return;
      } catch {
        if (stopped) return;
        stopCamera();
        setError('Camera scan failed. Enter the code printed beside the bus QR instead.');
        return;
      }
      if (!stopped) frameRef.current = requestAnimationFrame(scan);
    };

    async function startCamera() {
      if (!navigator.mediaDevices?.getUserMedia || !('BarcodeDetector' in window)) {
        setMessage('Camera scan is not available in this browser. Enter the code printed beside the QR.');
        return;
      }
      try {
        detector = new window.BarcodeDetector({ formats: ['qr_code'] });
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
        if (stopped) {
          stream.getTracks().forEach(track => track.stop());
          return;
        }
        streamRef.current = stream;
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        if (stopped) return;
        setCameraReady(true);
        frameRef.current = requestAnimationFrame(scan);
      } catch (cause) {
        if (stopped) return;
        stopCamera();
        setMessage('Allow camera access, or enter the code printed beside the bus QR.');
        setError(cause?.name === 'NotAllowedError' ? 'Camera permission is off.' : 'Could not open the camera.');
      }
    }

    setManualCode('');
    setError('');
    setMessage('Point your camera at the school bus QR code.');
    startCamera();
    return stopCamera;
  }, [isOpen, busNumber, onConfirm]);

  return (
    <Modal isOpen={isOpen} title={`Check bus ${busNumber}`} subtitle="Scan the code inside the assigned bus before starting." onClose={onClose}>
      {error ? <ErrorState title="Bus check" message={error} /> : null}
      <video ref={videoRef} muted playsInline aria-label="Bus QR code camera" style={{ display: cameraReady ? 'block' : 'none', width: '100%', maxHeight: 300, background: '#101820', borderRadius: 12, objectFit: 'cover' }} />
      <p role="status" style={{ color: 'var(--text-secondary)' }}>{message}</p>
      <div style={{ display: 'flex', gap: 8, alignItems: 'end', flexWrap: 'wrap' }}>
        <div style={{ flex: '1 1 180px' }}><Input label="Code next to the QR" value={manualCode} onChange={(event) => setManualCode(event.target.value)} placeholder={`SAFEROAD:BUS:${busNumber}`} autoCapitalize="characters" /></div>
        <Button type="button" onClick={() => {
          const scannedBus = decodeBusCode(manualCode);
          if (scannedBus !== String(busNumber || '').trim().toUpperCase()) {
            setError(`This code does not match bus ${busNumber}. Check the bus number and try again.`);
            return;
          }
          setError('');
          onConfirm();
        }}>Check code</Button>
      </div>
    </Modal>
  );
}
