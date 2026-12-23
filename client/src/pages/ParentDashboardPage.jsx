import { useQuery } from '@tanstack/react-query';
import { BusFront, MapPin, MessageCircle, Phone, User } from 'lucide-react';
import { lazy, Suspense } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, getApiErrorMessage } from '../api/client.js';
import { EmptyState, ErrorState, LoadingState } from '../components/StateBlocks.jsx';

const FleetMap = lazy(() => import('../components/FleetMap.jsx').then(m => ({ default: m.FleetMap })));

function TripMap({ route, bus, trip, live, stops, stopId }) {
  const location = live ? trip.currentLocation : null;
  if (!route?.stops?.length && !location) {
    return <EmptyState title="No map yet" description="Your bus will appear here when the driver shares its location." />;
  }
  return <>
    <div className="school-panel ride-map">
      <Suspense fallback={<LoadingState rows={3} label="Opening map" />}>
        <FleetMap showLegend={false} buses={location ? [{ ...(bus || { _id: trip._id, busNumber: 'Bus' }), currentLocation: location,
          lastSignalAt: location.updatedAt, isDelayed: trip.status === 'delayed' }] : []}
          route={route} stopEtas={live ? stops : []} highlightStopIds={stopId ? [String(stopId)] : []} height="360px" />
      </Suspense>
      <small>{location ? 'Bus location updated at ' + new Date(location.updatedAt).toLocaleTimeString('en-IN') : 'Only the route is shown. The bus location is unavailable.'}</small>
    </div>
    {route?.stops?.length > 0 && <details className="school-panel ride-details">
      <summary>All stops</summary>
      {route.stops.map(stop => {
        const eta = live && stops.find(item => String(item.stopId) === String(stop._id));
        return <div className="school-line" key={stop._id}>
          <span>{stop.order}. {stop.name}</span>
          {String(stop._id) === String(stopId) && <strong>Your stop</strong>}
          {eta && <small>{eta.status === 'passed' ? 'Passed' : eta.etaMinutes != null ? eta.etaMinutes + ' min' : ''}</small>}
        </div>;
      })}
    </details>}
  </>;
}

export function ParentDashboardPage({ showMap = false }) {
  const [params, setParams] = useSearchParams();
  const overview = useQuery({
    queryKey: ['parent', 'overview'],
    queryFn: async ({ signal }) => (await api.get('/parent/overview', { signal })).data.data,
    refetchInterval: 6000
  });
  if (overview.isLoading) return <LoadingState rows={3} label="Checking the bus" />;
  if (overview.isError) return <ErrorState title="Could not get bus updates" message={getApiErrorMessage(overview.error)} onRetry={() => overview.refetch()} />;
  const children = overview.data?.children || [];
  const active = children.find(item => String(item.student._id) === params.get('child')) || children[0];
  if (!active) return <EmptyState title="No child linked yet" description="Call the school office. Ask them to link your email to your child." />;

  const { student, activeTrip: trip, bus, route, routeBusCount = 0, todayCheckin, stopEtas = [] } = active;
  const drop = route?.direction === 'afternoon_dropoff';
  const stopId = drop ? student.dropoffStopId || student.pickupStopId : student.pickupStopId || student.dropoffStopId;
  const stop = route?.stops?.find(item => String(item._id) === String(stopId));
  const eta = stopEtas.find(item => String(item.stopId) === String(stopId));
  const underway = ['in_progress', 'delayed'].includes(trip?.status);
  const location = trip?.currentLocation;
  const live = underway && location?.lat != null && location.lng != null &&
    Date.now() - new Date(location.updatedAt).getTime() <= 120000;
  const status = todayCheckin?.status;
  const label = !bus && !trip
    ? routeBusCount > 1
      ? 'No trip right now'
      : route
        ? 'Waiting for bus assignment'
        : 'No bus assigned yet'
    : trip?.status === 'completed'
      ? (status === 'dropped_off' ? 'Got off the bus' : 'Trip finished')
      : !underway
        ? (trip ? 'Trip planned' : 'No trip right now')
        : ({ checked_in: 'At the pickup stop', picked_up: 'On the bus', absent: 'Marked absent',
             dropped_off: 'Got off the bus', pending: 'Waiting for the bus' }[status] || 'No boarding update yet');
  const arrival = !bus && !trip
    ? routeBusCount > 1
      ? 'Your bus will be shown when the trip starts.'
      : route
        ? 'Your route is set. Please ask the school office when a bus is assigned.'
        : 'Please ask the school office.'
    : !underway
      ? (trip?.status === 'scheduled' && trip.scheduledStartAt
          ? 'Planned start · ' + new Date(trip.scheduledStartAt).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' })
          : 'You can check the route below.')
      : !live
        ? 'Waiting for the bus location.'
        : eta?.status === 'passed'
          ? 'The bus has passed your stop.'
          : eta?.etaMinutes != null
            ? 'About ' + eta.etaMinutes + ' min to ' + eta.name
            : 'Bus location available';
  const driver = bus?.driverId;
  return <div className="school-home ride-home">
    {children.length > 1 && <div className="school-buttons" role="group" aria-label="Choose your child">
      {children.map(({ student: child }) => <button key={child._id} type="button"
        className={'btn ' + (child._id === student._id ? 'btn-primary' : 'btn-secondary')}
        aria-pressed={child._id === student._id} onClick={() => setParams({ child: child._id }, { replace: true })}>
        {child.fullName}
      </button>)}
    </div>}
    <section className={showMap ? 'school-panel ride-brief' : 'welcome'}>
      <div>
        <strong>{student.fullName}{student.grade ? <span> · Class&nbsp;{student.grade.replace(/ /g, '\u00a0')}</span> : null}</strong>
        <h1 aria-live="polite">{label}</h1>
        <p>{arrival}</p>
        {!showMap && (bus || trip || route?.stops?.length > 0) && <Link className="btn btn-primary btn-lg" to={'/parent/location?child=' + encodeURIComponent(student._id)}>
          <MapPin size={20} />Find my bus
        </Link>}
      </div>
    </section>
    {trip?.status === 'delayed' && <div className="school-panel school-line" role="status">
      <strong>Bus is late{trip.delayMinutes ? ' by ' + trip.delayMinutes + ' min' : ''}</strong>{trip.delayReason}
    </div>}
    {showMap && <TripMap route={route} bus={bus} trip={trip} live={live} stops={stopEtas} stopId={stopId} />}
    <section className="school-panel ride-info" aria-label="Bus details">
      <div className="school-line"><BusFront /><div><strong>{bus ? 'Bus ' + bus.busNumber : routeBusCount > 1 ? 'Bus confirmed at trip start' : 'No bus assigned yet'}</strong><small>{route?.name || 'Route not assigned'}</small></div></div>
      <div className="school-line"><MapPin /><div><strong>{drop ? 'Drop-off stop' : 'Pickup stop'}</strong><small>{stop?.name || 'Please check with the school'}</small></div></div>
      {driver?.name && <div className="school-line"><User /><div><strong>Driver</strong><small>{driver.name}</small></div>
        {driver.phone && <a href={'tel:' + driver.phone} className="btn btn-secondary"><Phone size={17} />Call driver</a>}
      </div>}
    </section>
    <Link className="btn btn-secondary" to={'/parent/complaints?child=' + encodeURIComponent(student._id)}><MessageCircle size={18} />Tell the school about a problem</Link>
  </div>;
}
