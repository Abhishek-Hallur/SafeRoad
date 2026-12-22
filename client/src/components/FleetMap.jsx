import L from 'leaflet';
import { LocateFixed, Minus, Plus } from 'lucide-react';
import { useCallback, useEffect, useRef } from 'react';
import { useTheme } from '../context/ThemeContext.jsx';

const CORRIDOR_TONES = ['#0f766e', '#1e40af', '#b45309'];
const MAP_TILE_URL = import.meta.env.VITE_MAP_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function createBusIcon(label, isDelayed, speedKmh, isSelected, telemetryStatus = 'active') {
  const statusColor = telemetryStatus === 'offline' ? '#525252' : telemetryStatus === 'idle' ? '#b45309' : '#15803d';
  const bg = telemetryStatus === 'offline' ? statusColor : isDelayed ? '#b91c1c' : isSelected ? '#14532d' : statusColor;
  const fg = '#ffffff';
  const dotBg = telemetryStatus === 'offline' ? '#e5e5e5' : telemetryStatus === 'idle' ? '#fef3c7' : isDelayed ? '#fee2e2' : '#dcfce7';
  const ring = isSelected
    ? isDelayed
      ? '0 0 0 5px rgba(185, 28, 28, 0.28), '
      : '0 0 0 5px rgba(21, 128, 61, 0.28), '
    : '';
  const suffix = isDelayed ? 'Delayed' : speedKmh == null ? 'GPS' : `${Math.round(speedKmh)} km/h`;
  const text = `${label} · ${suffix}`;
  const estWidth = Math.max(108, text.length * 7.2 + 34);

  return L.divIcon({
    className: 'saferoad-bus-pin',
    html: `<div style="
      display:inline-flex;
      align-items:center;
      justify-content:center;
      gap:6px;
      width:${estWidth}px;
      height:28px;
      background:${bg};
      color:${fg};
      padding:0 12px;
      border-radius:9999px;
      font-family:'JetBrains Mono', monospace;
      font-size:11px;
      font-weight:700;
      border:2px solid #ffffff;
      box-shadow:${ring}0 4px 14px rgba(10,20,16,0.34);
      white-space:nowrap;
    "><span style="width:6px;height:6px;border-radius:50%;background:${dotBg};flex-shrink:0"></span><span>${escapeHtml(text)}</span></div>`,
    iconSize: [estWidth, 28],
    iconAnchor: [estWidth / 2, 14]
  });
}

function createStopIcon(order, status, isHighlighted = false) {
  const isPassed = status === 'passed';
  const isApproaching = status === 'approaching';
  const bg = isHighlighted
    ? 'var(--primary, #0f766e)'
    : isPassed
      ? '#525252'
      : isApproaching
        ? '#b45309'
        : '#ffffff';
  const color = isHighlighted || isPassed || isApproaching ? '#ffffff' : '#171717';
  const borderColor = isHighlighted || isPassed || isApproaching ? '#ffffff' : '#525252';
  const size = isHighlighted ? 28 : 24;

  return L.divIcon({
    className: 'saferoad-stop-pin',
    html: `<div style="
      width:${size}px;
      height:${size}px;
      border-radius:${isHighlighted ? '8px' : '50%'};
      background:${bg};
      color:${color};
      border:2.5px solid ${borderColor};
      font-family:'JetBrains Mono', monospace;
      font-size:11px;
      font-weight:700;
      display:grid;
      place-items:center;
      box-shadow:0 3px 10px rgba(10,20,16,0.28);
    ">${escapeHtml(order)}</div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2]
  });
}

export function FleetMap({
  buses = [],
  route = null,
  routes = [],
  studentLocations = [],
  stopEtas = [],
  height = 420,
  selectedBusId = null,
  highlightStopIds = [],
  showLegend = true,
  onSelectBus,
  onPickCoordinates
}) {
  const { isDark } = useTheme();
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const tileLayerRef = useRef(null);
  const layerGroupRef = useRef(null);
  const busLayerGroupRef = useRef(null);
  const busMarkersRef = useRef(new Map());
  const boundsRef = useRef([]);
  const lastFitKeyRef = useRef('');
  const busesRef = useRef(buses);
  busesRef.current = buses;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [18.5204, 73.8567],
      zoom: 13,
      zoomControl: false,
      attributionControl: true
    });

    tileLayerRef.current = L.tileLayer(MAP_TILE_URL, {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19,
      className: isDark ? 'saferoad-map-tiles is-dark' : 'saferoad-map-tiles'
    }).addTo(map);

    layerGroupRef.current = L.layerGroup().addTo(map);
    busLayerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            map.invalidateSize({ animate: false });
          })
        : null;
    if (resizeObserver && containerRef.current) {
      resizeObserver.observe(containerRef.current);
    }

    return () => {
      resizeObserver?.disconnect();
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      layerGroupRef.current = null;
      busLayerGroupRef.current = null;
      busMarkersRef.current.clear();
      lastFitKeyRef.current = '';
      boundsRef.current = [];
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !onPickCoordinates) return;

    const handleClick = (e) => {
      onPickCoordinates({
        lat: Number(e.latlng.lat.toFixed(6)),
        lng: Number(e.latlng.lng.toFixed(6))
      });
    };

    map.on('click', handleClick);
    return () => {
      map.off('click', handleClick);
    };
  }, [onPickCoordinates]);

  const handleFitBounds = useCallback(() => {
    const map = mapRef.current;
    const pts = boundsRef.current;
    if (!map || !pts.length) return;
    if (pts.length === 1) {
      map.setView(pts[0], 14, { animate: true });
    } else {
      map.fitBounds(pts, { padding: [46, 46], maxZoom: 15, animate: true });
    }
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    const busGroup = busLayerGroupRef.current;
    if (!map || !group || !busGroup) return;

    group.clearLayers();
    const boundsPoints = [];
    const highlightSet = new Set((highlightStopIds || []).map((id) => String(id)));

    const primaryLineColor =
      (containerRef.current &&
        getComputedStyle(containerRef.current).getPropertyValue('--primary').trim()) ||
      '#0f766e';

    // Subtle secondary corridors when overview routes are passed
    if (routes?.length) {
      routes.forEach((r, idx) => {
        if (!r?.stops?.length) return;
        if (route?._id && String(r._id) === String(route._id)) return;
        const sorted = [...r.stops].sort((a, b) => a.order - b.order);
        const latLngs = sorted.map((s) => [s.lat, s.lng]);
        const tone = CORRIDOR_TONES[idx % CORRIDOR_TONES.length];
        L.polyline(latLngs, {
          color: tone,
          weight: 6,
          opacity: 0.12
        }).addTo(group);
        L.polyline(latLngs, {
          color: tone,
          weight: 2.2,
          opacity: 0.48,
          dashArray: '6 6'
        }).addTo(group);
        for (const s of sorted) {
          boundsPoints.push([s.lat, s.lng]);
        }
      });
    }

    if (route?.stops?.length) {
      const sortedStops = [...route.stops].sort((a, b) => a.order - b.order);
      const latLngs = sortedStops.map((s) => [s.lat, s.lng]);

      L.polyline(latLngs, {
        color: primaryLineColor,
        weight: 8,
        opacity: 0.16
      }).addTo(group);

      L.polyline(latLngs, {
        color: primaryLineColor,
        weight: 4,
        opacity: 0.92
      }).addTo(group);

      for (const stop of sortedStops) {
        const eta = stopEtas.find((e) => String(e.stopId) === String(stop._id));
        const isHighlighted = highlightSet.has(String(stop._id));
        const marker = L.marker([stop.lat, stop.lng], {
          icon: createStopIcon(stop.order, eta?.status, isHighlighted)
        }).addTo(group);

        const etaText = eta
          ? eta.etaMinutes == null && eta.status !== 'passed'
            ? 'Waiting for GPS'
            : eta.status === 'passed'
            ? 'Passed'
            : eta.status === 'approaching'
              ? `Approaching · ${eta.etaMinutes} min`
              : `Upcoming · ${eta.etaMinutes} min`
          : `+${stop.scheduledOffsetMinutes} min`;

        const etaColor =
          eta?.status === 'passed'
            ? 'var(--text-secondary)'
            : eta?.status === 'approaching'
              ? 'var(--amber-ink)'
              : 'var(--emerald-ink)';

        marker.bindPopup(
          `<div style="min-width:154px">
            <strong>#${escapeHtml(stop.order)} ${escapeHtml(stop.name)}</strong>
            ${isHighlighted ? '<div style="color:var(--primary-ink);font-weight:700;font-size:11px;margin-top:2px">Designated Stop</div>' : ''}
            ${stop.address ? `<div style="font-size:12px;color:var(--text-secondary);margin-top:2px">${escapeHtml(stop.address)}</div>` : ''}
            <div style="font-size:12px;font-weight:600;margin-top:4px;color:${etaColor}">${escapeHtml(etaText)}</div>
          </div>`
        );
        boundsPoints.push([stop.lat, stop.lng]);
      }
    }

    for (const student of studentLocations) {
      if (!Number.isFinite(Number(student?.lat)) || !Number.isFinite(Number(student?.lng))) continue;
      const statusColor = student.status === 'picked_up' ? '#15803d' : student.status === 'absent' ? '#b91c1c' : '#b45309';
      const marker = L.circleMarker([Number(student.lat), Number(student.lng)], {
        radius: 7,
        color: '#ffffff',
        weight: 2,
        fillColor: statusColor,
        fillOpacity: 1
      }).addTo(group);
      const locationLabel = student.address || student.stopName || 'Assigned pickup point';
      marker.bindPopup(`<div style="min-width:150px"><strong>${escapeHtml(student.name || 'Student')}</strong><div style="font-size:12px;color:var(--text-secondary);margin-top:3px">${escapeHtml(locationLabel)}</div><div style="font-size:12px;font-weight:600;margin-top:4px">${escapeHtml(student.statusLabel || student.status || 'Not checked in')}</div></div>`);
      boundsPoints.push([Number(student.lat), Number(student.lng)]);
    }

    const liveBusIds = new Set();
    for (const bus of buses) {
      if (bus?.currentLocation?.lat == null || bus?.currentLocation?.lng == null) continue;
      const pos = [bus.currentLocation.lat, bus.currentLocation.lng];
      liveBusIds.add(String(bus._id));
      const isSelected = selectedBusId && String(bus._id) === String(selectedBusId);
      const status = bus.telemetryStatus || (bus.status === 'inactive' ? 'offline' : 'active');
      const icon = createBusIcon(bus.busNumber, bus.isDelayed, bus.currentLocation.speedKmh, isSelected, status);
      let marker = busMarkersRef.current.get(String(bus._id));
      if (marker) {
        marker.setLatLng(pos);
        marker.setIcon(icon);
        marker.setZIndexOffset(isSelected ? 500 : 100);
      } else {
        marker = L.marker(pos, { icon, zIndexOffset: isSelected ? 500 : 100 }).addTo(busGroup);
        busMarkersRef.current.set(String(bus._id), marker);
      }

      const speed = bus.currentLocation.speedKmh == null ? 'Speed unavailable' : `${Math.round(bus.currentLocation.speedKmh)} km/h`;
      const routeLabel = bus.assignedRouteId?.code || bus.assignedRouteId?.name || '';
      marker.bindPopup(
        `<div style="min-width:156px">
          <strong>Bus ${escapeHtml(bus.busNumber)}</strong>${bus.isDelayed ? ' <span style="color:var(--danger-ink);font-weight:700">(Delayed)</span>' : ''}
          ${routeLabel ? `<div style="font-size:12px;color:var(--text-secondary);margin-top:2px">Route: ${escapeHtml(routeLabel)}</div>` : ''}
          <div style="font-size:12px;font-weight:600;margin-top:3px;color:${status === 'offline' ? '#525252' : status === 'idle' ? '#b45309' : 'var(--emerald-ink)'}">${status === 'offline' ? 'Offline' : status === 'idle' ? 'Idle' : 'Active'} · ${speed}</div>
          ${bus.lastSignalAt ? `<div style="font-size:11px;color:var(--text-secondary);margin-top:2px">Last signal: ${escapeHtml(new Date(bus.lastSignalAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }))}</div>` : '<div style="font-size:11px;color:var(--text-secondary);margin-top:2px">No GPS signal received</div>'}
          ${bus.driverId?.name ? `<div style="font-size:12px;color:var(--text-secondary);margin-top:2px">Driver: ${escapeHtml(bus.driverId.name)}</div>` : ''}
        </div>`
      );
      if (marker._safeRoadClickHandler) marker.off('click', marker._safeRoadClickHandler);
      marker._safeRoadClickHandler = onSelectBus ? () => onSelectBus(bus) : null;
      if (marker._safeRoadClickHandler) marker.on('click', marker._safeRoadClickHandler);
      boundsPoints.push(pos);
    }
    for (const [id, marker] of busMarkersRef.current) {
      if (!liveBusIds.has(id)) { busGroup.removeLayer(marker); busMarkersRef.current.delete(id); }
    }

    boundsRef.current = boundsPoints;

    const busIdsKey = buses.filter(b => b.currentLocation?.lat != null && b.currentLocation?.lng != null).map((b) => String(b._id)).join(',');
    const routeKey = route?._id ? String(route._id) : `routes:${routes?.length || 0}`;
    const fitKey = `${routeKey}|${busIdsKey}`;

    if (boundsPoints.length > 0 && fitKey !== lastFitKeyRef.current) {
      lastFitKeyRef.current = fitKey;
      if (boundsPoints.length === 1) {
        map.setView(boundsPoints[0], 14, { animate: true });
      } else {
        map.fitBounds(boundsPoints, { padding: [46, 46], maxZoom: 15 });
      }
    }
  }, [buses, route, routes, studentLocations, stopEtas, selectedBusId, highlightStopIds, onSelectBus]);

  useEffect(() => {
    if (tileLayerRef.current) {
      tileLayerRef.current.setUrl(MAP_TILE_URL);
      tileLayerRef.current.getContainer()?.classList.toggle('is-dark', isDark);
    }
  }, [isDark]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedBusId) return;
    const target = busesRef.current.find((b) => String(b._id) === String(selectedBusId));
    if (target?.currentLocation?.lat && target?.currentLocation?.lng) {
      map.panTo([target.currentLocation.lat, target.currentLocation.lng], {
        animate: true,
        duration: 0.5
      });
    }
  }, [selectedBusId]);

  const zoomBtnStyle = {
    width: 44,
    height: 44,
    borderRadius: 10,
    display: 'grid',
    placeItems: 'center',
    border: 'var(--border-hairline)',
    backgroundColor: 'var(--topbar-bg)',
    color: 'var(--text-primary)',
    backdropFilter: 'blur(12px)',
    WebkitBackdropFilter: 'blur(12px)',
    boxShadow: 'var(--shadow-sm)',
    cursor: 'pointer'
  };

  const hasLegend = showLegend && (buses.length > 0 || route?.stops?.length > 0 || studentLocations.length > 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, width: '100%', minHeight: height }}>
      <div style={{ position: 'relative', flex: 1, minHeight: 300, height: hasLegend ? undefined : height }}>
        <div
          ref={containerRef}
          role="region"
          aria-label="Interactive school bus tracking map"
          style={{
            width: '100%',
            position: 'absolute', inset: 0,
            height: '100%', minHeight: 300
          }}
        />

        {/* Spatial Map Controls (Top-Right avoids bottom-right Leaflet attribution overlap) */}
        <div
          style={{
            position: 'absolute',
            top: 12,
            right: 12,
            zIndex: 450,
            display: 'flex',
            alignItems: 'center',
            gap: 6
          }}
        >
          <button
            type="button"
            aria-label="Show the whole route"
            title="Centre the map"
            onClick={() => handleFitBounds()}
            style={zoomBtnStyle}
          >
            <LocateFixed size={15} strokeWidth={2} />
          </button>
          <button
            type="button"
            aria-label="Zoom in"
            title="Zoom in"
            onClick={() => mapRef.current?.zoomIn()}
            style={zoomBtnStyle}
          >
            <Plus size={15} strokeWidth={2.2} />
          </button>
          <button
            type="button"
            aria-label="Zoom out"
            title="Zoom out"
            onClick={() => mapRef.current?.zoomOut()}
            style={zoomBtnStyle}
          >
            <Minus size={15} strokeWidth={2.2} />
          </button>
        </div>
      </div>

      {hasLegend ? (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 14,
            padding: '6px 12px',
            borderRadius: 'var(--radius-control)',
            backgroundColor: 'var(--bg-low)',
            border: 'var(--border-hairline)',
            fontSize: 'var(--text-caption)',
            fontWeight: 600,
            color: 'var(--text-secondary)'
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <span style={{ width: 9, height: 9, borderRadius: '50%', backgroundColor: '#15803d' }} />
            Active bus
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span style={{ width: 9, height: 9, borderRadius: '50%', backgroundColor: '#b45309' }} />
            Idle bus
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span style={{ width: 9, height: 9, borderRadius: '50%', backgroundColor: '#b91c1c' }} />
            Delayed trip
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span style={{ width: 9, height: 9, borderRadius: '50%', backgroundColor: '#525252' }} />
            Offline bus
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span style={{ width: 9, height: 9, borderRadius: 3, backgroundColor: 'var(--primary)' }} />
            Designated / Next stop
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span style={{ width: 9, height: 9, borderRadius: '50%', backgroundColor: '#b45309' }} />
            Approaching stop
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span style={{ width: 9, height: 9, borderRadius: '50%', backgroundColor: '#525252' }} />
            Passed stop
          </span>
          {studentLocations.length > 0 ? (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <span style={{ width: 9, height: 9, borderRadius: '50%', backgroundColor: '#b45309' }} />
              Student pickup point
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
