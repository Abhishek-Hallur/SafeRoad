import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowUpRight,
  Bus,
  CheckCircle2,
  Clock,
  Compass,
  MapPin,
  ShieldCheck
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, getApiErrorMessage } from '../api/client.js';
import { Badge } from '../components/Badge.jsx';
import { Button } from '../components/Button.jsx';
import { Card, StatCard } from '../components/Card.jsx';
import { CorridorAreaChart } from '../components/TelemetryCharts.jsx';
import { FleetMap } from '../components/FleetMap.jsx';
import { EmptyState, ErrorState, LoadingState } from '../components/StateBlocks.jsx';
import { useAuth } from '../context/AuthContext.jsx';

export function DashboardPage() {
  const { user } = useAuth();
  const [selectedRouteId, setSelectedRouteId] = useState('all');
  const [selectedBusId, setSelectedBusId] = useState(null);

  const summaryQuery = useQuery({
    queryKey: ['dashboard', 'summary'],
    queryFn: async () => (await api.get('/dashboard/summary')).data.data,
    refetchInterval: 15000
  });

  const trackingQuery = useQuery({
    queryKey: ['tracking', 'live'],
    queryFn: async () => (await api.get('/tracking/live')).data.data,
    refetchInterval: 4000
  });

  const alertsQuery = useQuery({
    queryKey: ['admin', 'alerts'],
    queryFn: async () => (await api.get('/dashboard/alerts')).data.data,
    refetchInterval: 30000,
    enabled: ['manager', 'admin'].includes(user?.role)
  });

  if (summaryQuery.isLoading) {
    return <LoadingState rows={5} label="Loading fleet operations" />;
  }

  if (summaryQuery.isError) {
    return (
      <ErrorState
        message={getApiErrorMessage(summaryQuery.error)}
        onRetry={() => summaryQuery.refetch()}
      />
    );
  }

  const { counts, activeTrips, recentIncidents } = summaryQuery.data;
  const liveBuses = (trackingQuery.data?.buses || []).map((b) => {
    const trip = (trackingQuery.data?.activeTrips || activeTrips || []).find(
      (t) => String(t.busId?._id || t.busId) === String(b._id)
    );
    return { ...b, isDelayed: trip?.status === 'delayed' };
  });

  const routeOptions = [];
  const seenRoutes = new Set();
  for (const t of activeTrips) {
    if (t.routeId?._id && !seenRoutes.has(String(t.routeId._id))) {
      seenRoutes.add(String(t.routeId._id));
      routeOptions.push(t.routeId);
    }
  }
  for (const b of liveBuses) {
    if (b.assignedRouteId?._id && !seenRoutes.has(String(b.assignedRouteId._id))) {
      seenRoutes.add(String(b.assignedRouteId._id));
      routeOptions.push(b.assignedRouteId);
    }
  }

  const filteredBuses =
    selectedRouteId === 'all'
      ? liveBuses
      : liveBuses.filter(
          (b) => String(b.assignedRouteId?._id || b.assignedRouteId) === selectedRouteId
        );

  const selectedBus =
    filteredBuses.find((b) => String(b._id) === String(selectedBusId)) || null;

  const selectedBusTrip = selectedBus
    ? activeTrips.find((t) => String(t.busId?._id || t.busId) === String(selectedBus._id))
    : null;

  const featuredRoute =
    selectedBus?.assignedRouteId ||
    selectedBusTrip?.routeId ||
    (selectedRouteId !== 'all'
      ? routeOptions.find((r) => String(r._id) === selectedRouteId)
      : activeTrips.find((t) => ['in_progress', 'delayed'].includes(t.status))?.routeId ||
        liveBuses[0]?.assignedRouteId) ||
    null;

  const filteredTrips =
    selectedRouteId === 'all'
      ? activeTrips
      : activeTrips.filter(
          (t) => String(t.routeId?._id || t.routeId) === selectedRouteId
        );

  const avgSpeed =
    filteredBuses.length > 0
      ? Math.round(
          filteredBuses.reduce((acc, b) => acc + (b.currentLocation?.speedKmh ?? 0), 0) /
            filteredBuses.length
        )
      : 0;

  const onTimePct =
    counts.activeTrips > 0
      ? Math.round(((counts.activeTrips - counts.delayedBuses) / counts.activeTrips) * 100)
      : counts.delayedBuses === 0
        ? 100
        : 0;

  return (
    <div className="dispatch-dashboard" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <p className="page-eyebrow">
            <span className="status-dot status-dot-green" aria-hidden="true" />
            School bus service
          </p>
          <h1 className="page-title">Bus service overview</h1>
          <p className="page-subtitle">
            {counts.totalBuses} buses &middot; {counts.activeTrips} trips in progress
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <Link to="/trips" className="btn btn-secondary btn-sm">
            <Compass size={16} strokeWidth={1.5} aria-hidden="true" />
            <span>View trips</span>
          </Link>
          <Link to="/tracking" className="btn btn-primary btn-sm">
            <MapPin size={16} strokeWidth={1.5} aria-hidden="true" />
            <span>See all buses</span>
          </Link>
        </div>
      </div>

      {/* 4-Card KPI Strip */}
      <div className="grid-kpi">
        <StatCard
          label="Buses on the road"
          value={`${counts.activeTrips} / ${counts.totalBuses}`}
          hint="GPS signal received"
          hintTone="green"
          dotTone="green"
          icon={Bus}
          iconTone="green"
        />
        <StatCard
          label="On-time rate"
          value={`${onTimePct}%`}
          valueTone="primary"
          hint={counts.delayedBuses > 0 ? `${counts.delayedBuses} delayed` : 'All corridors on schedule'}
          hintTone={counts.delayedBuses > 0 ? 'amber' : undefined}
          icon={Clock}
          iconTone={counts.delayedBuses > 0 ? 'amber' : 'primary'}
        />
        <StatCard
          label="Trips completed"
          value={counts.completedTrips}
          hint="Finished safely today"
          icon={CheckCircle2}
          iconTone="green"
        />
        <StatCard
          label="Safety reports"
          value={counts.openIncidents}
          valueTone={counts.openIncidents > 0 ? 'danger' : 'green'}
          hint={
            counts.openIncidents > 0
              ? `${counts.openIncidents} open safety report${counts.openIncidents === 1 ? '' : 's'}`
              : 'No active incidents'
          }
          hintTone={counts.openIncidents > 0 ? 'danger' : 'green'}
          tone={counts.openIncidents > 0 ? 'danger' : 'default'}
          icon={AlertTriangle}
          iconTone={counts.openIncidents > 0 ? 'danger' : 'green'}
        />
      </div>

      {['manager', 'admin'].includes(user?.role) ? <Card aria-labelledby="operations-alerts-title" style={{ padding: 18 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>
          <div>
            <p className="page-eyebrow" style={{ marginBottom: 4 }}>Needs attention</p>
            <h2 id="operations-alerts-title" style={{ margin: 0, fontSize: '1.05rem' }}>Bus and route checks</h2>
          </div>
          <Badge tone={alertsQuery.data?.issues?.length ? 'amber' : 'green'}>
            {alertsQuery.isLoading ? 'Checking' : alertsQuery.isError ? 'Unavailable' : alertsQuery.data.issues.length ? `${alertsQuery.data.issues.length} to review` : 'All clear'}
          </Badge>
        </div>
        {alertsQuery.isLoading ? <p style={{ margin: 0, color: 'var(--text-secondary)' }}>Checking buses, students, and routes…</p> : null}
        {alertsQuery.isError ? <ErrorState title="Could not check operational alerts" message={getApiErrorMessage(alertsQuery.error)} onRetry={() => alertsQuery.refetch()} /> : null}
        {!alertsQuery.isLoading && !alertsQuery.isError && alertsQuery.data.issues.length === 0 ? (
          <p style={{ margin: 0, color: 'var(--text-secondary)' }}>No GPS, roster, or route overlap issues found.</p>
        ) : null}
        {alertsQuery.data?.issues?.length ? (
          <div style={{ display: 'grid', gap: 8 }}>
            {alertsQuery.data.issues.map((issue) => (
              <Link key={issue.type} to={issue.href} className="alert-row" style={{ display: 'flex', gap: 10, alignItems: 'flex-start', textDecoration: 'none', padding: 12, borderRadius: 10, background: 'var(--bg-low)', border: 'var(--border-hairline)' }}>
                <AlertTriangle size={17} aria-hidden="true" style={{ flex: '0 0 auto', color: issue.severity === 'error' ? 'var(--danger-ink)' : 'var(--amber-ink)', marginTop: 2 }} />
                <span style={{ minWidth: 0 }}><strong style={{ display: 'block', color: 'var(--text-primary)' }}>{issue.title}</strong><span style={{ color: 'var(--text-secondary)', fontSize: '0.84rem' }}>{issue.message}</span></span>
                <ArrowUpRight size={16} aria-hidden="true" style={{ marginLeft: 'auto', flex: '0 0 auto', color: 'var(--text-muted)' }} />
              </Link>
            ))}
          </div>
        ) : null}
      </Card> : null}

      {/* Live Fleet Map + Signature Dark Frosted-Glass Telemetry Panel */}
      <div className="grid-split">
        <Card style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <div>
              <h2 className="font-display" style={{ margin: 0, fontSize: '1.125rem', fontWeight: 500 }}>
                Live bus map
              </h2>
              <span className="mono" style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                {filteredBuses.length} vehicle{filteredBuses.length === 1 ? '' : 's'} in view
                {featuredRoute?.code ? ` · ${featuredRoute.code}` : ''}
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <button
                type="button"
                className={`chip-pill ${selectedRouteId === 'all' ? 'active' : ''}`}
                aria-pressed={selectedRouteId === 'all'}
                onClick={() => setSelectedRouteId('all')}
              >
                All routes
              </button>
              {routeOptions.slice(0, 3).map((route) => {
                const active = selectedRouteId === String(route._id);
                return (
                  <button
                    key={route._id}
                    type="button"
                    className={`chip-pill ${active ? 'active' : ''}`}
                    aria-pressed={active}
                    onClick={() => setSelectedRouteId(String(route._id))}
                  >
                    {route.code || route.name}
                  </button>
                );
              })}
            </div>
          </div>

          <div style={{ flex: 1, minHeight: 340 }}>
            {trackingQuery.isLoading ? (
              <LoadingState rows={3} label="Loading live fleet map" />
            ) : trackingQuery.isError ? (
              <ErrorState
                title="Live map unavailable"
                message={getApiErrorMessage(trackingQuery.error)}
                onRetry={() => trackingQuery.refetch()}
              />
            ) : filteredBuses.length === 0 ? (
              <EmptyState
                title="No buses on the map"
                description="Live bus positions will appear here once a school vehicle is assigned and on a trip."
                action={<Link to="/buses" className="btn btn-secondary btn-sm">Manage buses</Link>}
              />
            ) : (
              <FleetMap
                buses={filteredBuses}
                route={featuredRoute}
                routes={selectedRouteId === 'all' ? routeOptions : []}
                selectedBusId={selectedBus?._id || null}
                height="clamp(340px, 44vh, 430px)"
                onSelectBus={(bus) => setSelectedBusId(bus._id)}
              />
            )}
          </div>
        </Card>

        {/* Graphite Telemetry Instrument Console */}
        <Card tone="telemetry" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className={`status-dot ${trackingQuery.isError ? 'status-dot-red' : trackingQuery.isLoading ? 'status-dot-muted' : 'status-dot-green'}`} aria-hidden="true" />
              <h2 className="font-display" style={{ margin: 0, fontWeight: 500, fontSize: '1rem', color: 'var(--telemetry-text)' }}>
                Bus location updates
              </h2>
            </div>
            <span className="mono" style={{ fontSize: '0.75rem', color: 'var(--telemetry-accent)' }}>
              {trackingQuery.isError ? 'Unavailable' : trackingQuery.isLoading ? 'Connecting' : 'Streaming'}
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div className="telemetry-dark-cell" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '0.75rem', color: 'var(--telemetry-muted)' }}>Average bus speed</span>
              <span className="mono tabular-nums" style={{ fontSize: '0.875rem', color: 'var(--telemetry-text)', fontWeight: 500 }}>
                {avgSpeed} km/h
              </span>
            </div>
            <div className="telemetry-dark-cell" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '0.75rem', color: 'var(--telemetry-muted)' }}>GPS update interval</span>
              <span className="mono tabular-nums" style={{ fontSize: '0.875rem', color: 'var(--telemetry-accent)', fontWeight: 500 }}>
                15.0 sec
              </span>
            </div>
            <div className="telemetry-dark-cell" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '0.75rem', color: 'var(--telemetry-muted)' }}>Safety alerts</span>
              <span
                className="mono tabular-nums"
                style={{
                  fontSize: '0.875rem',
                  color: counts.openIncidents > 0 ? '#fca5a5' : '#4cc38a',
                  fontWeight: 500
                }}
              >
                {counts.openIncidents > 0 ? `${counts.openIncidents} active` : 'All clear'}
              </span>
            </div>
          </div>

          {selectedBus ? (
            <div
              className="telemetry-dark-cell"
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 12,
                borderColor: 'rgba(76, 195, 138, 0.32)'
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div className="mono" style={{ fontSize: '0.75rem', fontWeight: 500, color: 'var(--telemetry-accent)' }}>
                  Selected: {selectedBus.busNumber}
                </div>
                <div style={{ fontSize: '0.75rem', color: 'var(--telemetry-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {selectedBus.driverId?.name || 'Unassigned'} &middot; {Math.round(selectedBus.currentLocation?.speedKmh ?? 0)} km/h
                </div>
              </div>
              {selectedBusTrip ? (
                <Link
                  to={`/trips/${selectedBusTrip._id}`}
                  className="btn btn-sm"
                  style={{ backgroundColor: 'rgba(76, 195, 138, 0.16)', color: 'var(--telemetry-accent)', border: '1px solid rgba(76, 195, 138, 0.32)' }}
                >
                  Inspect
                </Link>
              ) : null}
            </div>
          ) : null}

          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, flexWrap: 'wrap', gap: 8 }}>
              <span style={{ fontSize: '0.75rem', color: 'var(--telemetry-muted)' }}>
                Corridor velocity (select vehicle)
              </span>
            </div>
            {filteredBuses.length > 0 ? (
              <div role="group" aria-label="Focus bus telemetry" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
                {filteredBuses.map((b) => {
                  const isFocused = String(selectedBus?._id) === String(b._id);
                  return (
                    <button
                      key={b._id}
                      type="button"
                      aria-pressed={isFocused}
                      onClick={() => setSelectedBusId(isFocused ? null : b._id)}
                      style={{
                        padding: '4px 8px',
                        borderRadius: 6,
                        border: isFocused ? '1px solid var(--telemetry-accent)' : '1px solid rgba(237, 237, 237, 0.14)',
                        backgroundColor: isFocused ? 'var(--telemetry-accent)' : 'rgba(255, 255, 255, 0.04)',
                        color: isFocused ? 'var(--telemetry-on-accent)' : 'var(--telemetry-text)',
                        fontFamily: 'var(--font-mono)',
                        fontSize: '0.75rem',
                        fontWeight: 500,
                        cursor: 'pointer'
                      }}
                    >
                      {b.busNumber}
                    </button>
                  );
                })}
              </div>
            ) : null}
            {trackingQuery.isError ? (
              <div className="telemetry-dark-cell" role="status" style={{ color: 'var(--telemetry-muted)', fontSize: '0.8125rem' }}>
                Live corridor telemetry is unavailable. Retry the map connection to refresh this chart.
              </div>
            ) : trackingQuery.isLoading ? (
              <div className="telemetry-dark-cell" role="status" style={{ color: 'var(--telemetry-muted)', fontSize: '0.8125rem' }}>
                Connecting to live corridor telemetry…
              </div>
            ) : (
              <CorridorAreaChart
                buses={filteredBuses}
                trips={filteredTrips}
                selectedBusId={selectedBus?._id || null}
                onSelectBusId={(id) => setSelectedBusId(id)}
                darkSurface
              />
            )}
          </div>

          <Link
            to="/tracking"
            className="btn"
            style={{
              width: '100%',
              backgroundColor: 'var(--telemetry-accent)',
              color: 'var(--telemetry-on-accent)',
              fontWeight: 500,
              height: 36
            }}
          >
            Open live tracking console
          </Link>
        </Card>
      </div>

      {/* Bottom Operational Split: Active Shifts + Recent Safety Incidents */}
      <div className="grid-split">
        <Card style={{ padding: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
          <div
            style={{
              padding: '18px 20px',
              borderBottom: 'var(--border-hairline)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 10
            }}
          >
            <div>
              <h2 className="font-display" style={{ margin: 0, fontSize: '1.0625rem', fontWeight: 500 }}>
                Active &amp; scheduled shifts
              </h2>
              <span className="mono" style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                {filteredTrips.length} trip{filteredTrips.length === 1 ? '' : 's'} on schedule
              </span>
            </div>
            <Link to="/trips" className="inline-action-link" style={{ fontSize: '0.8125rem' }}>
              All trips <ArrowUpRight size={16} strokeWidth={1.5} aria-hidden="true" />
            </Link>
          </div>

          {filteredTrips.length === 0 ? (
            <div style={{ padding: 20 }}>
              <EmptyState
                title="No active shifts"
                description="Start a scheduled trip to monitor live route progress."
                action={
                  <Link to="/trips" className="btn btn-primary btn-sm">
                    Manage trips
                  </Link>
                }
              />
            </div>
          ) : (
            <div className="table-wrap">
              <table className="data-table" aria-label="Active and scheduled shifts">
                <thead>
                  <tr>
                    <th scope="col">Bus</th>
                    <th scope="col">Driver</th>
                    <th scope="col">Corridor &amp; progress</th>
                    <th scope="col">Status</th>
                    <th scope="col" style={{ textAlign: 'right' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredTrips.map((trip) => {
                    const totalStops = trip.routeId?.stops?.length || 1;
                    const currentStop = trip.currentStopOrder || 0;
                    const pct =
                      trip.status === 'completed'
                        ? 100
                        : Math.min(100, Math.round((currentStop / totalStops) * 100));
                    const barColor =
                      trip.status === 'delayed'
                        ? 'var(--amber)'
                        : trip.status === 'in_progress'
                          ? 'var(--emerald)'
                          : 'var(--primary)';

                    return (
                      <tr key={trip._id}>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                            <span
                              aria-hidden="true"
                              style={{
                                width: 32,
                                height: 32,
                                borderRadius: 8,
                                backgroundColor: 'var(--bg-raised)',
                                color: 'var(--text-secondary)',
                                display: 'grid',
                                placeItems: 'center',
                                flexShrink: 0
                              }}
                            >
                              <Bus size={16} strokeWidth={1.5} />
                            </span>
                            <span className="mono" style={{ fontWeight: 500 }}>
                              {trip.busId?.busNumber || 'Bus'}
                            </span>
                          </div>
                        </td>
                        <td style={{ fontWeight: 500 }}>{trip.driverId?.name || 'Unassigned'}</td>
                        <td>
                          <div style={{ minWidth: 160, display: 'flex', flexDirection: 'column', gap: 5 }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                              <span style={{ fontWeight: 500, fontSize: '0.84rem' }}>
                                {trip.routeId?.name || 'Route'}
                              </span>
                              <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                                {currentStop}/{totalStops}
                              </span>
                            </div>
                            <div
                              aria-hidden="true"
                              style={{
                                height: 4,
                                borderRadius: 9999,
                                backgroundColor: 'var(--bg-container)',
                                overflow: 'hidden'
                              }}
                            >
                              <div
                                style={{
                                  width: `${pct}%`,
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
                        <td style={{ textAlign: 'right' }}>
                          <Link to={`/trips/${trip._id}`} className="btn btn-secondary btn-sm">
                            Inspect
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
            <div>
              <h2 className="font-display" style={{ margin: 0, fontSize: '1.0625rem', fontWeight: 500 }}>
                Recent safety reports
              </h2>
              <span className="mono" style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                {recentIncidents.length} latest log{recentIncidents.length === 1 ? '' : 's'}
              </span>
            </div>
            <Link to="/incidents" className="inline-action-link" style={{ fontSize: '0.8125rem' }}>
              Safety hub <ArrowUpRight size={16} strokeWidth={1.5} aria-hidden="true" />
            </Link>
          </div>

          {recentIncidents.length === 0 ? (
            <div
              style={{
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                textAlign: 'center',
                padding: '28px 16px',
                borderRadius: 'var(--radius-control)',
                backgroundColor: 'var(--bg-low)',
                border: 'var(--border-hairline)',
                gap: 8
              }}
            >
              <ShieldCheck size={16} strokeWidth={1.5} style={{ color: 'var(--emerald)' }} aria-hidden="true" />
              <div style={{ fontWeight: 500, color: 'var(--text-primary)' }}>All corridors clear</div>
              <div style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)', maxWidth: '30ch' }}>
                No recent safety incidents reported across your school fleet
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {recentIncidents.slice(0, 4).map((inc) => (
                <Link
                  key={inc._id}
                  to="/incidents"
                  className="incident-row-link"
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                    <span style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--text-primary)', lineHeight: 1.35 }}>
                      {inc.title}
                    </span>
                    <Badge status={inc.status} />
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    {inc.severity ? <Badge status={inc.severity} /> : null}
                    {inc.busId?.busNumber ? (
                      <span className="badge badge-tint">{inc.busId.busNumber}</span>
                    ) : null}
                    {inc.createdAt ? (
                      <span className="mono" style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginLeft: 'auto' }}>
                        {new Date(inc.createdAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    ) : null}
                  </div>
                </Link>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
