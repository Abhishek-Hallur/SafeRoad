import L from 'leaflet';
import { MapPin, Search } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api, getApiErrorMessage } from '../api/client.js';
import { Button } from './Button.jsx';
import { Input } from './FormFields.jsx';

const DEFAULT_CENTER = [18.5204, 73.8567];

export function StudentLocationPicker({ label, value, onChange, center }) {
  const mapNode = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);
  const onChangeRef = useRef(onChange);
  const valueRef = useRef(value);
  const [query, setQuery] = useState(value?.address || '');
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState('');
  onChangeRef.current = onChange;
  valueRef.current = value;

  useEffect(() => {
    if (!mapNode.current || mapRef.current) return undefined;
    const start = value || (center?.lat != null ? center : null);
    const position = start ? [start.lat, start.lng] : DEFAULT_CENTER;
    const map = L.map(mapNode.current, { center: position, zoom: start ? 15 : 11, zoomControl: true });
    L.tileLayer(import.meta.env.VITE_MAP_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors', maxZoom: 19,
      className: 'saferoad-map-tiles'
    }).addTo(map);
    const marker = L.marker(position, { draggable: true });
    if (value) marker.addTo(map);
    markerRef.current = marker;
    marker.on('dragend', () => {
      const { lat, lng } = marker.getLatLng();
      onChangeRef.current({ ...(valueRef.current || {}), lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) });
    });
    map.on('click', ({ latlng }) => {
      marker.setLatLng(latlng).addTo(map);
      onChangeRef.current({ ...(valueRef.current || {}), lat: Number(latlng.lat.toFixed(6)), lng: Number(latlng.lng.toFixed(6)) });
    });
    mapRef.current = map;
    const resize = new ResizeObserver(() => map.invalidateSize({ animate: false }));
    resize.observe(mapNode.current);
    return () => { resize.disconnect(); map.remove(); mapRef.current = null; markerRef.current = null; };
  }, []);

  useEffect(() => {
    if (!value || !markerRef.current || !mapRef.current) return;
    const position = [value.lat, value.lng];
    if (markerRef.current.getLatLng().lat !== value.lat || markerRef.current.getLatLng().lng !== value.lng) {
      markerRef.current.setLatLng(position).addTo(mapRef.current);
      mapRef.current.panTo(position, { animate: true, duration: 0.35 });
    }
  }, [value?.lat, value?.lng]);

  async function searchAddress() {
    if (query.trim().length < 3) { setError('Enter at least 3 characters to search.'); return; }
    setSearching(true); setError('');
    try {
      const response = await api.get('/geocoding/search', { params: { q: query.trim() } });
      const result = response.data.data;
      if (!result) { setError('No matching address found. Try a nearby landmark or a more specific address.'); return; }
      const location = { lat: result.lat, lng: result.lng, address: (result.address || query.trim()).slice(0, 160) };
      onChange(location);
      setQuery(location.address);
      mapRef.current?.setView([location.lat, location.lng], 16, { animate: true });
      markerRef.current?.setLatLng([location.lat, location.lng]).addTo(mapRef.current);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Address search is unavailable. You can still place the marker manually.'));
    } finally { setSearching(false); }
  }

  return (
    <section aria-label={`${label} location`} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 600, color: 'var(--text-primary)' }}><MapPin size={16} aria-hidden="true" />{label}</div>
      <div style={{ display: 'flex', gap: 8 }}>
        <Input aria-label={`Search ${label.toLowerCase()} address`} placeholder="Address or landmark" maxLength={160} value={query} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); searchAddress(); } }} onChange={(e) => setQuery(e.target.value)} />
        <Button type="button" variant="secondary" loading={searching} aria-label={`Search ${label.toLowerCase()} address`} onClick={searchAddress}><Search size={16} /><span>Find</span></Button>
      </div>
      {error ? <p role="alert" style={{ margin: 0, color: 'var(--danger-ink)', fontSize: '0.82rem' }}>{error}</p> : null}
      <div ref={mapNode} role="region" aria-label={`${label} map. Click or drag the pin to choose a location.`} style={{ height: 220, minHeight: 220, borderRadius: 12, overflow: 'hidden', border: 'var(--border-hairline)' }} />
      <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.75rem' }}>Tap the map or drag the pin to choose the location.</p>
      {value?.lat != null && value?.lng != null ? <output style={{ color: 'var(--text-secondary)', fontSize: '0.75rem' }}>{value.address || 'Pinned location'}</output> : null}
    </section>
  );
}
