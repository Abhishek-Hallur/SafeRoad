import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowUpRight,
  Clock,
  Compass,
  MapPin,
  Plus,
  Route as RouteIcon,
  Search,
  Trash2
} from 'lucide-react';
import { lazy, Suspense, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, extractApiFieldErrors, getApiErrorMessage } from '../api/client.js';
import { Badge } from '../components/Badge.jsx';
import { Button } from '../components/Button.jsx';
import { Card, StatCard } from '../components/Card.jsx';
import { Input, Select, Textarea } from '../components/FormFields.jsx';
import { Modal } from '../components/Modal.jsx';
import { Pagination } from '../components/Pagination.jsx';
import { EmptyState, ErrorState, LoadingState, SuccessBanner } from '../components/StateBlocks.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useDebounce } from '../hooks/useDebounce.js';

const StudentLocationPicker = lazy(() => import('../components/StudentLocationPicker.jsx').then(m => ({ default: m.StudentLocationPicker })));
const FleetMap = lazy(() => import('../components/FleetMap.jsx').then(m => ({ default: m.FleetMap })));

let stopClientSeq = 1;
const makeStopCid = () => `stop-cid-${stopClientSeq++}`;

function blankStop() {
  return { _cid: makeStopCid(), name: '', address: '', lat: null, lng: null };
}

const createDefaultStops = () => [blankStop(), blankStop()];

const DIRECTION_TABS = [
  { value: '', label: 'All routes' },
  { value: 'morning_pickup', label: 'Morning Pickup' },
  { value: 'afternoon_dropoff', label: 'Afternoon Drop-off' }
];

export function RoutesPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const canManage = ['manager', 'admin'].includes(user?.role);

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [direction, setDirection] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [banner, setBanner] = useState('');
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const errorSummaryRef = useRef(null);
  const debouncedSearch = useDebounce(search, 300);

  const [activeStop, setActiveStop] = useState(0);
  const [form, setForm] = useState(() => ({
    name: '',
    code: '',
    description: '',
    direction: 'morning_pickup',
    estimatedDurationMinutes: 30,
    stops: createDefaultStops()
  }));

  const routesQuery = useQuery({
    queryKey: ['routes', page, debouncedSearch, direction],
    queryFn: async () => {
      const res = await api.get('/routes', {
        params: {
          page,
          limit: 8,
          search: debouncedSearch || undefined,
          direction: direction || undefined
        }
      });
      return res.data;
    }
  });

  const createMutation = useMutation({
    mutationFn: (payload) => {
      const cleanPayload = {
        ...payload,
        stops: payload.stops.map(({ _cid, ...rest }) => rest)
      };
      return api.post('/routes', cleanPayload);
    },
    onSuccess: async ({ data }) => {
      const route = data.data;
      setFieldErrors({});
      setSearch('');
      setDirection('');
      setPage(1);
      queryClient.invalidateQueries({ queryKey: ['admin', 'alerts'] });
      await queryClient.invalidateQueries({ queryKey: ['routes'] });
      setModalOpen(false);
      setBanner(<>{route.name} saved. <Link className="inline-action-link" to={'/routes/' + route._id}>View saved route</Link></>);
    },
    onError: (err) => {
      setFieldErrors(extractApiFieldErrors(err));
      setFormError(getApiErrorMessage(err));
      requestAnimationFrame(() => errorSummaryRef.current?.focus());
    }
  });

  const routes = routesQuery.data?.data || [];
  const current = form.stops[activeStop];
  function changeStop(changes) {
    setForm(prev => ({ ...prev, stops: prev.stops.map(stop =>
      stop._cid === current._cid ? { ...stop, ...changes } : stop
    ) }));
  }

  function saveRoute(event) {
    event.preventDefault();
    const nextErrors = {};
    if (form.name.trim().length < 2) nextErrors.name = 'Enter a route name (at least 2 characters).';
    const duration = Number(form.estimatedDurationMinutes);
    if (!Number.isFinite(duration) || duration < 5 || duration > 300) {
      nextErrors.estimatedDurationMinutes = 'Enter a trip time between 5 and 300 minutes.';
    }
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      setFormError('Please fix the highlighted route details.');
      requestAnimationFrame(() => errorSummaryRef.current?.focus());
      return;
    }
    const missing = form.stops.findIndex(stop => stop.name.trim().length < 2 || stop.lat == null || stop.lng == null);
    if (missing >= 0) {
      setActiveStop(missing);
      setFormError('Enter the name and mark stop ' + (missing + 1) + ' on the map.');
      return;
    }
    setFormError('');
    const last = form.stops.length - 1;
    createMutation.mutate({
      ...form,
      code: form.code.trim() || 'RT-' + crypto.randomUUID().slice(0, 8).toUpperCase(),
      stops: form.stops.map((stop, index) => ({
        ...stop, order: index + 1,
        scheduledOffsetMinutes: Math.round(form.estimatedDurationMinutes * index / last),
        stopType: index === 0 ? 'pickup' : index === last ? 'dropoff' : 'both'
      }))
    });
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="page-header" style={{ marginBottom: 0 }}>
        <h1 className="page-title">Routes</h1>
        {canManage ? (
          <Button
            onClick={() => {
              setBanner('');
              setActiveStop(0);
              setFormError('');
              setFieldErrors({});
              setForm({
                name: '',
                code: '',
                description: '',
                direction: 'morning_pickup',
                estimatedDurationMinutes: 30,
                stops: createDefaultStops()
              });
              setModalOpen(true);
            }}
          >
            <Plus size={17} />
            <span>Add route</span>
          </Button>
        ) : null}
      </div>

      <SuccessBanner message={banner} onDismiss={() => setBanner('')} />

      <Card style={{ padding: 14 }}>
        <div className="filter-toolbar">
          <div className="filter-search">
            <Input
              aria-label="Search routes"
              leadingIcon={Search}
              placeholder="Search route name, code, or stop..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </div>

          <div className="segmented-bar" role="group" aria-label="Filter routes by direction">
            {DIRECTION_TABS.map((tab) => {
              const active = direction === tab.value;
              return (
                <button
                  key={tab.value || 'all'}
                  type="button"
                  aria-pressed={active}
                  className={`segmented-tab ${active ? 'active' : ''}`}
                  onClick={() => {
                    setDirection(tab.value);
                    setPage(1);
                  }}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>
      </Card>

      {routesQuery.isLoading ? (
        <LoadingState rows={4} />
      ) : routesQuery.isError ? (
        <ErrorState message={getApiErrorMessage(routesQuery.error)} onRetry={() => routesQuery.refetch()} />
      ) : routes.length === 0 ? (
        <EmptyState title="No routes found" description={direction || search ? 'Try All routes or clear the search.' : 'Create a route with at least two stops.'} />
      ) : (
        <>
          <div className="grid-2">
            {routes.map((route) => {
              const sortedStops = [...(route.stops || [])].sort((a, b) => a.order - b.order);
              const isMorning = route.direction === 'morning_pickup';

              return (
                <div key={route._id}>
                  <Card interactive style={{ display: 'flex', flexDirection: 'column', gap: 14, height: '100%' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6, flexWrap: 'wrap' }}>
                          <span className={`badge ${isMorning ? 'badge-green' : 'badge-amber'}`}>
                            {route.code}
                          </span>
                          <Badge tone={isMorning ? 'tint' : 'amber'}>
                            {isMorning ? 'Morning Pickup' : 'Afternoon Drop-off'}
                          </Badge>
                        </div>
                        <h3 className="font-display" style={{ margin: 0, fontSize: '1.22rem', fontWeight: 500, color: 'var(--text-primary)' }}>
                          {route.name}
                        </h3>
                      </div>
                      <span
                        aria-hidden="true"
                        style={{
                          width: 38,
                          height: 38,
                          borderRadius: 12,
                          backgroundColor: isMorning ? 'var(--emerald-surface)' : 'var(--amber-surface)',
                          color: isMorning ? 'var(--emerald-ink)' : 'var(--amber-ink)',
                          display: 'grid',
                          placeItems: 'center',
                          flexShrink: 0
                        }}
                      >
                        <RouteIcon size={18} strokeWidth={1.85} />
                      </span>
                    </div>

                    {route.description ? (
                      <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
                        {route.description}
                      </p>
                    ) : null}

                    {sortedStops.length > 0 ? (
                      <div
                        style={{
                          padding: 12,
                          borderRadius: 12,
                          backgroundColor: 'var(--bg-low)',
                          border: 'var(--border-hairline)',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          flexWrap: 'wrap',
                          fontSize: '0.78rem'
                        }}
                      >
                        {sortedStops.slice(0, 3).map((s, sIdx) => (
                          <span key={s._id || s.order} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            <span
                              className="mono"
                              style={{
                                padding: '2px 7px',
                                borderRadius: 9999,
                                backgroundColor: 'var(--bg-container)',
                                color: 'var(--text-primary)',
                                fontWeight: 600
                              }}
                            >
                              {s.order}. {s.name}
                            </span>
                            {sIdx < Math.min(sortedStops.length, 3) - 1 ? (
                              <span aria-hidden="true" style={{ color: 'var(--text-muted)' }}>
                                &rarr;
                              </span>
                            ) : null}
                          </span>
                        ))}
                        {sortedStops.length > 3 ? (
                          <span className="mono" style={{ color: 'var(--text-muted)', fontSize: '0.74rem' }}>
                            +{sortedStops.length - 3} more
                          </span>
                        ) : null}
                      </div>
                    ) : null}

                    <div
                      style={{
                        marginTop: 'auto',
                        paddingTop: 12,
                        borderTop: 'var(--border-hairline)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 12,
                        flexWrap: 'wrap'
                      }}
                    >
                      <div style={{ display: 'flex', gap: 14, fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                          <MapPin size={14} style={{ color: 'var(--primary)' }} />
                          <strong className="mono" style={{ color: 'var(--text-primary)' }}>
                            {route.stops?.length || 0}
                          </strong>{' '}
                          stops
                        </span>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                          <Clock size={14} style={{ color: 'var(--emerald-ink)' }} />
                          <strong className="mono" style={{ color: 'var(--text-primary)' }}>
                            {route.estimatedDurationMinutes}m
                          </strong>
                        </span>
                      </div>

                      <Link to={`/routes/${route._id}`} className="btn btn-secondary btn-sm">
                        <span>View route</span>
                        <ArrowUpRight size={14} />
                      </Link>
                    </div>
                  </Card>
                </div>
              );
            })}
          </div>
          <Pagination meta={routesQuery.data.meta} onPageChange={setPage} />
        </>
      )}

      <Modal
        isOpen={modalOpen}
        title="Add route"
        onClose={() => setModalOpen(false)}
      >
        <form noValidate className="school-fields" onSubmit={saveRoute}>
          <div className="grid-2">
            <Input label="Route name" required minLength={2} maxLength={100} error={fieldErrors.name} value={form.name}
              onChange={e => { setForm({ ...form, name: e.target.value }); if (fieldErrors.name) setFieldErrors((prev) => ({ ...prev, name: '' })); }} />
            <Select label="Direction" value={form.direction} onChange={e => setForm({ ...form, direction: e.target.value })}>
              <option value="morning_pickup">Morning pickup</option>
              <option value="afternoon_dropoff">Afternoon drop-off</option>
            </Select>
          </div>
          <details open={Boolean(fieldErrors.estimatedDurationMinutes || fieldErrors.code)}>
            <summary>Trip time and route code</summary>
            <div className="grid-2">
              <Input label="Trip time (minutes)" type="number" min={5} max={300} required error={fieldErrors.estimatedDurationMinutes} value={form.estimatedDurationMinutes}
                onChange={e => { setForm({ ...form, estimatedDurationMinutes: Number(e.target.value) }); if (fieldErrors.estimatedDurationMinutes) setFieldErrors((prev) => ({ ...prev, estimatedDurationMinutes: '' })); }} />
              <Input label="Route code" placeholder="Created automatically" error={fieldErrors.code} value={form.code}
                onChange={e => setForm({ ...form, code: e.target.value.toUpperCase() })} />
            </div>
            <Textarea label="Description" maxLength={400} rows={2} value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} />
          </details>
          <div className="school-buttons">
            {form.stops.map((stop, index) => <Button key={stop._cid} size="sm" aria-pressed={index === activeStop}
              variant={index === activeStop ? 'primary' : 'secondary'} onClick={() => setActiveStop(index)}>
              {index + 1}. {stop.name || 'Stop'}{stop.lat != null && ' ✓'}
            </Button>)}
            <Button size="sm" variant="ghost" disabled={form.stops.length >= 30} onClick={() => {
              setActiveStop(form.stops.length);
              setForm({ ...form, stops: [...form.stops, blankStop()] });
            }}>+ Add stop</Button>
          </div>
          {formError && <ErrorState summaryRef={errorSummaryRef} title="Check route details" message={formError} />}
          <div className="school-line">
            <Input label={'Stop ' + (activeStop + 1) + ' name'} maxLength={100} value={current.name}
              onChange={e => changeStop({ name: e.target.value })} />
            {form.stops.length > 2 && <Button variant="ghost" aria-label="Remove this stop" onClick={() => {
              setActiveStop(Math.max(0, activeStop - 1));
              setForm({ ...form, stops: form.stops.filter(stop => stop !== current) });
            }}><Trash2 size={17} /></Button>}
          </div>
          <Suspense fallback={<LoadingState rows={2} label="Loading map" />}>
            <StudentLocationPicker key={current._cid} label="Mark the stop" value={current.lat == null ? null : current}
              center={form.stops[activeStop - 1]} onChange={changeStop} />
          </Suspense>
          <div className="school-buttons">
            {activeStop < form.stops.length - 1 && <Button variant="secondary" onClick={() => setActiveStop(activeStop + 1)}>Next stop</Button>}
            <Button type="submit" loading={createMutation.isPending}>Save route</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function RouteDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const canManage = ['manager', 'admin'].includes(user?.role);

  const [newStop, setNewStop] = useState({
    name: '',
    address: '',
    lat: null, lng: null,
    scheduledOffsetMinutes: 15,
    stopType: 'both'
  });
  const [banner, setBanner] = useState('');
  const [stopError, setStopError] = useState('');

  const routeQuery = useQuery({
    queryKey: ['route', id],
    queryFn: async () => {
      const res = await api.get(`/routes/${id}`);
      return res.data.data;
    }
  });

  const updateStopsMutation = useMutation({
    mutationFn: (stops) => api.patch(`/routes/${id}`, { stops }),
    onSuccess: ({ data }) => {
      setStopError('');
      queryClient.setQueryData(['route', id], data.data);
      queryClient.invalidateQueries({ queryKey: ['routes'] });
      queryClient.invalidateQueries({ queryKey: ['students'] });
      queryClient.invalidateQueries({ queryKey: ['tracking', 'live'] });
      setBanner('Route stops updated.');
      setNewStop({
        name: '',
        address: '',
        lat: null, lng: null,
        scheduledOffsetMinutes: 15,
        stopType: 'both'
      });
    },
    onError: (err) => setStopError(getApiErrorMessage(err, 'Failed to update route stops'))
  });

  if (routeQuery.isLoading) return <LoadingState rows={4} />;
  if (routeQuery.isError) {
    return <ErrorState message={getApiErrorMessage(routeQuery.error)} onRetry={() => routeQuery.refetch()} />;
  }

  const route = routeQuery.data;
  const sortedStops = [...(route.stops || [])].sort((a, b) => a.order - b.order);
  const isMorning = route.direction === 'morning_pickup';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <Button variant="ghost" size="sm" onClick={() => navigate('/routes')}>
          <ArrowLeft size={16} /> Back to Routes
        </Button>
      </div>

      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <p className="page-eyebrow">
            <span className="status-dot status-dot-green" aria-hidden="true" />
            {route.code}
          </p>
          <h1 className="page-title">{route.name}</h1>
          <p className="page-subtitle">{route.description || 'Ordered pickup and drop-off stops.'}</p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Badge tone={isMorning ? 'green' : 'amber'}>
            {isMorning ? 'Morning Pickup' : 'Afternoon Drop-off'}
          </Badge>
          <Badge tone="tint">{route.estimatedDurationMinutes} min total</Badge>
        </div>
      </div>

      <div className="grid-kpi-3">
        <StatCard
          label="Ordered Stops"
          value={sortedStops.length}
          hint="Sequential waypoints"
          icon={MapPin}
          iconTone="green"
        />
        <StatCard
          label="Est. Duration"
          value={`${route.estimatedDurationMinutes}m`}
          hint="End-to-end schedule"
          icon={Clock}
          iconTone="amber"
        />
        <StatCard
          label="Route Direction"
          value={isMorning ? 'Inbound' : 'Outbound'}
          hint={isMorning ? 'Morning Pickup' : 'Afternoon Drop-off'}
          icon={Compass}
          iconTone="coral"
        />
      </div>

      <SuccessBanner message={banner} onDismiss={() => setBanner('')} />
      {stopError ? <ErrorState title="Could not update stops" message={stopError} /> : null}

      <div className="grid-split">
        <Card style={{ padding: 10 }}>
          <div style={{ position: 'relative', borderRadius: 16, overflow: 'hidden' }}>
            <Suspense fallback={<LoadingState rows={6} label="Loading route map" />}>
              <FleetMap
                route={route}
                height={460}
                onPickCoordinates={
                  canManage
                    ? ({ lat, lng }) => setNewStop((prev) => ({ ...prev, lat, lng }))
                    : undefined
                }
              />
            </Suspense>
          </div>
          {canManage ? (
            <div
              style={{
                padding: '10px 8px 4px 8px',
                fontSize: '0.82rem',
                color: 'var(--text-secondary)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 8
              }}
            >
              <span>Tip: Click anywhere on the map to fill latitude and longitude for a new stop.</span>
              <span className="badge badge-tint mono">
                {Number(newStop.lat).toFixed(4)}, {Number(newStop.lng).toFixed(4)}
              </span>
            </div>
          ) : null}
        </Card>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <Card>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <h2 className="font-display" style={{ margin: 0, fontSize: '1.15rem', fontWeight: 500 }}>
                Stop Timeline
              </h2>
              <Badge tone="tint">{sortedStops.length} stops</Badge>
            </div>
            <div className="stop-timeline">
              {sortedStops.map((stop, idx) => (
                <div
                  key={stop._id || stop.order}
                  className={`stop-timeline-item ${idx === 0 || idx === sortedStops.length - 1 ? 'is-highlighted' : ''}`}
                >
                  <div>
                    <div style={{ fontWeight: 500, color: 'var(--text-primary)' }}>
                      <span className="mono" style={{ color: 'var(--primary)', marginRight: 6 }}>
                        #{stop.order}
                      </span>
                      {stop.name}
                    </div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                      {stop.address || `${stop.lat}, ${stop.lng}`} &middot;{' '}
                      <span className="mono">+{stop.scheduledOffsetMinutes}m</span>
                    </div>
                  </div>
                  <Badge tone="tint">{stop.stopType}</Badge>
                </div>
              ))}
            </div>
          </Card>

          {canManage ? (
            <Card>
              <h3 className="font-display" style={{ margin: '0 0 12px 0', fontSize: '1.05rem', fontWeight: 500 }}>
                Add a stop
              </h3>
              <form
                noValidate
                onSubmit={(e) => {
                  e.preventDefault();
                  if (newStop.name.trim().length < 2) {
                    setStopError('Enter a stop name (at least 2 characters).');
                    return;
                  }
                  if (newStop.lat == null) {
                    setStopError('Mark this stop on the map.');
                    return;
                  }
                  setStopError('');
                  const next = [
                    ...sortedStops,
                    { ...newStop, order: sortedStops.length + 1 }
                  ];
                  updateStopsMutation.mutate(next);
                }}
                style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
              >
                <Input
                  label="Stop Name"
                  required
                  value={newStop.name}
                  onChange={(e) => setNewStop({ ...newStop, name: e.target.value })}
                />
                <Suspense fallback={<LoadingState rows={2} label="Loading map" />}>
                  <StudentLocationPicker key={sortedStops.length} label="Mark the stop"
                    value={newStop.lat == null ? null : newStop} center={sortedStops.at(-1)}
                    onChange={location => setNewStop(prev => ({ ...prev, ...location }))} />
                </Suspense>
                <div className="grid-2">
                  <Input
                    label="Minutes from start"
                    type="number"
                    value={newStop.scheduledOffsetMinutes}
                    onChange={(e) =>
                      setNewStop({ ...newStop, scheduledOffsetMinutes: Number(e.target.value) })
                    }
                  />
                  <Select
                    label="Stop Type"
                    value={newStop.stopType}
                    onChange={(e) => setNewStop({ ...newStop, stopType: e.target.value })}
                  >
                    <option value="pickup">Pickup</option>
                    <option value="dropoff">Drop-off</option>
                    <option value="both">Both</option>
                  </Select>
                </div>
                <Button type="submit" loading={updateStopsMutation.isPending}>
                  Add Stop to Route
                </Button>
              </form>
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}
