import { useQuery } from '@tanstack/react-query';
import {
  Bell,
  Bus,
  CheckCircle2,
  Clock,
  Maximize2,
  Phone,
  Route as RouteIcon,
  ShieldAlert,
  ShieldCheck
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, getApiErrorMessage } from '../api/client.js';
import { Badge, StopEtaBadge } from '../components/Badge.jsx';
import { Card, StatCard } from '../components/Card.jsx';
import { RadialGauge, RouteProgressFigure } from '../components/Figures.jsx';
import { FleetMap } from '../components/FleetMap.jsx';
import { EmptyState, ErrorState, LoadingState } from '../components/StateBlocks.jsx';
import { useAuth } from '../context/AuthContext.jsx';

function getInitials(name) {
  if (!name) return 'SR';
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');
}

export function ParentDashboardPage() {
  const { user } = useAuth();
  const [selectedIndex, setSelectedIndex] = useState(0);

  const overviewQuery = useQuery({
    queryKey: ['parent', 'overview'],
    queryFn: async () => (await api.get('/parent/overview')).data.data,
    refetchInterval: 4000
  });

  if (overviewQuery.isLoading) {
    return <LoadingState rows={4} label="Loading school bus updates" />;
  }

  if (overviewQuery.isError) {
    return (
      <ErrorState
        message={getApiErrorMessage(overviewQuery.error)}
        onRetry={() => overviewQuery.refetch()}
      />
    );
  }

  const children = overviewQuery.data?.children || [];
  const active = children[selectedIndex] || children[0] || null;
  const activeStopIds = active
    ? [String(active.student.pickupStopId || ''), String(active.student.dropoffStopId || '')].filter(Boolean)
    : [];
  const speedReading = (active?.activeTrip?.currentLocation || active?.bus?.currentLocation)?.speedKmh;
  const speedKmh = speedReading == null ? null : Math.round(speedReading);
  const hasSpeedReading = (active?.activeTrip?.currentLocation || active?.bus?.currentLocation)?.speedKmh != null;

  const totalStops = active?.stopEtas?.length || 0;
  const passedStops = active?.stopEtas?.filter((s) => s.status === 'passed').length || 0;
  const boardingStatus = active?.todayCheckin?.status || 'pending';
  const boardingLabel = {
    pending: 'Waiting for bus',
    checked_in: 'At pickup stop',
    picked_up: 'On bus',
    dropped_off: 'Got off bus',
    absent: 'Not on bus'
  }[boardingStatus] || 'School update pending';
  const isDelayed = active?.activeTrip?.status === 'delayed';

  const etaHeadline = active?.etaToChildStop
    ? active.etaToChildStop.status === 'passed'
      ? 'Passed'
      : `Bus in ${active.etaToChildStop.etaMinutes} min`
    : 'No trip started yet';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {children.length === 0 ? (
        <>
          <div className="page-header" style={{ marginBottom: 0 }}>
            <div>
              <p className="page-eyebrow">
                <span className="status-dot status-dot-green" aria-hidden="true" />
                Parent portal
              </p>
                <h1 className="page-title">School bus updates</h1>
              <p className="page-subtitle">Signed in as {user?.name}</p>
            </div>
          </div>
          <EmptyState
            title="Your child is not linked yet"
            description="Please call the school office and ask them to connect your account to your child."
          />
        </>
      ) : (
        <>
          {/* Student & Portal Header */}
          <div className="page-header" style={{ marginBottom: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <span
                aria-hidden="true"
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 8,
                  backgroundColor: 'var(--bg-raised)',
                  border: 'var(--border-hairline)',
                  color: 'var(--text-primary)',
                  display: 'grid',
                  placeItems: 'center',
                  fontFamily: 'var(--font-display)',
                  fontWeight: 500,
                  fontSize: '0.9375rem',
                  flexShrink: 0
                }}
              >
                {getInitials(active.student.fullName)}
              </span>
              <div>
                <p className="page-eyebrow">
                  <span className={`status-dot ${isDelayed ? 'status-dot-amber' : 'status-dot-green'}`} aria-hidden="true" />
                  Grade {active.student.grade} &middot; {active.route?.name || 'Assigned route'}
                </p>
                <h1 className="page-title">
                  {active.student.fullName}
                </h1>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              {children.length > 1 ? (
                <div className="segmented-bar" role="group" aria-label="Select child">
                  {children.map((item, idx) => (
                    <button
                      key={item.student._id}
                      type="button"
                      aria-pressed={idx === selectedIndex}
                      className={`segmented-tab ${idx === selectedIndex ? 'active' : ''}`}
                      onClick={() => setSelectedIndex(idx)}
                    >
                      {item.student.fullName}
                    </button>
                  ))}
                </div>
              ) : null}
              <Link to="/notifications" className="btn btn-secondary btn-sm">
                <Bell size={16} strokeWidth={1.5} aria-hidden="true" />
                <span>Bus updates</span>
              </Link>
              <Link to="/incidents" className="btn btn-primary btn-sm">
                <ShieldAlert size={16} strokeWidth={1.5} aria-hidden="true" />
                <span>Report a problem</span>
              </Link>
            </div>
          </div>

          {/* 4-Card Family Transit KPI Strip */}
          <div className="grid-kpi">
            <StatCard
              label="Your bus"
              value={active.bus?.busNumber || 'Not assigned'}
              hint={active.bus?.driverId?.name ? `Driver: ${active.bus.driverId.name}` : 'School has not assigned a driver yet'}
              icon={Bus}
              iconTone="primary"
            />
            <StatCard
              label="Bus arrival"
              value={etaHeadline}
              valueTone={isDelayed ? 'amber' : 'primary'}
              hint={active.etaToChildStop?.name || 'Your pickup stop'}
              hintTone={isDelayed ? 'amber' : undefined}
              icon={Clock}
              iconTone={isDelayed ? 'amber' : 'green'}
            />
            <StatCard
              label="Your child’s trip"
              value={boardingLabel}
              valueTone={boardingStatus === 'picked_up' ? 'green' : boardingStatus === 'absent' ? 'danger' : undefined}
              hint={active.activeTrip ? (isDelayed ? `Late by ${active.activeTrip.delayMinutes || 0} min` : 'Bus is on the way') : 'Bus trip planned'}
              hintTone={isDelayed ? 'amber' : 'green'}
              icon={ShieldCheck}
              iconTone={boardingStatus === 'picked_up' ? 'green' : 'neutral'}
            />
          </div>

          {/* Prominent Live Map + Dark Frosted Telemetry Card */}
          <div className="grid-split">
            <Card style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                  <h2 className="font-display" style={{ margin: 0, fontSize: '1.0625rem', fontWeight: 500 }}>
                    Where is the bus?
                  </h2>
                  <Badge tone={isDelayed ? 'amber' : 'primary'} dot={isDelayed ? 'amber' : undefined}>
                    {active.etaToChildStop
                      ? active.etaToChildStop.status === 'passed'
                        ? 'Stop passed'
                        : `About ${active.etaToChildStop.etaMinutes} min away`
                      : 'Scheduled'}
                  </Badge>
                </div>
                <Link to="/tracking" className="btn btn-secondary btn-sm">
                  <Maximize2 size={16} strokeWidth={1.5} aria-hidden="true" />
                  <span>See larger map</span>
                </Link>
              </div>

              <div style={{ flex: 1 }}>
                <FleetMap
                  buses={
                    active.bus
                      ? [
                          {
                            ...active.bus,
                            currentLocation:
                              active.activeTrip?.currentLocation || active.bus.currentLocation,
                            isDelayed
                          }
                        ]
                      : []
                  }
                  route={active.route}
                  stopEtas={active.stopEtas}
                  highlightStopIds={activeStopIds}
                  height="clamp(340px, 44vh, 420px)"
                />
              </div>
            </Card>

            {/* Dark Frosted-Glass Bus Telemetry Card */}
            <Card tone="telemetry" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span className={`status-dot ${isDelayed ? 'status-dot-amber' : 'status-dot-green'}`} aria-hidden="true" />
                  <h2 className="font-display" style={{ margin: 0, fontWeight: 500, fontSize: '1rem', color: 'var(--telemetry-text)' }}>
                    {active.bus?.busNumber || 'Bus'} updates
                  </h2>
                </div>
                <span className="mono" style={{ fontSize: '0.75rem', color: 'var(--telemetry-accent)' }}>
                  Live
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="telemetry-dark-cell">
                  <div style={{ fontSize: '0.75rem', color: 'var(--telemetry-muted)' }}>Speed</div>
                  <div className="font-display tabular-nums" style={{ fontSize: '1.25rem', fontWeight: 500, color: 'var(--telemetry-text)', marginTop: 4 }}>
                    {hasSpeedReading ? `${speedKmh} km/h` : 'Waiting for bus location'}
                  </div>
                </div>
                <div className="telemetry-dark-cell">
                  <div style={{ fontSize: '0.75rem', color: 'var(--telemetry-muted)' }}>Time to your stop</div>
                  <div className="font-display tabular-nums" style={{ fontSize: '1.25rem', fontWeight: 500, color: 'var(--telemetry-accent)', marginTop: 4 }}>
                    {active.etaToChildStop
                      ? active.etaToChildStop.status === 'passed'
                        ? 'Passed'
                        : `${active.etaToChildStop.etaMinutes} min`
                      : '—'}
                  </div>
                </div>
                <div className="telemetry-dark-cell">
                      <div style={{ fontSize: '0.75rem', color: 'var(--telemetry-muted)' }}>Stops passed</div>
                  <div className="font-display tabular-nums" style={{ fontSize: '1.25rem', fontWeight: 500, color: 'var(--telemetry-text)', marginTop: 4 }}>
                    {passedStops} / {totalStops}
                  </div>
                </div>
                <div className="telemetry-dark-cell">
                  <div style={{ fontSize: '0.75rem', color: 'var(--telemetry-muted)' }}>Route</div>
                  <div className="font-display" style={{ fontSize: '1.125rem', fontWeight: 500, color: 'var(--telemetry-text)', marginTop: 4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {active.route?.code || '—'}
                  </div>
                </div>
              </div>

              {/* Driver Contact Block */}
              <div
                className="telemetry-dark-cell"
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 12
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                  <span
                    aria-hidden="true"
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: 8,
                      backgroundColor: 'rgba(76, 195, 138, 0.14)',
                      border: '1px solid rgba(76, 195, 138, 0.28)',
                      color: 'var(--telemetry-accent)',
                      display: 'grid',
                      placeItems: 'center',
                      fontFamily: 'var(--font-display)',
                      fontWeight: 500,
                      fontSize: '0.8125rem',
                      flexShrink: 0
                    }}
                  >
                    {getInitials(active.bus?.driverId?.name)}
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: '0.75rem', color: 'var(--telemetry-muted)' }}>Assigned driver</div>
                    <div style={{ fontWeight: 500, color: 'var(--telemetry-text)', fontSize: '0.875rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {active.bus?.driverId?.name || 'Unassigned'}
                    </div>
                  </div>
                </div>
                {active.bus?.driverId?.phone ? (
                  <a
                    href={`tel:${active.bus.driverId.phone}`}
                    className="btn btn-sm"
                    style={{ backgroundColor: 'var(--telemetry-accent)', color: 'var(--telemetry-on-accent)', fontWeight: 500 }}
                  >
                    <Phone size={16} strokeWidth={1.5} aria-hidden="true" />
                    <span>Call</span>
                  </a>
                ) : null}
              </div>
            </Card>
          </div>

          <details style={{ border: 'var(--border-hairline)', borderRadius: 14, background: 'var(--bg-raised)', padding: '12px 16px' }}>
            <summary style={{ cursor: 'pointer', fontWeight: 600, color: 'var(--text-primary)' }}>More trip details</summary>
          {active.stopEtas?.length ? (
            <Card>
              <RouteProgressFigure
                routeName={active.route?.name}
                routeCode={active.route?.code}
                busNumber={active.bus?.busNumber}
                    speedKmh={speedKmh ?? 0}
                stopEtas={active.stopEtas}
                highlightStopIds={activeStopIds}
              />
            </Card>
          ) : null}

          <div className="grid-2">
            <Card>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 14 }}>
                <h2 className="font-display" style={{ margin: 0, fontSize: '1.0625rem', fontWeight: 500 }}>
                  Bus arrival at each stop
                </h2>
                {active.activeTrip?.delayMinutes ? (
                  <Badge status="delayed">Delayed +{active.activeTrip.delayMinutes}m</Badge>
                ) : (
                  <Badge tone="tint">{totalStops} stops</Badge>
                )}
              </div>

              {active.stopEtas?.length ? (
                <>
                  <div style={{ marginBottom: 16, paddingBottom: 16, borderBottom: 'var(--border-hairline)' }}>
                    <RadialGauge
                      percent={Math.round((passedStops / totalStops) * 100)}
                      label="Route progress"
                      sublabel={
                        active.etaToChildStop
                          ? active.etaToChildStop.status === 'passed'
                            ? `${active.etaToChildStop.name} completed`
                            : `Target stop: ${active.etaToChildStop.name} (~${active.etaToChildStop.etaMinutes}m)`
                          : 'Live route progress'
                      }
                      tone={isDelayed ? 'amber' : 'green'}
                      size={74}
                    />
                  </div>
                  <div className="stop-timeline">
                    {active.stopEtas.map((stop) => {
                      const isChildStop =
                        String(stop.stopId) === String(active.student.pickupStopId) ||
                        String(stop.stopId) === String(active.student.dropoffStopId);
                      return (
                        <div
                          key={stop.stopId}
                          className={`stop-timeline-item ${isChildStop ? 'is-highlighted' : ''}`}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <span className="mono" style={{ fontWeight: 600, color: 'var(--primary)' }}>
                              #{stop.order}
                            </span>
                            <span style={{ fontWeight: 600 }}>{stop.name}</span>
                            {isChildStop ? <Badge tone="primary">Your stop</Badge> : null}
                          </div>
                          <StopEtaBadge status={stop.status} etaMinutes={stop.etaMinutes} />
                        </div>
                      );
                    })}
                  </div>
                </>
              ) : (
                <p style={{ color: 'var(--text-secondary)', margin: 0 }}>
                  The bus location will show here after the driver starts the trip.
                </p>
              )}
            </Card>

            <Card style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 16 }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                  <h2 className="font-display" style={{ margin: 0, fontSize: '1.0625rem', fontWeight: 500 }}>
                    Bus pickup and safety
                  </h2>
                  <Badge status={boardingStatus} />
                </div>

                <div
                  style={{
                    padding: 16,
                    borderRadius: 'var(--radius-control)',
                    backgroundColor: 'var(--bg-low)',
                    border: 'var(--border-hairline)',
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 12
                  }}
                >
                  <CheckCircle2
                    size={16}
                    strokeWidth={1.5}
                    aria-hidden="true"
                    style={{ color: isDelayed ? 'var(--amber)' : 'var(--emerald)', marginTop: 2, flexShrink: 0 }}
                  />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 500, fontSize: '0.875rem', color: 'var(--text-primary)' }}>
                      {active.etaToChildStop
                        ? `${active.bus?.busNumber || 'Bus'} heading to ${active.etaToChildStop.name}`
                        : 'Bus schedule active'}
                    </div>
                    <div style={{ fontSize: '0.8125rem', color: 'var(--text-secondary)', marginTop: 4 }}>
                      Student code <span className="mono">{active.student.studentCode}</span> &middot; Boarding status:{' '}
                      <strong style={{ fontWeight: 500 }}>{boardingLabel}</strong>
                    </div>
                  </div>
                </div>

                {active.activeTrip?.delayReason ? (
                  <div
                    style={{
                      padding: 14,
                      borderRadius: 'var(--radius-control)',
                      backgroundColor: 'var(--amber-surface)',
                      border: '1px solid var(--amber-border)',
                      color: 'var(--amber-ink)',
                      fontSize: '0.84rem',
                      fontWeight: 500
                    }}
                  >
                    <strong>Delay notice:</strong> {active.activeTrip.delayReason}
                  </div>
                ) : null}
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <Link to="/notifications" className="btn btn-primary" style={{ width: '100%' }}>
                  <Bell size={16} aria-hidden="true" />
                  <span>Manage notifications</span>
                </Link>
                <Link to="/incidents" className="btn btn-secondary" style={{ width: '100%' }}>
                  <ShieldAlert size={16} aria-hidden="true" />
                  <span>Open Safety Hub</span>
                </Link>
              </div>
            </Card>
          </div>
          </details>
        </>
      )}
    </div>
  );
}
