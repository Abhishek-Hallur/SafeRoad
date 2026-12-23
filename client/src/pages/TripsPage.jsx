import { schoolOptions } from '../api/schoolOptions.js';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowUpRight,
  Bus,
  CheckCircle2,
  Clock,
  Navigation,
  Play,
  Plus,
  Users
} from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, getApiErrorMessage } from '../api/client.js';
import { Badge, StopEtaBadge } from '../components/Badge.jsx';
import { Button } from '../components/Button.jsx';
import { Card, StatCard } from '../components/Card.jsx';
import { FleetMap } from '../components/FleetMap.jsx';
import { Input, Select } from '../components/FormFields.jsx';
import { Modal } from '../components/Modal.jsx';
import { Pagination } from '../components/Pagination.jsx';
import { EmptyState, ErrorState, LoadingState, SuccessBanner } from '../components/StateBlocks.jsx';
import { useAuth } from '../context/AuthContext.jsx';

const TRIP_STATUS_TABS = [
  { value: '', label: 'All Trips' },
  { value: 'scheduled', label: 'Scheduled' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'delayed', label: 'Delayed' },
  { value: 'completed', label: 'Completed' }
];

function getInitials(name) {
  if (!name) return '?';
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');
}

export function TripsPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({ busId: '', routeId: '' });
  const [formErrors, setFormErrors] = useState({});
  const [banner, setBanner] = useState('');
  const [formError, setFormError] = useState('');

  const tripsQuery = useQuery({
    queryKey: ['trips', page, status],
    queryFn: async () => {
      const res = await api.get('/trips', {
        params: { page, limit: 10, status: status || undefined }
      });
      return res.data;
    }
  });

  const busesQuery = useQuery({
    queryKey: ['buses', 'school-options'],
    enabled: modalOpen,
    queryFn: ({ signal }) => schoolOptions('/buses', {}, signal)
  });

  const routesQuery = useQuery({
    queryKey: ['routes', 'school-options'],
    enabled: modalOpen,
    queryFn: ({ signal }) => schoolOptions('/routes', {}, signal)
  });

  const createMutation = useMutation({
    mutationFn: (payload) => api.post('/trips', payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['trips'] });
      setModalOpen(false);
      setBanner('Trip scheduled. The student list is ready.');
    },
    onError: (err) => setFormError(getApiErrorMessage(err))
  });

  const trips = tripsQuery.data?.data || [];
  const totalTrips = tripsQuery.data?.meta?.total ?? trips.length;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title">Trips</h1>
        </div>
        {['manager', 'admin'].includes(user?.role) ? (
          <Button
            onClick={() => {
              setFormError('');
              setModalOpen(true);
            }}
          >
            <Plus size={17} />
            <span>Schedule trip</span>
          </Button>
        ) : null}
      </div>

      <SuccessBanner message={banner} onDismiss={() => setBanner('')} />

      <Card style={{ padding: 14 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            flexWrap: 'wrap'
          }}
        >
          <div className="segmented-bar" role="group" aria-label="Filter trips by status">
            {TRIP_STATUS_TABS.map((tab) => {
              const active = status === tab.value;
              return (
                <button
                  key={tab.value || 'all'}
                  type="button"
                  aria-pressed={active}
                  className={`segmented-tab ${active ? 'active' : ''}`}
                  onClick={() => {
                    setStatus(tab.value);
                    setPage(1);
                  }}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
          <span className="mono" style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
            Showing {trips.length} of {totalTrips}
          </span>
        </div>
      </Card>

      {tripsQuery.isLoading ? (
        <LoadingState rows={4} />
      ) : tripsQuery.isError ? (
        <ErrorState message={getApiErrorMessage(tripsQuery.error)} onRetry={() => tripsQuery.refetch()} />
      ) : trips.length === 0 ? (
        <EmptyState title="No trips recorded" description="Schedule a trip to begin tracking." />
      ) : (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
        >
          <Card style={{ padding: 0, overflow: 'hidden' }}>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Bus &amp; Route</th>
                    <th>Driver</th>
                    <th>Stop Progress</th>
                    <th>Status</th>
                    <th style={{ textAlign: 'right' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {trips.map((trip) => {
                    const totalStops = trip.routeId?.stops?.length || 0;
                    const currentStop = trip.currentStopOrder || 0;
                    const progressPct =
                      trip.status === 'completed'
                        ? 100
                        : totalStops > 0
                          ? Math.min(100, Math.round((currentStop / totalStops) * 100))
                          : 0;
                    const barColor =
                      trip.status === 'delayed'
                        ? 'var(--amber)'
                        : trip.status === 'in_progress'
                          ? 'var(--emerald)'
                          : trip.status === 'completed'
                            ? 'var(--emerald-ink)'
                            : 'var(--primary-container)';

                    return (
                      <tr key={trip._id}>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
                            <span
                              aria-hidden="true"
                              style={{
                                width: 38,
                                height: 38,
                                borderRadius: 11,
                                backgroundColor:
                                  trip.status === 'delayed'
                                    ? 'var(--amber-surface)'
                                    : trip.status === 'in_progress'
                                      ? 'var(--emerald-surface)'
                                      : 'var(--bg-low)',
                                color:
                                  trip.status === 'delayed'
                                    ? 'var(--amber-ink)'
                                    : trip.status === 'in_progress'
                                      ? 'var(--emerald-ink)'
                                      : 'var(--text-muted)',
                                border: 'var(--border-hairline)',
                                display: 'grid',
                                placeItems: 'center',
                                flexShrink: 0
                              }}
                            >
                              <Bus size={16} />
                            </span>
                            <div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                                <span className="mono" style={{ fontWeight: 500, color: 'var(--text-primary)' }}>
                                  {trip.busId?.busNumber || '—'}
                                </span>
                                {trip.routeId?.code ? (
                                  <span className="badge badge-tint" style={{ fontSize: '0.68rem', padding: '1px 7px' }}>
                                    {trip.routeId.code}
                                  </span>
                                ) : null}
                              </div>
                              <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                                {trip.routeId?.name || '—'}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td>
                          {trip.driverId ? (
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <span
                                aria-hidden="true"
                                style={{
                                  width: 28,
                                  height: 28,
                                  borderRadius: 9999,
                                  backgroundColor: 'var(--primary-fixed)',
                                  border: '1px solid var(--primary-border)',
                                  color: 'var(--primary)',
                                  fontSize: '0.7rem',
                                  fontWeight: 500,
                                  display: 'grid',
                                  placeItems: 'center',
                                  flexShrink: 0
                                }}
                              >
                                {getInitials(trip.driverId.name)}
                              </span>
                              <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                                {trip.driverId.name}
                              </span>
                            </div>
                          ) : (
                            <span style={{ color: 'var(--text-muted)' }}>—</span>
                          )}
                        </td>
                        <td>
                          <div style={{ minWidth: 165, display: 'flex', flexDirection: 'column', gap: 6 }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, fontSize: '0.78rem' }}>
                              <span className="mono" style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                                Stop #{currentStop} / {totalStops}
                              </span>
                              {trip.delayMinutes ? (
                                <span className="badge badge-amber" style={{ fontSize: '0.66rem', padding: '1px 7px' }}>
                                  +{trip.delayMinutes}m
                                </span>
                              ) : (
                                <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                                  {progressPct}%
                                </span>
                              )}
                            </div>
                            <div
                              aria-hidden="true"
                              style={{
                                height: 5,
                                borderRadius: 9999,
                                backgroundColor: 'var(--bg-container)',
                                overflow: 'hidden'
                              }}
                            >
                              <div
                                style={{
                                  width: `${progressPct}%`,
                                  height: '100%',
                                  backgroundColor: barColor,
                                  borderRadius: 9999
                                }}
                              />
                            </div>
                          </div>
                        </td>
                        <td>
                          <Badge status={trip.status} />
                        </td>
                        <td>
                          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                            <Link to={`/trips/${trip._id}`} className="btn btn-secondary btn-sm">
                              <span>Open Trip Sheet</span>
                              <ArrowUpRight size={14} />
                            </Link>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
          <Pagination meta={tripsQuery.data.meta} onPageChange={setPage} />
        </motion.div>
      )}

      <Modal
        isOpen={modalOpen}
        title="Schedule New Trip"
        subtitle="Pair an active bus and route to initialize the boarding manifest."
        onClose={() => setModalOpen(false)}
      >
        {formError ? <ErrorState message={formError} /> : null}
        {busesQuery.isLoading || routesQuery.isLoading ? (
          <LoadingState rows={2} label="Loading buses and routes" />
        ) : null}
        {busesQuery.isError || routesQuery.isError ? (
          <ErrorState
            title="Trip options could not be loaded"
            message={getApiErrorMessage(busesQuery.error || routesQuery.error)}
            onRetry={() => {
              busesQuery.refetch();
              routesQuery.refetch();
            }}
          />
        ) : null}
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            const nextErrors = {};
            if (!form.busId) nextErrors.busId = 'Select a bus.';
            if (!form.routeId) nextErrors.routeId = 'Select a route.';
            setFormErrors(nextErrors);
            if (Object.keys(nextErrors).length > 0) return;
            createMutation.mutate(form);
          }}
          style={{ display: 'flex', flexDirection: 'column', gap: 16, marginTop: formError ? 12 : 0 }}
        >
          <Select
            label="Bus"
            required
            error={formErrors.busId}
            value={form.busId}
            onChange={e => {
              const bus = busesQuery.data?.find(item => item._id === e.target.value);
              setForm({ busId: e.target.value, routeId: bus?.assignedRouteId?._id || '' });
              setFormErrors((prev) => ({ ...prev, busId: '', routeId: bus?.assignedRouteId?._id ? '' : prev.routeId }));
            }}
          >
            <option value="">Select bus...</option>
            {(busesQuery.data || []).map((b) => (
              <option key={b._id} value={b._id}>
                {b.busNumber} ({b.plateNumber})
              </option>
            ))}
          </Select>
          <Select
            label="Route"
            required
            error={formErrors.routeId}
            value={form.routeId}
            onChange={(e) => {
              setForm({ ...form, routeId: e.target.value });
              if (formErrors.routeId) setFormErrors((prev) => ({ ...prev, routeId: '' }));
            }}
          >
            <option value="">Select route...</option>
            {(routesQuery.data || []).map((r) => (
              <option key={r._id} value={r._id}>
                {r.code} — {r.name}
              </option>
            ))}
          </Select>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12 }}>
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              loading={createMutation.isPending}
              disabled={busesQuery.isLoading || routesQuery.isLoading || busesQuery.isError || routesQuery.isError}
            >
              Create Trip
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function TripDetailPage() {
  const { user } = useAuth();
  const isDriver = user?.role === 'driver';
  const { id } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [banner, setBanner] = useState('');
  const [actionError, setActionError] = useState('');
  const [confirmCompleteOpen, setConfirmCompleteOpen] = useState(false);
  const [delayModalOpen, setDelayModalOpen] = useState(false);
  const [delayForm, setDelayForm] = useState({ delayMinutes: 10, delayReason: '' });
  const [delayErrors, setDelayErrors] = useState({});

  const tripQuery = useQuery({
    queryKey: ['trip', id],
    queryFn: async () => {
      const res = await api.get(`/trips/${id}`);
      return res.data.data;
    }
  });

  const invalidate = () => {
    setActionError('');
    queryClient.invalidateQueries({ queryKey: ['trip', id] });
    queryClient.invalidateQueries({ queryKey: ['trips'] });
    queryClient.invalidateQueries({ queryKey: ['tracking', 'live'] });
  };

  const handleMutationError = (err) => {
    setActionError(getApiErrorMessage(err, 'Unable to update trip'));
  };

  const startMutation = useMutation({
    mutationFn: () => api.post(`/trips/${id}/start`),
    onSuccess: () => {
      invalidate();
      setBanner('Trip started and parent notifications sent.');
    },
    onError: handleMutationError
  });

  const completeMutation = useMutation({
    mutationFn: () => api.post(`/trips/${id}/complete`),
    onSuccess: () => {
      invalidate();
      setConfirmCompleteOpen(false);
      setBanner('Trip marked as completed.');
    },
    onError: (err) => {
      setConfirmCompleteOpen(false);
      handleMutationError(err);
    }
  });

  const delayMutation = useMutation({
    mutationFn: (payload) => api.patch(`/trips/${id}/delay`, payload),
    onSuccess: () => {
      invalidate();
      setDelayModalOpen(false);
      setBanner('Delay flagged and notifications dispatched.');
    },
    onError: handleMutationError
  });

  const checkinMutation = useMutation({
    mutationFn: ({ studentId, status }) =>
      api.patch(`/trips/${id}/checkins/${studentId}`, { status }),
    onSuccess: () => {
      invalidate();
      setBanner('Student check-in updated.');
    },
    onError: handleMutationError
  });

  if (tripQuery.isLoading) return <LoadingState rows={5} />;
  if (tripQuery.isError) {
    return <ErrorState message={getApiErrorMessage(tripQuery.error)} onRetry={() => tripQuery.refetch()} />;
  }

  const { trip, stopEtas } = tripQuery.data;
  const mapBus = trip.busId
    ? [
        {
          ...trip.busId,
          currentLocation: trip.currentLocation || trip.busId.currentLocation,
          isDelayed: trip.status === 'delayed',
          driverId: trip.driverId
        }
      ]
    : [];

  const totalStops = stopEtas.length || trip.routeId?.stops?.length || 0;
  const boardedCount = (trip.studentCheckins || []).filter((c) =>
    ['picked_up', 'dropped_off'].includes(c.status)
  ).length;
  const totalManifest = trip.studentCheckins?.length || 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div>
        <Button variant="ghost" size="sm" onClick={() => navigate('/trips')}>
          <ArrowLeft size={16} /> Back to Trips
        </Button>
      </div>

      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <p className="page-eyebrow">
            <span
              className={`status-dot ${
                trip.status === 'delayed'
                  ? 'status-dot-amber'
                  : trip.status === 'in_progress'
                    ? 'status-dot-green'
                    : 'status-dot-muted'
              }`}
              aria-hidden="true"
            />
            {trip.busId?.busNumber} &middot; {trip.routeId?.code}
          </p>
          <h1 className="page-title">{trip.routeId?.name}</h1>
          <div
            style={{
              fontSize: '0.9rem',
              color: 'var(--text-secondary)',
              marginTop: 6,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              flexWrap: 'wrap'
            }}
          >
            <span>Driver: {trip.driverId?.name || 'Unassigned'}</span>
            <span>&middot;</span>
            <Badge status={trip.status} />
            {trip.delayReason ? (
              <span className="badge badge-amber">Delay: {trip.delayReason}</span>
            ) : null}
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {isDriver && ['scheduled', 'in_progress', 'delayed'].includes(trip.status) ? (
            <Link to="/driver/navigation" className="btn btn-primary">
              <Navigation size={16} /> Open My Bus &amp; Scanner
            </Link>
          ) : null}
          {!isDriver && trip.status === 'scheduled' ? (
            <Button onClick={() => startMutation.mutate()} loading={startMutation.isPending}>
              <Play size={16} /> Start Trip
            </Button>
          ) : null}
          {['in_progress', 'delayed'].includes(trip.status) ? (
            <>
              <Button variant="danger" onClick={() => setDelayModalOpen(true)}>
                <Clock size={16} /> Flag Delay
              </Button>
              {!isDriver ? (
                <Button
                  variant="primary"
                  onClick={() => setConfirmCompleteOpen(true)}
                  loading={completeMutation.isPending}
                >
                  <CheckCircle2 size={16} /> Complete Trip
                </Button>
              ) : null}
            </>
          ) : null}
        </div>
      </div>

      <div className="grid-kpi">
        <StatCard
          label="Bus"
          value={trip.busId?.busNumber || '—'}
          hint={trip.routeId?.code || 'Active route'}
          icon={Bus}
          iconTone="green"
        />
        <StatCard
          label="Stop Progress"
          value={`${trip.currentStopOrder || 0}/${totalStops}`}
          hint={trip.status === 'completed' ? 'All stops completed' : 'Waypoints cleared'}
          dotTone={trip.status === 'in_progress' ? 'green' : undefined}
          icon={Navigation}
          iconTone="green"
        />
        <StatCard
          label="Students"
          value={`${boardedCount}/${totalManifest}`}
          hint="Checked in or dropped off"
          icon={Users}
          iconTone="coral"
        />
        <StatCard
          label="Delay"
          value={trip.delayMinutes ? `+${trip.delayMinutes}m` : 'On Time'}
          hint={trip.delayReason || 'No delay reported'}
          hintTone={trip.delayMinutes ? 'amber' : 'green'}
          dotTone={trip.delayMinutes ? 'amber' : 'green'}
          tone={trip.delayMinutes ? 'amber' : 'default'}
          icon={Clock}
          iconTone={trip.delayMinutes ? 'amber' : 'green'}
        />
      </div>

      <SuccessBanner message={banner} onDismiss={() => setBanner('')} />
      {actionError ? <ErrorState title="Trip action failed" message={actionError} /> : null}

      <div className="grid-split">
        <Card style={{ padding: 16, display: 'flex', flexDirection: 'column' }}>
          <div style={{ flex: 1, minHeight: 390, borderRadius: 16, overflow: 'hidden' }}>
            <FleetMap buses={mapBus} route={trip.routeId} stopEtas={stopEtas} height="100%" />
          </div>
        </Card>

        <Card>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
            <h2 className="font-display" style={{ margin: 0, fontSize: '1.15rem', fontWeight: 500 }}>
              Stop Schedule &amp; ETAs
            </h2>
            <Badge tone="tint">{stopEtas.length} stops</Badge>
          </div>
          <div className="stop-timeline">
            {stopEtas.map((s) => (
              <div
                key={s.stopId}
                className={`stop-timeline-item ${s.status === 'approaching' ? 'is-highlighted' : ''}`}
              >
                <span>
                  <strong className="mono" style={{ color: 'var(--primary)', marginRight: 6 }}>
                    #{s.order}
                  </strong>
                  <span style={{ fontWeight: 600 }}>{s.name}</span>
                </span>
                <StopEtaBadge status={s.status} etaMinutes={s.etaMinutes} />
              </div>
            ))}
          </div>
        </Card>
      </div>

      <Card style={{ padding: 0, overflow: 'hidden' }}>
        <div
          style={{
            padding: '18px 20px',
            borderBottom: 'var(--border-hairline)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            flexWrap: 'wrap'
          }}
        >
          <div>
            <h2 className="font-display" style={{ margin: 0, fontSize: '1.15rem', fontWeight: 500 }}>
              Student Pickup &amp; Drop-off Manifest
            </h2>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: 2 }}>
              Record real-time student boarding status at each stop
            </div>
          </div>
          <Badge tone="tint">
            {boardedCount} / {totalManifest} updated
          </Badge>
        </div>

        {!trip.studentCheckins?.length ? (
          <div style={{ padding: 20 }}>
            <EmptyState
              title="No students on this route"
              description="Assign students to this route under Student Management."
            />
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Student</th>
                  <th>Grade</th>
                  <th>Current Status</th>
                  <th style={{ textAlign: 'right' }}>Update Check-in</th>
                </tr>
              </thead>
              <tbody>
                {trip.studentCheckins.map((item) => {
                  const sid = item.studentId?._id || item.studentId;
                  const studentName = item.studentId?.fullName || 'Student';
                  return (
                    <tr key={sid}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <span
                            aria-hidden="true"
                            style={{
                              width: 34,
                              height: 34,
                              borderRadius: 10,
                              backgroundColor: 'var(--bg-low)',
                              border: 'var(--border-hairline)',
                              color: 'var(--text-primary)',
                              fontWeight: 500,
                              fontSize: '0.75rem',
                              display: 'grid',
                              placeItems: 'center',
                              flexShrink: 0
                            }}
                          >
                            {getInitials(studentName)}
                          </span>
                          <div>
                            <div style={{ fontWeight: 500, color: 'var(--text-primary)' }}>{studentName}</div>
                            <span className="mono" style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                              {item.studentId?.studentCode || '—'}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td>
                        <Badge tone="tint">{item.studentId?.grade || '—'}</Badge>
                      </td>
                      <td>
                        <Badge status={item.status} />
                      </td>
                      <td>
                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap' }}>
                          {['picked_up', 'dropped_off', 'absent'].map((nextStatus) => (
                            <Button
                              key={nextStatus}
                              size="sm"
                              aria-pressed={item.status === nextStatus}
                              variant={item.status === nextStatus ? 'primary' : 'ghost'}
                              onClick={() =>
                                checkinMutation.mutate({ studentId: sid, status: nextStatus })
                              }
                            >
                              {nextStatus.replace('_', ' ')}
                            </Button>
                          ))}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal
        isOpen={confirmCompleteOpen}
        title="Complete Active Trip?"
        subtitle="Marking this trip as completed will finalize stop progress and end live tracking."
        onClose={() => setConfirmCompleteOpen(false)}
      >
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12 }}>
          <Button variant="ghost" onClick={() => setConfirmCompleteOpen(false)}>
            Keep Trip Active
          </Button>
          <Button
            variant="primary"
            loading={completeMutation.isPending}
            onClick={() => completeMutation.mutate()}
          >
            Complete Trip
          </Button>
        </div>
      </Modal>

      <Modal isOpen={delayModalOpen} title="Report Trip Delay" onClose={() => { setDelayErrors({}); setDelayModalOpen(false); }}>
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            const nextErrors = {};
            const mins = Number(delayForm.delayMinutes);
            if (!Number.isFinite(mins) || mins < 1 || mins > 240) {
              nextErrors.delayMinutes = 'Enter a delay between 1 and 240 minutes.';
            }
            if (delayForm.delayReason.trim().length < 3) {
              nextErrors.delayReason = 'Enter a reason for the delay (at least 3 characters).';
            }
            setDelayErrors(nextErrors);
            if (Object.keys(nextErrors).length > 0) return;
            delayMutation.mutate(delayForm);
          }}
          style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
        >
          <Input
            label="Estimated Delay (minutes)"
            type="number"
            min={1}
            max={240}
            required
            error={delayErrors.delayMinutes}
            value={delayForm.delayMinutes}
            onChange={(e) => {
              setDelayForm({ ...delayForm, delayMinutes: Number(e.target.value) });
              if (delayErrors.delayMinutes) setDelayErrors((prev) => ({ ...prev, delayMinutes: '' }));
            }}
          />
          <Input
            label="Reason for Delay"
            required
            placeholder="e.g., Heavy traffic near bridge approach"
            error={delayErrors.delayReason}
            value={delayForm.delayReason}
            onChange={(e) => {
              setDelayForm({ ...delayForm, delayReason: e.target.value });
              if (delayErrors.delayReason) setDelayErrors((prev) => ({ ...prev, delayReason: '' }));
            }}
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12 }}>
            <Button variant="ghost" onClick={() => setDelayModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="danger" loading={delayMutation.isPending}>
              Notify Parents &amp; Flag Delay
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
