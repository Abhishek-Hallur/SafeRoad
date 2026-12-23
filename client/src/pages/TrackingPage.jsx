import { useQuery } from '@tanstack/react-query';
import { Bus, Clock, Gauge, Phone, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, getApiErrorMessage } from '../api/client.js';
import { Badge, StopEtaBadge } from '../components/Badge.jsx';
import { Button } from '../components/Button.jsx';
import { Card, StatCard } from '../components/Card.jsx';
import { CorridorAreaChart, StopEtaTelemetryChart } from '../components/TelemetryCharts.jsx';
import { FleetMap } from '../components/FleetMap.jsx';
import { EmptyState, ErrorState, LoadingState } from '../components/StateBlocks.jsx';
import { Select } from '../components/FormFields.jsx';
import { useAuth } from '../context/AuthContext.jsx';

export function TrackingPage() {
  const { user } = useAuth();
  const [selectedBusId, setSelectedBusId] = useState(null);
  const [statusFilter, setStatusFilter] = useState('all');

  const trackingQuery = useQuery({
    queryKey: ['tracking', 'live'],
    queryFn: async () => {
      const res = await api.get('/tracking/live', { timeout: 12000 });
      return res.data.data;
    },
    refetchInterval: 6000
  });

  const buses = trackingQuery.data?.buses || [];
  const activeTrips = [...(trackingQuery.data?.activeTrips || [])].sort((a, b) =>
    Number(a.status === 'scheduled') - Number(b.status === 'scheduled')
  );

  const enrichedBuses = buses.map((b) => {
    const trip = activeTrips.find((t) => String(t.busId?._id || t.busId) === String(b._id));
    return {
      ...b,
      activeTrip: trip || null,
      isDelayed: trip?.status === 'delayed'
    };
  });

  const filteredBuses = enrichedBuses.filter((b) => {
    if (statusFilter === 'delayed') return b.isDelayed;
    if (statusFilter === 'active') return ['active', 'idle'].includes(b.telemetryStatus);
    if (statusFilter === 'offline') return b.telemetryStatus === 'offline';
    return true;
  });

  const activeBus =
    filteredBuses.find((b) => String(b._id) === String(selectedBusId)) ||
    enrichedBuses.find((b) => String(b._id) === String(selectedBusId)) ||
    filteredBuses[0] ||
    enrichedBuses[0] ||
    null;

  const activeTripForBus = activeBus?.activeTrip;

  const tripDetailQuery = useQuery({
    queryKey: ['trip', activeTripForBus?._id],
    enabled: Boolean(activeTripForBus?._id),
    queryFn: async () => {
      const res = await api.get(`/trips/${activeTripForBus._id}`);
      return res.data.data;
    },
    refetchInterval: 6000
  });

  if (trackingQuery.isLoading) {
    return <LoadingState rows={4} label="Loading live fleet coordinates" />;
  }

  if (trackingQuery.isError && !trackingQuery.data) {
    return (
      <ErrorState
        message={getApiErrorMessage(trackingQuery.error)}
        onRetry={() => trackingQuery.refetch()}
      />
    );
  }

  const selectedRoute =
    tripDetailQuery.data?.trip?.routeId || activeBus?.assignedRouteId || null;
  const stopEtas = tripDetailQuery.data?.stopEtas || [];
  const allRoutes = [];
  const seenRouteIds = new Set();
  for (const b of enrichedBuses) {
    if (b.assignedRouteId?._id && !seenRouteIds.has(String(b.assignedRouteId._id))) {
      seenRouteIds.add(String(b.assignedRouteId._id));
      allRoutes.push(b.assignedRouteId);
    }
  }

  const speedReading = (activeTripForBus?.currentLocation || activeBus?.currentLocation)?.speedKmh;
  const activeSpeed = speedReading == null ? null : Math.round(speedReading);
  const approachingStop = stopEtas.find((s) => s.status === 'approaching') || null;
  const passedStops = stopEtas.filter((s) => s.status === 'passed').length;

  if (['admin', 'manager'].includes(user.role)) {
    if (!activeBus) return <EmptyState title="No buses yet" description="Add a bus to start tracking."
      action={<Link to="/buses?add=1" className="btn btn-primary">Add bus</Link>} />;
    const driver = activeBus.driverId;
    const signal = activeBus.lastSignalAt;
    const offline = activeBus.telemetryStatus === 'offline' || trackingQuery.isError;
    const hasCoords = activeBus.currentLocation?.lat != null && activeBus.currentLocation?.lng != null;
    const onTrip = activeTripForBus && activeTripForBus.status !== 'scheduled';
    const state = activeBus.status === 'maintenance' ? 'In maintenance' : offline ? 'No signal' :
      activeBus.isDelayed ? 'Delayed' : onTrip ? 'On trip' : activeBus.telemetryStatus === 'idle' ? 'Stopped' : 'Moving';
    return <div className="page-stack">
      {trackingQuery.isError && <div className="alert alert-warning" role="status" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <span>{getApiErrorMessage(trackingQuery.error, 'Connection lost. Trying again…')}</span>
        <Button variant="secondary" size="sm" onClick={() => trackingQuery.refetch()}><RefreshCw size={15} />Retry now</Button>
      </div>}
      <div className="school-tracking">
        <section className="school-panel school-fields">
          <h1 className="page-title">Live bus map</h1>
          <Select aria-label="Choose a bus" value={activeBus._id} onChange={event => setSelectedBusId(event.target.value)}>
            {enrichedBuses.map(bus => <option key={bus._id} value={bus._id}>
              Bus {bus.busNumber}{bus.assignedRouteId?.name && ' · ' + bus.assignedRouteId.name}
            </option>)}
          </Select>
          <strong className={offline ? 'problem-icon' : 'review-icon'}>{state}</strong>
          <div>{driver?.name || 'No driver assigned'}
            <small>{!hasCoords ? 'Location unavailable — waiting for first GPS update' : signal ? 'Last signal ' + new Date(signal).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'medium' }) : 'Waiting for first location'}</small>
          </div>
          {onTrip && <div><strong>Next stop</strong>
            <small>{tripDetailQuery.isError ? 'Cannot load stops' : approachingStop ?
              approachingStop.name + (!offline && approachingStop.etaMinutes != null ? ' · ' + approachingStop.etaMinutes + ' min' : '') :
              passedStops && passedStops === stopEtas.length ? 'All stops passed' : 'Waiting for an update'}</small>
          </div>}
          {driver?.phone && <a className="btn btn-primary" href={'tel:' + driver.phone}><Phone size={18} /> Call driver</a>}
          {activeTripForBus && <Link className="inline-action-link" to={'/trips/' + activeTripForBus._id}>View trip</Link>}
        </section>
        <div className="school-panel school-map">
          <FleetMap buses={enrichedBuses} route={selectedRoute} stopEtas={stopEtas} showLegend={false}
            selectedBusId={activeBus._id} height="clamp(375px, 65vh, 680px)" onSelectBus={bus => setSelectedBusId(bus._id)} />
        </div>
      </div>
      <details className="school-panel school-details">
        <summary>All buses and stop times</summary>
        <div className="school-buttons">
          {['all', 'active', 'offline', 'delayed'].map(filter => <Button key={filter}
            variant={filter === statusFilter ? 'primary' : 'secondary'} onClick={() => setStatusFilter(filter)}>
            {filter === 'offline' ? 'No signal' : filter.charAt(0).toUpperCase() + filter.slice(1)}
          </Button>)}
        </div>
        {filteredBuses.length === 0 && <p>No buses match this filter.</p>}
        {filteredBuses.map(bus => <button key={bus._id} className="school-line" onClick={() => setSelectedBusId(bus._id)}>
          Bus {bus.busNumber} · {bus.telemetryStatus} {bus.isDelayed && ' · Delayed'}
        </button>)}
        {stopEtas.length > 0 && <h2>Bus {activeBus.busNumber}</h2>}
        {stopEtas.map(stop => <div className="school-line" key={stop.stopId}>{stop.name}
          <StopEtaBadge status={stop.status} etaMinutes={offline ? null : stop.etaMinutes} />
        </div>)}
      </details>
    </div>;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <p className="page-eyebrow">
            <span className={`status-dot ${trackingQuery.isError ? 'status-dot-red' : activeBus?.telemetryStatus === 'offline' ? 'status-dot-muted' : 'status-dot-green'}`} aria-hidden="true" />
            {trackingQuery.isError
              ? 'Reconnecting to location service'
              : activeBus?.telemetryStatus === 'offline'
                ? 'Waiting for the driver GPS signal'
                : `Live GPS · checked ${Math.max(0, Math.floor((Date.now() - trackingQuery.dataUpdatedAt) / 1000))} sec ago`}
          </p>
          <h1 className="page-title">Live bus locations</h1>
          <p className="page-subtitle">
            {user?.role === 'parent'
              ? 'See the latest bus location shared by your school driver'
              : 'See bus locations sent by drivers during active routes'}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <Button variant="ghost" size="sm" onClick={() => trackingQuery.refetch()}>
            <RefreshCw size={16} strokeWidth={1.5} />
            <span>Refresh</span>
          </Button>
        </div>
      </div>

      {trackingQuery.isError && trackingQuery.data ? (
        <div role="status" className="alert alert-warning" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <span>GPS connection interrupted. Showing the last received positions while the feed retries.</span>
          <Button variant="secondary" size="sm" onClick={() => trackingQuery.refetch()}><RefreshCw size={15} />Retry now</Button>
        </div>
      ) : null}

      {buses.length === 0 ? (
        <EmptyState
          title="No buses assigned to track"
          description="Once a bus and route are assigned, live coordinates will appear on the map."
        />
      ) : (
        <>
          {activeBus ? (
            <div className="grid-kpi">
              <StatCard
                label="Selected vehicle"
                value={activeBus.busNumber}
                hint={activeBus.plateNumber || 'School fleet'}
                dotTone={activeBus.isDelayed ? 'amber' : 'green'}
                icon={Bus}
                iconTone={activeBus.isDelayed ? 'amber' : 'primary'}
              />
              <StatCard
                label="Live speed"
                value={activeSpeed == null ? '—' : `${activeSpeed} km/h`}
                hint={selectedRoute?.code || selectedRoute?.name || 'No route assigned'}
                icon={Gauge}
                iconTone="green"
              />
              <StatCard
                label="Time to next stop"
                value={approachingStop ? (approachingStop.etaMinutes != null ? `${approachingStop.etaMinutes} min` : 'Waiting for GPS') : stopEtas.length && stopEtas.every((stop) => stop.status === 'passed') ? 'Done' : stopEtas.length ? 'Waiting for GPS' : '—'}
                hint={
                  approachingStop
                    ? `${approachingStop.name} (${passedStops}/${stopEtas.length})`
                    : stopEtas.length
                      ? `${passedStops}/${stopEtas.length} stops cleared`
                      : 'No active trip'
                }
                icon={Clock}
                iconTone="amber"
              />
              <Card style={{ padding: 20, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 12 }}>
                <span style={{ fontSize: '0.8125rem', fontWeight: 400, color: 'var(--text-secondary)' }}>
                  Driver &amp; trip
                </span>
                <div
                  className="font-display"
                  style={{ fontSize: '1.125rem', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                >
                  {activeBus.driverId?.name || 'Unassigned'}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  {activeBus.driverId?.phone ? (
                    <a
                      href={`tel:${activeBus.driverId.phone}`}
                      className="inline-action-link"
                      style={{ fontSize: '0.75rem' }}
                    >
                      <Phone size={16} strokeWidth={1.5} aria-hidden="true" /> Call
                    </a>
                  ) : null}
                  {activeTripForBus && user?.role !== 'parent' ? (
                    <Link
                      to={`/trips/${activeTripForBus._id}`}
                      className="inline-action-link"
                      style={{ fontSize: '0.75rem' }}
                    >
                      Trip sheet
                    </Link>
                  ) : null}
                </div>
              </Card>
            </div>
          ) : null}

          <div className="grid-split">
            <Card style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 10
                }}
              >
                <div>
                  <h2 className="font-display" style={{ margin: 0, fontSize: '1.125rem', fontWeight: 600 }}>
                    {activeBus ? `${activeBus.busNumber} · ${selectedRoute?.name || 'Unassigned corridor'}` : 'Fleet map'}
                  </h2>
                  <span className="mono" style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                    {activeSpeed == null ? 'Speed unavailable' : `${activeSpeed} km/h`} · {filteredBuses.length} vehicle{filteredBuses.length === 1 ? '' : 's'}
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  {[
                    { id: 'all', label: `All (${enrichedBuses.length})` },
                    { id: 'active', label: 'Live' },
                    { id: 'offline', label: 'Offline' },
                    { id: 'delayed', label: 'Delayed' }
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      className={`chip-pill ${statusFilter === opt.id ? 'active' : ''}`}
                      aria-pressed={statusFilter === opt.id}
                      onClick={() => setStatusFilter(opt.id)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ flex: 1 }}>
                <FleetMap
                  buses={filteredBuses}
                  route={selectedRoute}
                  routes={allRoutes}
                  stopEtas={stopEtas}
                  selectedBusId={activeBus?._id || null}
                  height="clamp(360px, 50vh, 520px)"
                  onSelectBus={(bus) => setSelectedBusId(bus._id)}
                />
              </div>
            </Card>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <Card>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                  <h2 className="font-display" style={{ margin: 0, fontSize: '1.05rem', fontWeight: 600 }}>
                    Tracked vehicles
                  </h2>
                  <span className="mono" style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                    {filteredBuses.filter((bus) => bus.telemetryStatus === 'active').length} live
                  </span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 280, overflowY: 'auto' }}>
                  {filteredBuses.length === 0 ? (
                    <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)', padding: '12px 0' }}>
                      No vehicles match the selected filter.
                    </div>
                  ) : (
                    filteredBuses.map((bus) => {
                      const trip = bus.activeTrip;
                      const isSelected = activeBus?._id === bus._id;
                      const totalStops = trip?.routeId?.stops?.length || bus.assignedRouteId?.stops?.length || 1;
                      const pct = trip ? Math.min(100, Math.round(((trip.currentStopOrder || 0) / totalStops) * 100)) : 0;

                      return (
                        <button
                          key={bus._id}
                          type="button"
                          aria-pressed={isSelected}
                          onClick={() => setSelectedBusId(bus._id)}
                          style={{
                            textAlign: 'left',
                            padding: 12,
                            borderRadius: 'var(--radius-control)',
                            border: isSelected ? '1.5px solid var(--primary-border)' : 'var(--border-hairline)',
                            backgroundColor: isSelected ? 'var(--primary-fixed)' : 'var(--bg-low)',
                            color: 'var(--text-primary)',
                            cursor: 'pointer',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 6,
                            transition: 'border-color var(--dur-fast) var(--ease), background-color var(--dur-fast) var(--ease)'
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, width: '100%' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                              <span
                                className={`status-dot ${bus.isDelayed ? 'status-dot-amber' : 'status-dot-green'}`}
                                aria-hidden="true"
                              />
                              <span className="mono" style={{ fontWeight: 600, fontSize: '0.85rem' }}>
                                {bus.busNumber}
                              </span>
                              <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {bus.assignedRouteId?.code || bus.assignedRouteId?.name || 'No route'}
                              </span>
                            </div>
                            <Badge status={bus.telemetryStatus || bus.status} />
                            {trip?.status === 'delayed' ? <Badge status="delayed" /> : null}
                          </div>

                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.75rem', color: 'var(--text-muted)', width: '100%' }}>
                            <span>{bus.driverId?.name || 'No driver assigned'}</span>
                            <span className="mono">{bus.currentLocation?.speedKmh == null ? 'Speed unavailable' : `${Math.round(bus.currentLocation.speedKmh)} km/h`} · {bus.lastSignalAt ? new Date(bus.lastSignalAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : 'No signal'}</span>
                          </div>

                          {trip ? (
                            <div style={{ width: '100%', height: 4, borderRadius: 4, backgroundColor: 'var(--bg-surface)', overflow: 'hidden' }}>
                              <div
                                style={{
                                  width: `${pct}%`,
                                  height: '100%',
                                  backgroundColor: bus.isDelayed ? 'var(--amber)' : 'var(--primary)',
                                  borderRadius: 4
                                }}
                              />
                            </div>
                          ) : null}
                        </button>
                      );
                    })
                  )}
                </div>
              </Card>

              <Card>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                  <div>
                    <h2 className="font-display" style={{ margin: 0, fontSize: '1.05rem', fontWeight: 600 }}>
                      {stopEtas.length > 0 ? `Stop ETAs (${selectedRoute?.code || activeBus?.busNumber})` : 'Fleet speed'}
                    </h2>
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                      {stopEtas.length > 0 ? 'Minutes remaining per stop' : 'Velocity by vehicle (km/h)'}
                    </span>
                  </div>
                </div>
                {stopEtas.length > 0 ? (
                  <StopEtaTelemetryChart stopEtas={stopEtas} />
                ) : (
                  <CorridorAreaChart
                    buses={filteredBuses}
                    trips={activeTrips}
                    selectedBusId={activeBus?._id || null}
                    onSelectBusId={(id) => setSelectedBusId(id)}
                  />
                )}
              </Card>

              {stopEtas.length > 0 ? (
                <Card>
                  <h2 className="font-display" style={{ margin: '0 0 12px 0', fontSize: '1.05rem', fontWeight: 600 }}>
                    Stop ETAs ({selectedRoute?.code || 'Route'})
                  </h2>
                  <div className="stop-timeline">
                    {stopEtas.map((s) => (
                      <div
                        key={s.stopId}
                        className={`stop-timeline-item ${s.status === 'approaching' ? 'is-highlighted' : ''}`}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <span className="mono" style={{ fontWeight: 600, color: 'var(--primary)' }}>#{s.order}</span>
                          <span style={{ fontWeight: 600 }}>{s.name}</span>
                        </div>
                        <StopEtaBadge status={s.status} etaMinutes={s.etaMinutes} />
                      </div>
                    ))}
                  </div>
                </Card>
              ) : null}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
