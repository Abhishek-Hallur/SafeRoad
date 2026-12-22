import { useQuery } from '@tanstack/react-query';
import { ArrowRight, CheckCircle2, TriangleAlert, UserCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { LoadingState } from '../components/StateBlocks.jsx';

const actions = [
  ['student', 'Add student', '/roster?add=1'],
  ['bus', 'Add bus', '/buses?add=1'],
  ['driver', 'Manage drivers', '/drivers'],
  ['map', 'Live bus map', '/tracking']
];

function Task({ title, to, detail, review = false }) {
  return <Link className="school-task" to={to}>
    <span className={review ? 'review-icon' : 'problem-icon'}>{review ? <UserCheck /> : <TriangleAlert />}</span>
    <span>{title}{detail && <small>{detail}</small>}</span>
    <span className="btn btn-primary">{review ? 'Review' : 'Check'} <ArrowRight size={17} /></span>
  </Link>;
}

export function DashboardPage() {
  const { user } = useAuth();
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const requests = useQuery({
    queryKey: ['account-approvals', 'pending'],
    queryFn: async () => (await api.get('/users/approvals', { params: { status: 'pending' } })).data.data,
    refetchInterval: 30000
  });
  const alerts = useQuery({
    queryKey: ['admin', 'alerts'],
    queryFn: async () => (await api.get('/dashboard/alerts')).data.data,
    refetchInterval: 30000
  });
  const count = requests.data?.length || 0;
  const { moving, stopped, issues = [], openIncidents = 0 } = alerts.data || {};
  const loadError = alerts.isError || requests.isError;
  return <div className="school-home">
    <section className="welcome">
      <div>
        <h1>{greeting}{user.name && ', ' + user.name.trim().split(' ')[0]}</h1>
        {moving != null && <p>{moving} moving · {stopped} stopped</p>}
      </div>
    </section>
    <section>
      <h2>Needs your attention</h2>
      <div className="school-panel">
        {openIncidents > 0 && <Task title={openIncidents + (openIncidents === 1 ? ' reported problem' : ' reported problems')} to="/incidents" />}
        {count > 0 && <Task title={count + (count === 1 ? ' account request' : ' account requests')} review to="/approvals" />}
        {issues.map(issue => <Task key={issue.type} title={issue.title} detail={issue.message} to={issue.href} />)}
        {loadError && <div className="school-line" role="alert">Some updates are unavailable.
          <button className="btn btn-secondary" onClick={() => { if (alerts.isError) alerts.refetch(); if (requests.isError) requests.refetch(); }}>Try again</button>
        </div>}
        {alerts.isLoading || requests.isLoading ? <LoadingState rows={1} /> :
          !loadError && !count && !openIncidents && !issues.length && <div className="school-line"><CheckCircle2 /> You’re all caught up.</div>}
      </div>
    </section>
    <section>
      <h2>Quick actions</h2>
      <div className="quick-actions">
        {actions.map(([key, label, to]) => <Link key={key} className="school-panel" to={to}>
          <span className={'school-art art-' + key} aria-hidden="true" />{label}
        </Link>)}
      </div>
    </section>
  </div>;
}
