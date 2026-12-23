import { startAuthentication } from '@simplewebauthn/browser';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BusFront,
  CheckCircle2,
  ClipboardList,
  Clock,
  Fingerprint,
  MapPin,
  MessageCircle,
  Plus,
  QrCode,
  RefreshCw,
  Trash2,
  Users
} from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, getApiErrorMessage, resolveAssetUrl } from '../api/client.js';
import { Badge } from '../components/Badge.jsx';
import { Button } from '../components/Button.jsx';
import { Card } from '../components/Card.jsx';
import { ChangePasswordCard } from '../components/ChangePasswordCard.jsx';
import { BusScanModal } from '../components/BusScanModal.jsx';
import { DriverPasskeyCard } from '../components/DriverPasskeyCard.jsx';
import { Input, Select, Textarea } from '../components/FormFields.jsx';
import { Modal } from '../components/Modal.jsx';
import { ProfileAvatar } from '../components/ProfileAvatar.jsx';
import { EmptyState, ErrorState, LoadingState, SuccessBanner } from '../components/StateBlocks.jsx';
import { useAuth } from '../context/AuthContext.jsx';

const FleetMap = lazy(() => import('../components/FleetMap.jsx').then((m) => ({ default: m.FleetMap })));

const boardingLabels = {
  pending: 'Waiting',
  checked_in: 'At pickup',
  picked_up: 'Came',
  dropped_off: 'Dropped off',
  absent: 'Absent'
};
const MANIFEST_FILTERS = [
  ['all', 'All'],
  ['pending', 'Waiting'],
  ['picked_up', 'Came'],
  ['absent', 'Absent'],
  ['dropped_off', 'Dropped off']
];

function driverAssignment(data) {
  const trips = data?.activeTrips || [];
  const current = trips.find((t) => ['in_progress', 'delayed'].includes(t.status));
  const scheduled = trips
    .filter((t) => t.status === 'scheduled')
    .sort((a, b) => new Date(a.scheduledStartAt) - new Date(b.scheduledStartAt));
  const trip = current || scheduled[0];
  const bus = trip
    ? data.buses?.find((b) => String(b._id) === String(trip.busId?._id || trip.busId)) ||
      (trip.busId?.busNumber ? trip.busId : null) ||
      data?.buses?.[0] ||
      null
    : data?.buses?.[0] || null;
  return { bus, trip };
}

export function DriverNavigationScreen() {
  const queryClient = useQueryClient();
  const [banner, setBanner] = useState('');
  const [actionError, setActionError] = useState('');
  const [delayModalOpen, setDelayModalOpen] = useState(false);
  const [addStudentsOpen, setAddStudentsOpen] = useState(false);
  const [delayMinutes, setDelayMinutes] = useState(10);
  const [delayReason, setDelayReason] = useState('');
  const [delayErrors, setDelayErrors] = useState({});
  const [busScanOpen, setBusScanOpen] = useState(false);
  const [checkedBus, setCheckedBus] = useState(null);
  const [gpsRetryTick, setGpsRetryTick] = useState(0);

  const trackingQuery = useQuery({
    queryKey: ['driver', 'live'],
    queryFn: async () => (await api.get('/tracking/live')).data.data,
    refetchInterval: 6000
  });

  const { bus, trip: activeTrip } = driverAssignment(trackingQuery.data);
  const [mapOpen, setMapOpen] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [change, setChange] = useState(null);
  const [finishOpen, setFinishOpen] = useState(false);
  const busScanConfirmed =
    !!checkedBus &&
    checkedBus.tripId === activeTrip?._id &&
    checkedBus.busId === bus?._id &&
    checkedBus.number === bus?.busNumber;
  const scheduled = activeTrip?.status === 'scheduled';
  const devices = useQuery({
    queryKey: ['driver', 'passkeys'],
    queryFn: async () => (await api.get('/auth/passkeys')).data.data
  });

  useEffect(() => {
    setCheckedBus(null);
    setBusScanOpen(false);
    setDelayModalOpen(false);
    setFinishOpen(false);
    setChange(null);
    setActionError('');
    setSearch('');
    setStatusFilter('all');
  }, [activeTrip?._id, bus?._id, bus?.busNumber, scheduled]);

  const confirmAssignedBus = useCallback(
    (scannedCode) => {
      const targetBus = scannedCode || bus?.busNumber;
      setCheckedBus({ tripId: activeTrip?._id, busId: bus?._id, number: targetBus });
      setBusScanOpen(false);
      setBanner(targetBus ? `Bus ${targetBus} verified.` : 'Bus QR verified.');
    },
    [activeTrip?._id, bus?._id, bus?.busNumber]
  );

  const [gpsState, setGpsState] = useState({
    status: 'idle',
    message: 'Location sharing starts when you start a route.'
  });
  const locationRequestInFlight = useRef(false);

  useEffect(() => {
    const isTripActive = activeTrip && ['in_progress', 'delayed'].includes(activeTrip.status);
    if (!isTripActive) {
      setGpsState({ status: 'idle', message: 'Location sharing starts when you start a route.' });
      return undefined;
    }
    if (!navigator.geolocation) {
      setGpsState({ status: 'error', message: 'This device does not support GPS location.' });
      return undefined;
    }
    if (!window.isSecureContext) {
      setGpsState({ status: 'error', message: 'GPS needs a secure website. Open SafeRoad using HTTPS.' });
      return undefined;
    }

    let mounted = true;
    setGpsState({ status: 'requesting', message: 'Allow location access to share the bus position.' });
    const sendDeviceLocation = () => {
      if (locationRequestInFlight.current) return;
      locationRequestInFlight.current = true;
      navigator.geolocation.getCurrentPosition(
        async (position) => {
          if (!mounted) {
            locationRequestInFlight.current = false;
            return;
          }
          const coords = position.coords;
          try {
            await api.patch(`/trips/${activeTrip._id}/location`, {
              lat: coords.latitude,
              lng: coords.longitude,
              speedKmh: coords.speed == null ? null : Math.min(140, Math.max(0, coords.speed * 3.6)),
              heading: coords.heading == null ? null : coords.heading
            });
            if (mounted) {
              setGpsState({
                status: 'live',
                message: `Live location shared · ${new Date().toLocaleTimeString('en-IN', {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit'
                })}`
              });
            }
          } catch (error) {
            if (mounted) {
              setGpsState({
                status: 'error',
                message: getApiErrorMessage(error, 'Could not send GPS location. Check your internet and retry.')
              });
            }
          } finally {
            locationRequestInFlight.current = false;
          }
        },
        (error) => {
          locationRequestInFlight.current = false;
          if (!mounted) return;
          const message =
            error.code === error.PERMISSION_DENIED
              ? 'Location permission is off. Allow location in your browser to share the bus position.'
              : error.code === error.POSITION_UNAVAILABLE
                ? 'Device GPS is not available. SafeRoad will try again.'
                : 'GPS took too long to respond. SafeRoad will try again.';
          setGpsState({ status: 'error', message });
        },
        { enableHighAccuracy: true, maximumAge: 2000, timeout: 10000 }
      );
    };

    sendDeviceLocation();
    const interval = window.setInterval(sendDeviceLocation, 5000);
    return () => {
      mounted = false;
      window.clearInterval(interval);
    };
  }, [activeTrip?._id, activeTrip?.status, gpsRetryTick]);

  const tripDetailQuery = useQuery({
    queryKey: ['trip', activeTrip?._id],
    enabled: Boolean(activeTrip?._id),
    queryFn: async () => (await api.get(`/trips/${activeTrip._id}`)).data.data,
    refetchInterval: 6000
  });

  const tripAction = useMutation({
    mutationFn: async ({ action, busNumber, tripId }) => {
      const optionsResponse = await api.post('/auth/passkeys/trip/options', { tripId, action });
      const { options, challengeToken } = optionsResponse.data.data;
      const credential = await startAuthentication({ optionsJSON: options });
      return api.post(`/trips/${tripId}/${action}`, {
        ...(busNumber ? { busNumber } : {}),
        challengeToken,
        credential
      });
    },
    onSuccess: async (_, variables) => {
      setActionError('');
      setFinishOpen(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['driver', 'live'] }),
        queryClient.invalidateQueries({ queryKey: ['trip', variables.tripId] })
      ]);
      if (variables.action === 'start') setBanner('Checked in. Your route has started.');
      if (variables.action === 'complete') setBanner('Checked out. Your route is finished.');
    },
    onError: (err) =>
      setActionError(
        err?.name === 'NotAllowedError'
          ? 'The phone check was cancelled. Try again and confirm with face, fingerprint, or device PIN.'
          : getApiErrorMessage(err, 'Could not update route')
      )
  });

  const delayMutation = useMutation({
    mutationFn: async () =>
      api.patch(`/trips/${activeTrip._id}/delay`, {
        delayMinutes: Number(delayMinutes),
        delayReason
      }),
    onSuccess: () => {
      setActionError('');
      setDelayModalOpen(false);
      setDelayReason('');
      setBanner('Delay sent to parents and school.');
      queryClient.invalidateQueries({ queryKey: ['driver', 'live'] });
      queryClient.invalidateQueries({ queryKey: ['trip', activeTrip?._id] });
    },
    onError: (err) => setActionError(getApiErrorMessage(err, 'Could not flag delay'))
  });

  const checkinMutation = useMutation({
    mutationFn: async ({ studentId, status, tripId }) =>
      api.patch(`/trips/${tripId}/checkins/${studentId}`, { status }),
    onSuccess: async (response, variables) => {
      setActionError('');
      setChange(null);
      const key = ['trip', variables.tripId];
      await queryClient.cancelQueries({ queryKey: key });
      queryClient.setQueryData(key, response.data.data);
    },
    onError: (err) => setActionError(getApiErrorMessage(err, 'Could not update check-in'))
  });

  const eligibleStudentsQuery = useQuery({
    queryKey: ['trip', activeTrip?._id, 'eligible-students'],
    enabled: Boolean(addStudentsOpen && activeTrip?._id && activeTrip.status === 'scheduled'),
    queryFn: async () => (await api.get(`/trips/${activeTrip._id}/eligible-students`)).data.data
  });

  const rosterMutation = useMutation({
    mutationFn: ({ studentId, remove = false }) =>
      remove
        ? api.delete(`/trips/${activeTrip._id}/students/${studentId}`)
        : api.post(`/trips/${activeTrip._id}/students`, { studentId }),
    onSuccess: (_, variables) => {
      setActionError('');
      setBanner(variables.remove ? 'Student removed from this trip list.' : 'Student added to this trip list.');
      setAddStudentsOpen(false);
      queryClient.invalidateQueries({ queryKey: ['trip', activeTrip?._id] });
      queryClient.invalidateQueries({ queryKey: ['driver', 'live'] });
      queryClient.invalidateQueries({ queryKey: ['trip', activeTrip?._id, 'eligible-students'] });
    },
    onError: (err) => setActionError(getApiErrorMessage(err, 'Could not update the trip list'))
  });

  if (trackingQuery.isLoading) return <LoadingState rows={3} label="Loading route navigation" />;
  if (trackingQuery.isError) {
    return <ErrorState message={getApiErrorMessage(trackingQuery.error)} onRetry={() => trackingQuery.refetch()} />;
  }

  const route = tripDetailQuery.data?.trip?.routeId || activeTrip?.routeId || bus?.assignedRouteId || null;
  const stopEtas = tripDetailQuery.data?.stopEtas || [];
  const nextStop =
    stopEtas.find((s) => s.status === 'approaching') ||
    stopEtas.find((s) => s.status === 'upcoming') ||
    (!stopEtas.length && route?.stops?.[0]) ||
    null;
  const studentCheckins = tripDetailQuery.data?.trip?.studentCheckins || [];
  const totalStudents = studentCheckins.length;
  const checkedInCount = studentCheckins.filter((entry) => entry.status === 'checked_in').length;
  const onBusCount = studentCheckins.filter((entry) => entry.status === 'picked_up').length;
  const droppedOffCount = studentCheckins.filter((entry) => entry.status === 'dropped_off').length;
  const absentCount = studentCheckins.filter((entry) => entry.status === 'absent').length;
  const remainingCount = studentCheckins.filter((entry) => entry.status === 'pending').length;
  const canUpdateBoarding = ['in_progress', 'delayed'].includes(activeTrip?.status);
  const studentLocations = studentCheckins
    .map((entry) => {
      const student = entry.studentId;
      if (!student || typeof student !== 'object') return null;
      const personalLocation =
        route?.direction === 'afternoon_dropoff'
          ? student.dropoffLocation || student.pickupLocation
          : student.pickupLocation || student.dropoffLocation;
      const stopId =
        entry.stopId ||
        (route?.direction === 'afternoon_dropoff'
          ? student.dropoffStopId || student.pickupStopId
          : student.pickupStopId || student.dropoffStopId);
      const stop = route?.stops?.find((item) => String(item._id) === String(stopId));
      const location = personalLocation || stop || null;
      return location
        ? {
            name: student.fullName,
            address: personalLocation?.address,
            stopName: stop?.name,
            lat: location.lat,
            lng: location.lng,
            status: entry.status,
            statusLabel: boardingLabels[entry.status] || 'Waiting'
          }
        : null;
    })
    .filter(Boolean);

  const hasPasskey = Boolean(devices.data?.length);
  const needsSetup = scheduled && devices.isSuccess && !hasPasskey;
  const filtered = studentCheckins.filter(({ studentId, status }) => {
    const currentStatus = status || 'pending';
    const matchesStatus =
      statusFilter === 'all' ||
      (statusFilter === 'picked_up'
        ? currentStatus === 'picked_up' || currentStatus === 'checked_in'
        : currentStatus === statusFilter);
    const needle = search.trim().toLowerCase();
    const matchesSearch =
      !needle ||
      (studentId?.fullName || '').toLowerCase().includes(needle) ||
      (studentId?.studentCode || '').toLowerCase().includes(needle);
    return matchesStatus && matchesSearch;
  });
  const mark = (studentId, status) => checkinMutation.mutate({ tripId: activeTrip._id, studentId, status });
  const error = actionError && <ErrorState title="Please try again" message={actionError} />;
  function closeDialog() {
    setActionError('');
    setChange(null);
    setFinishOpen(false);
  }

  return (
    <div className="school-home ride-home">
      <SuccessBanner message={banner} onDismiss={() => setBanner('')} />
      {!change && !finishOpen && !delayModalOpen && !addStudentsOpen && error}

      {/* Hero assignment & scanner actions — ALWAYS exposes scanner */}
      <section className={canUpdateBoarding ? 'school-panel ride-brief' : 'welcome'}>
        <div>
          <div className="driver-hero-meta">
            <strong>
              {bus ? `Bus ${bus.busNumber}` : 'My bus'}
              {route?.name ? ` · ${route.name}` : ''}
            </strong>
            {activeTrip ? <Badge status={activeTrip.status} /> : <Badge status="inactive" />}
          </div>
          <h1>
            {!bus && !activeTrip
              ? 'No bus assigned yet'
              : !activeTrip
                ? 'Ready for your next trip'
                : scheduled
                  ? busScanConfirmed
                    ? hasPasskey
                      ? 'Ready to start trip'
                      : 'Bus confirmed — set up phone'
                    : 'Scan your bus to start'
                  : nextStop
                    ? `Next stop · ${nextStop.name}`
                    : 'Last stop reached'}
          </h1>
          <p>
            {!bus && !activeTrip
              ? 'Ask the school office to assign your bus and route. You can still test the bus QR scanner below.'
              : !activeTrip
                ? [
                    bus?.plateNumber && `Plate ${bus.plateNumber}`,
                    bus?.capacity && `${bus.capacity} seats`,
                    route?.stops?.length ? `${route.stops.length} stops` : 'No trip scheduled yet'
                  ]
                    .filter(Boolean)
                    .join(' · ')
                : scheduled
                  ? activeTrip.scheduledStartAt
                    ? `Scheduled · ${new Date(activeTrip.scheduledStartAt).toLocaleString('en-IN', {
                        dateStyle: 'short',
                        timeStyle: 'short'
                      })}`
                    : 'Complete both checks below to start the trip.'
                  : [
                      nextStop?.address,
                      nextStop?.etaMinutes != null && `About ${nextStop.etaMinutes} min`,
                      activeTrip.status === 'delayed' &&
                        (activeTrip.delayMinutes ? `Running ${activeTrip.delayMinutes} min late` : 'Running late')
                    ]
                      .filter(Boolean)
                      .join(' · ')}
          </p>

          <div className="school-buttons driver-hero-actions">
            {scheduled && busScanConfirmed && hasPasskey ? (
              <Button
                size="lg"
                loading={tripAction.isPending}
                onClick={() =>
                  tripAction.mutate({ action: 'start', tripId: activeTrip._id, busNumber: bus?.busNumber })
                }
              >
                Check in &amp; start trip
              </Button>
            ) : null}

            <Button
              size={scheduled && !busScanConfirmed ? 'lg' : 'md'}
              variant={scheduled && !busScanConfirmed ? 'primary' : 'secondary'}
              onClick={() => setBusScanOpen(true)}
            >
              <QrCode size={19} aria-hidden="true" />
              {busScanConfirmed ? 'Bus verified · Re-scan' : 'Scan bus QR'}
            </Button>

            {canUpdateBoarding ? (
              <Button variant="secondary" onClick={() => setDelayModalOpen(true)}>
                <Clock size={18} aria-hidden="true" /> Bus is late
              </Button>
            ) : null}
          </div>
        </div>
      </section>

      {/* Quick status KPI strip */}
      <div className="driver-stats" aria-label="Driver status summary">
        <div className="school-panel driver-stat">
          <BusFront size={19} aria-hidden="true" />
          <div>
            <strong>{bus ? bus.busNumber : 'Unassigned'}</strong>
            <small>{bus?.plateNumber || 'Assigned bus'}</small>
          </div>
        </div>
        <div className="school-panel driver-stat">
          <MapPin size={19} aria-hidden="true" />
          <div>
            <strong>{route?.stops?.length || 0} stops</strong>
            <small>{route?.code || 'No route yet'}</small>
          </div>
        </div>
        <div className="school-panel driver-stat">
          <Users size={19} aria-hidden="true" />
          <div>
            <strong>{activeTrip ? `${onBusCount}/${totalStudents}` : '0'}</strong>
            <small>{activeTrip ? 'Students on bus' : 'No active trip'}</small>
          </div>
        </div>
        <Link to="/driver/profile" className="school-panel driver-stat">
          <Fingerprint size={19} aria-hidden="true" />
          <div>
            <strong>
              {devices.isLoading
                ? 'Checking…'
                : devices.isError
                  ? 'Retry'
                  : hasPasskey
                    ? 'Ready'
                    : 'Set up'}
            </strong>
            <small>Phone check-in</small>
          </div>
        </Link>
      </div>

      {/* Quick actions bar */}
      <div className="driver-quick-bar" role="navigation" aria-label="Driver quick tools">
        <button type="button" className="school-panel driver-quick-btn" onClick={() => setBusScanOpen(true)}>
          <QrCode size={18} aria-hidden="true" />
          <span>Bus QR Scanner</span>
        </button>
        <Link to="/trips" className="school-panel driver-quick-btn">
          <ClipboardList size={18} aria-hidden="true" />
          <span>Trip History</span>
        </Link>
        <Link to="/driver/issues" className="school-panel driver-quick-btn">
          <MessageCircle size={18} aria-hidden="true" />
          <span>Report Problem</span>
        </Link>
      </div>

      {/* Pre-trip checklist when scheduled */}
      {scheduled ? (
        <section className="school-panel driver-checklist" aria-label="Pre-trip checklist">
          <div className="school-line">
            <div>
              <h2>Before you start</h2>
              <small>Complete both steps, then tap Check in &amp; start trip.</small>
            </div>
          </div>
          <div className="school-line">
            <div>
              <strong className="driver-check-title">
                <CheckCircle2
                  size={18}
                  aria-hidden="true"
                  className={busScanConfirmed ? 'is-done' : 'is-pending'}
                />
                1. Scan bus sticker {bus?.busNumber ? `(${bus.busNumber})` : ''}
              </strong>
              <small>
                {busScanConfirmed
                  ? `Bus ${bus?.busNumber} is verified for this trip.`
                  : 'Use the camera, upload a QR image, or enter the code next to the sticker.'}
              </small>
            </div>
            <Button
              size="sm"
              variant={busScanConfirmed ? 'secondary' : 'primary'}
              onClick={() => setBusScanOpen(true)}
            >
              <QrCode size={16} aria-hidden="true" />
              {busScanConfirmed ? 'Scan again' : 'Scan now'}
            </Button>
          </div>
          <div className="school-line">
            <div>
              <strong className="driver-check-title">
                <CheckCircle2
                  size={18}
                  aria-hidden="true"
                  className={hasPasskey ? 'is-done' : 'is-pending'}
                />
                2. Confirm phone check-in
              </strong>
              <small>
                {devices.isLoading
                  ? 'Checking saved devices…'
                  : devices.isError
                    ? getApiErrorMessage(devices.error, 'Could not check your phone.')
                    : hasPasskey
                      ? 'Your phone is ready for face, fingerprint, or PIN check-in.'
                      : 'Register face, fingerprint, or device PIN below before starting.'}
              </small>
            </div>
            {devices.isError ? (
              <Button size="sm" variant="secondary" onClick={() => devices.refetch()}>
                Retry
              </Button>
            ) : hasPasskey ? (
              <Badge tone="green">Ready</Badge>
            ) : (
              <Badge status="pending" />
            )}
          </div>
        </section>
      ) : null}

      {needsSetup ? <DriverPasskeyCard /> : null}

      {canUpdateBoarding ? (
        <div className="school-panel school-line ride-tools">
          <div>
            <strong>{gpsState.status === 'live' ? 'Location sharing is on' : 'Bus location'}</strong>
            <small role={gpsState.status === 'error' ? 'alert' : undefined}>{gpsState.message}</small>
          </div>
          {gpsState.status === 'error' ? (
            <Button variant="secondary" onClick={() => setGpsRetryTick((n) => n + 1)}>
              <RefreshCw size={17} aria-hidden="true" /> Retry GPS
            </Button>
          ) : null}
          <Button variant="secondary" onClick={() => setDelayModalOpen(true)}>
            <Clock size={18} aria-hidden="true" /> Bus is late
          </Button>
          <Button variant="primary" onClick={() => setFinishOpen(true)}>
            Finish trip
          </Button>
          <small>Keep this page open to share location. Use your phone only when parked.</small>
        </div>
      ) : null}

      {/* Route Map & Stops — open by default */}
      {route ? (
        <details
          open={mapOpen}
          className="school-panel ride-details"
          onToggle={(e) => setMapOpen(e.currentTarget.open)}
        >
          <summary>
            <MapPin size={20} aria-hidden="true" />
            Route map and stops ({route.stops?.length || 0})
          </summary>
          {mapOpen ? (
            <>
              <div style={{ padding: '0 14px 14px' }}>
                <Suspense fallback={<LoadingState rows={4} label="Loading route map" />}>
                  <FleetMap
                    showLegend={false}
                    buses={canUpdateBoarding && bus ? [{ ...bus, isDelayed: activeTrip?.status === 'delayed' }] : []}
                    route={route}
                    studentLocations={studentLocations}
                    stopEtas={stopEtas}
                    highlightStopIds={nextStop ? [String(nextStop.stopId || nextStop._id)] : []}
                    height="320px"
                  />
                </Suspense>
              </div>
              {(route.stops || []).map((stop) => {
                const eta = stopEtas.find((item) => String(item.stopId) === String(stop._id));
                return (
                  <div className="school-line" key={stop._id}>
                    <div>
                      <strong>
                        {stop.order}. {stop.name}
                      </strong>
                      {stop.address ? <small>{stop.address}</small> : null}
                    </div>
                    {eta?.status === 'passed' ? (
                      <Badge status="completed" />
                    ) : eta?.etaMinutes != null ? (
                      <Badge tone="tint">{eta.etaMinutes} min</Badge>
                    ) : null}
                  </div>
                );
              })}
            </>
          ) : null}
        </details>
      ) : null}

      {tripDetailQuery.isLoading ? (
        <LoadingState rows={2} label="Getting names" />
      ) : tripDetailQuery.isError ? (
        <ErrorState
          title="Could not get student names"
          message={getApiErrorMessage(tripDetailQuery.error)}
          onRetry={() => tripDetailQuery.refetch()}
        />
      ) : activeTrip ? (
        <section className="school-panel ride-list">
          <div className="school-line">
            <div>
              <h2>Students ({totalStudents})</h2>
              {canUpdateBoarding ? (
                <small aria-live="polite">
                  {onBusCount + checkedInCount} came · {absentCount} absent · {remainingCount} waiting · {droppedOffCount} dropped off
                </small>
              ) : (
                <small>Tap Came or Absent once the trip starts. You can adjust the list before starting.</small>
              )}
            </div>
            {scheduled ? (
              <div className="school-buttons">
                <Button variant="secondary" onClick={() => setAddStudentsOpen(true)}>
                  <Plus size={18} aria-hidden="true" /> Add student
                </Button>
              </div>
            ) : null}
          </div>

          {totalStudents > 0 ? (
            <div className="school-line driver-manifest-controls">
              <Input
                type="search"
                aria-label="Find a student"
                placeholder="Search name or student ID…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              {canUpdateBoarding ? (
                <div className="driver-filter-chips" role="group" aria-label="Filter students">
                  {MANIFEST_FILTERS.map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={statusFilter === key}
                      className={`driver-chip ${statusFilter === key ? 'active' : ''}`}
                      onClick={() => setStatusFilter(key)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}

          {!filtered.length ? (
            <div className="school-line">
              {search || statusFilter !== 'all' ? 'No match. Try another filter.' : 'No students on this trip yet.'}
            </div>
          ) : null}

          {filtered.map((entry, index) => {
            const st = entry.studentId;
            const id = st?._id || st;
            const drop = route?.direction === 'afternoon_dropoff';
            const point = drop ? st?.dropoffLocation || st?.pickupLocation : st?.pickupLocation || st?.dropoffLocation;
            const stopId =
              entry.stopId ||
              (drop ? st?.dropoffStopId || st?.pickupStopId : st?.pickupStopId || st?.dropoffStopId);
            const stop = route?.stops?.find((item) => String(item._id) === String(stopId));
            const came = entry.status === 'picked_up' || entry.status === 'checked_in';
            const absent = entry.status === 'absent';
            const dropped = entry.status === 'dropped_off';
            return (
              <div className="school-line ride-student" key={id || index}>
                <div>
                  <strong>
                    {st?.fullName || 'Name unavailable'}
                    {st?.grade ? ` · ${st.grade}` : ''}
                  </strong>
                  <small>
                    {st?.studentCode ? `${st.studentCode} · ` : ''}
                    {point?.address || stop?.name || stop?.address || 'Stop not set'}
                  </small>
                  {canUpdateBoarding ? <b>{boardingLabels[entry.status] || 'Waiting'}</b> : null}
                </div>
                {id ? (
                  <div className="school-buttons" role="group" aria-label={`Attendance for ${st?.fullName || 'student'}`}>
                    {canUpdateBoarding ? (
                      <>
                        <Button
                          variant={came ? 'primary' : 'secondary'}
                          disabled={checkinMutation.isPending || came}
                          aria-pressed={came}
                          aria-label={`Mark ${st?.fullName || 'student'} came`}
                          onClick={() => mark(id, 'picked_up')}
                        >
                          Came
                        </Button>
                        <Button
                          variant={absent ? 'danger' : 'secondary'}
                          disabled={checkinMutation.isPending || absent}
                          aria-pressed={absent}
                          aria-label={`Mark ${st?.fullName || 'student'} absent`}
                          onClick={() => mark(id, 'absent')}
                        >
                          Absent
                        </Button>
                        {came ? (
                          <Button
                            variant="secondary"
                            disabled={checkinMutation.isPending}
                            aria-label={`Mark ${st?.fullName || 'student'} dropped off`}
                            onClick={() => mark(id, 'dropped_off')}
                          >
                            Dropped off
                          </Button>
                        ) : dropped ? (
                          <Button
                            variant="ghost"
                            disabled={checkinMutation.isPending}
                            onClick={() => {
                              setActionError('');
                              setChange({ id, name: st?.fullName, status: entry.status });
                            }}
                          >
                            Change
                          </Button>
                        ) : null}
                      </>
                    ) : (
                      <Button
                        variant="secondary"
                        disabled={checkinMutation.isPending || rosterMutation.isPending}
                        onClick={() => {
                          setActionError('');
                          setChange({ id, name: st?.fullName, status: entry.status });
                        }}
                      >
                        <Trash2 size={16} aria-hidden="true" /> Remove
                      </Button>
                    )}
                  </div>
                ) : null}
              </div>
            );
          })}
        </section>
      ) : null}

      <Modal isOpen={!!change} title={change?.name || 'Student'} onClose={closeDialog}>
        {error}
        {scheduled ? (
          <>
            <p>Remove this student from this trip only?</p>
            <div className="school-buttons">
              <Button variant="secondary" onClick={closeDialog}>
                Cancel
              </Button>
              <Button
                variant="danger"
                loading={rosterMutation.isPending}
                onClick={() =>
                  rosterMutation.mutate({ studentId: change.id, remove: true }, { onSuccess: closeDialog })
                }
              >
                Remove from trip
              </Button>
            </div>
          </>
        ) : (
          <div className="ride-options">
            {Object.entries(boardingLabels).map(([status, label]) => (
              <Button
                key={status}
                variant={change?.status === status ? 'primary' : 'secondary'}
                disabled={change?.status === status || checkinMutation.isPending}
                onClick={() => mark(change.id, status)}
              >
                {label}
              </Button>
            ))}
          </div>
        )}
      </Modal>

      <Modal isOpen={finishOpen} title="Have you reached the last stop?" onClose={closeDialog}>
        {error}
        <p>
          {onBusCount
            ? `${onBusCount} still marked on the bus. Check the student list before you finish.`
            : 'Check that everyone has got off. Then confirm on your phone.'}
        </p>
        <div className="school-buttons">
          <Button variant="secondary" onClick={closeDialog}>
            Go back
          </Button>
          <Button
            disabled={!canUpdateBoarding || tripDetailQuery.isError || tripDetailQuery.isLoading || checkinMutation.isPending}
            loading={tripAction.isPending}
            onClick={() => tripAction.mutate({ action: 'complete', tripId: activeTrip._id })}
          >
            Check out &amp; finish trip
          </Button>
        </div>
      </Modal>

      <Modal
        isOpen={addStudentsOpen}
        title="Add a student to this trip"
        subtitle="You can add students already assigned to this route. This will not create a school record."
        onClose={() => {
          setActionError('');
          setAddStudentsOpen(false);
        }}
      >
        {error}
        {eligibleStudentsQuery.isLoading ? <LoadingState rows={3} label="Loading eligible students" /> : null}
        {eligibleStudentsQuery.isError ? (
          <ErrorState
            title="Could not load students"
            message={getApiErrorMessage(eligibleStudentsQuery.error)}
            onRetry={() => eligibleStudentsQuery.refetch()}
          />
        ) : null}
        {!eligibleStudentsQuery.isLoading &&
        !eligibleStudentsQuery.isError &&
        eligibleStudentsQuery.data?.length === 0 ? (
          <EmptyState
            title="No more students to add"
            description="All active students assigned to this route are already on the trip list."
          />
        ) : null}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {(eligibleStudentsQuery.data || []).map((student) => (
            <div
              key={student._id}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                padding: 10,
                border: 'var(--border-hairline)',
                borderRadius: 'var(--radius-control)'
              }}
            >
              <div>
                <strong>{student.fullName}</strong>
                <div style={{ color: 'var(--text-secondary)', fontSize: 'var(--text-caption)' }}>
                  {student.grade} · {student.pickupPoint?.address || student.pickupPoint?.name || 'No pickup point on file'}
                </div>
              </div>
              <Button
                size="sm"
                loading={rosterMutation.isPending}
                onClick={() => rosterMutation.mutate({ studentId: student._id })}
              >
                Add
              </Button>
            </div>
          ))}
        </div>
      </Modal>

      <BusScanModal
        isOpen={busScanOpen}
        busNumber={bus?.busNumber}
        onClose={() => setBusScanOpen(false)}
        onConfirm={confirmAssignedBus}
      />

      <Modal
        isOpen={delayModalOpen}
        title="Bus is late"
        subtitle="Parents on this route and school admins will be notified immediately."
        onClose={() => {
          setActionError('');
          setDelayErrors({});
          setDelayModalOpen(false);
        }}
      >
        {error}
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            const nextErrors = {};
            const mins = Number(delayMinutes);
            if (!Number.isFinite(mins) || mins < 1 || mins > 180) {
              nextErrors.delayMinutes = 'Enter a delay between 1 and 180 minutes.';
            }
            if (delayReason.trim().length < 3) {
              nextErrors.delayReason = 'Enter a short reason (at least 3 characters).';
            }
            setDelayErrors(nextErrors);
            if (Object.keys(nextErrors).length > 0) return;
            delayMutation.mutate();
          }}
          style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
        >
          <Input
            label="How many minutes late?"
            type="number"
            min={1}
            max={180}
            required
            error={delayErrors.delayMinutes}
            value={delayMinutes}
            onChange={(e) => {
              setDelayMinutes(e.target.value);
              if (delayErrors.delayMinutes) setDelayErrors((prev) => ({ ...prev, delayMinutes: '' }));
            }}
          />
          <Textarea
            label="Why is the bus late?"
            minLength={3}
            maxLength={240}
            placeholder="Heavy traffic near the market"
            rows={3}
            required
            error={delayErrors.delayReason}
            value={delayReason}
            onChange={(e) => {
              setDelayReason(e.target.value);
              if (delayErrors.delayReason) setDelayErrors((prev) => ({ ...prev, delayReason: '' }));
            }}
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <Button variant="ghost" onClick={() => setDelayModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="danger" loading={delayMutation.isPending}>
              Tell parents and school
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function DriverIssuesScreen() {
  const queryClient = useQueryClient();
  const [severity, setSeverity] = useState('medium');
  const [category, setCategory] = useState('delay');
  const [locationLabel, setLocationLabel] = useState('');
  const [description, setDescription] = useState('');
  const [photoKey, setPhotoKey] = useState(0);
  const [attachment, setAttachment] = useState(null);
  const [banner, setBanner] = useState('');
  const [formError, setFormError] = useState('');
  const [descriptionError, setDescriptionError] = useState('');

  const incidentsQuery = useQuery({
    queryKey: ['driver', 'issues'],
    queryFn: async () => (await api.get('/incidents', { params: { limit: 20 } })).data.data
  });

  const trackingQuery = useQuery({
    queryKey: ['driver', 'live'],
    queryFn: async () => (await api.get('/tracking/live')).data.data
  });
  const busId = driverAssignment(trackingQuery.data).bus?._id;

  const submitMutation = useMutation({
    mutationFn: async () => {
      setFormError('');
      setBanner('');
      const fd = new FormData();
      fd.append('title', description.trim().replace(/\s+/g, ' ').slice(0, 100));
      fd.append('severity', severity);
      fd.append('category', category);
      fd.append('description', description);
      if (locationLabel) fd.append('locationLabel', locationLabel);
      if (busId) fd.append('busId', busId);
      if (attachment) fd.append('attachment', attachment);
      return api.post('/incidents', fd, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
    },
    onSuccess: () => {
      setLocationLabel('');
      setDescription('');
      setAttachment(null);
      setPhotoKey((previous) => previous + 1);
      setBanner('Message sent to school.');
      queryClient.invalidateQueries({ queryKey: ['driver', 'issues'] });
    },
    onError: (err) => setFormError(getApiErrorMessage(err, 'Could not report issue'))
  });

  const issues = incidentsQuery.data || [];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="screen-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="screen-title">Get help</h1>
        </div>
      </div>

      <SuccessBanner message={banner} onDismiss={() => setBanner('')} />
      {formError ? <ErrorState title="Could not send report" message={formError} /> : null}

      <Card>
        <h2 style={{ margin: '0 0 12px' }}>Tell the school</h2>
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (description.trim().length < 5) {
              setDescriptionError('Tell us what happened (at least 5 characters).');
              return;
            }
            setDescriptionError('');
            submitMutation.mutate();
          }}
          style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
        >
          <div className="grid-2">
            <Select label="What is the problem?" value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="delay">Bus is late</option>
              <option value="breakdown">Bus breakdown</option>
              <option value="safety">Safety</option>
              <option value="other">Other</option>
            </Select>
            <div className="field-group">
              <Select label="How urgent is it?" value={severity} onChange={(e) => setSeverity(e.target.value)}>
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="critical">Critical</option>
              </Select>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                Choose High or Critical for safety risks or breakdowns stopping the bus.
              </span>
            </div>
          </div>
          <Input
            label="Location (optional)"
            placeholder="Near the railway station"
            value={locationLabel}
            onChange={(e) => setLocationLabel(e.target.value)}
          />
          <Textarea
            label="Tell us what happened"
            minLength={5}
            maxLength={1000}
            placeholder="Include stop name, road conditions, or bus details"
            rows={3}
            error={descriptionError}
            value={description}
            onChange={(e) => {
              setDescription(e.target.value);
              if (descriptionError) setDescriptionError('');
            }}
            required
          />
          <div className="field-group">
            <label htmlFor="driver-issue-photo" className="field-label">
              Add a photo (optional)
            </label>
            <input
              id="driver-issue-photo"
              key={photoKey}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="field-control"
              onChange={(e) => setAttachment(e.target.files?.[0] || null)}
            />
          </div>
          <Button type="submit" loading={submitMutation.isPending} style={{ alignSelf: 'flex-start' }}>
            Send to school
          </Button>
        </form>
      </Card>

      <Card>
        <h2 style={{ margin: '0 0 12px' }}>Your messages</h2>
        {incidentsQuery.isLoading ? (
          <LoadingState rows={2} label="Loading reported issues" />
        ) : incidentsQuery.isError ? (
          <ErrorState
            title="Could not load reported issues"
            message={getApiErrorMessage(incidentsQuery.error)}
            onRetry={() => incidentsQuery.refetch()}
          />
        ) : issues.length === 0 ? (
          <p style={{ margin: 0, maxWidth: '65ch', color: 'var(--text-secondary)' }}>No messages yet.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {issues.map((item) => (
              <div
                key={item._id}
                style={{
                  padding: 12,
                  borderRadius: 'var(--radius-control)',
                  backgroundColor: 'var(--bg-low)',
                  border: 'var(--border-hairline)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                    {item.title}
                  </h3>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    {item.severity ? <Badge status={item.severity} /> : null}
                    <Badge status={item.status} />
                  </div>
                </div>
                <p style={{ margin: 0, maxWidth: '65ch', fontSize: '0.875rem', color: 'var(--text-secondary)' }}>
                  {item.description}
                </p>
                {item.attachmentUrl ? (
                  <a
                    href={resolveAssetUrl(item.attachmentUrl)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-action-link"
                    style={{ fontSize: '0.8125rem' }}
                  >
                    View attached photo
                  </a>
                ) : null}
                {item.resolutionNotes ? (
                  <div style={{ fontSize: '0.8125rem', color: 'var(--primary-ink)', fontWeight: 500 }}>
                    Admin response: {item.resolutionNotes}
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

export function DriverProfileScreen() {
  const { user, refreshProfile } = useAuth();
  const [name, setName] = useState(user?.name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [banner, setBanner] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [nameError, setNameError] = useState('');

  useEffect(() => {
    setName(user?.name || '');
    setPhone(user?.phone || '');
  }, [user]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      setErrorMsg('');
      setBanner('');
      return api.patch('/auth/me', { name, phone });
    },
    onSuccess: async () => {
      await refreshProfile();
      setBanner('Driver profile updated.');
    },
    onError: (err) => setErrorMsg(getApiErrorMessage(err, 'Could not update profile'))
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="screen-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="screen-title">Profile</h1>
        </div>
      </div>

      <SuccessBanner message={banner} onDismiss={() => setBanner('')} />
      {errorMsg ? <ErrorState title="Update failed" message={errorMsg} /> : null}

      <Card>
        <h2 style={{ margin: '0 0 14px' }}>My details</h2>
        <div style={{ paddingBottom: 16, marginBottom: 16, borderBottom: 'var(--border-hairline)' }}>
          <ProfileAvatar user={user} size="lg" editable onUpdated={refreshProfile} />
        </div>
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (name.trim().length < 2) {
              setNameError('Enter your full name (at least 2 characters).');
              return;
            }
            setNameError('');
            saveMutation.mutate();
          }}
          style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
        >
          <Input
            label="Full name"
            value={name}
            error={nameError}
            onChange={(e) => {
              setName(e.target.value);
              if (nameError) setNameError('');
            }}
            required
          />
          <div>
            <Input label="Email" value={user?.email || ''} disabled />
            <p style={{ margin: '4px 0 0', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
              Managed by your school admin. Contact them to change your email.
            </p>
          </div>
          <Input label="Phone number" value={phone} onChange={(e) => setPhone(e.target.value)} />
          {user?.driverMeta?.licenseNumber ? (
            <div>
              <Input label="Licence number" value={user.driverMeta.licenseNumber} disabled />
              <p style={{ margin: '4px 0 0', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                Managed by your school admin. Contact them if your license details change.
              </p>
            </div>
          ) : null}
          <Button type="submit" loading={saveMutation.isPending} style={{ alignSelf: 'flex-start' }}>
            Save profile
          </Button>
        </form>
      </Card>

      <DriverPasskeyCard />

      <ChangePasswordCard />
    </div>
  );
}
