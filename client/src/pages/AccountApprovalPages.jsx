import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Clock3, ShieldCheck, X } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, getApiErrorMessage } from '../api/client.js';
import { getInitials } from '../components/ProfileAvatar.jsx';
import { Button } from '../components/Button.jsx';
import { Card } from '../components/Card.jsx';
import { EmptyState, ErrorState, LoadingState, SuccessBanner } from '../components/StateBlocks.jsx';
import { Input, Select } from '../components/FormFields.jsx';
import { useAuth } from '../context/AuthContext.jsx';

const STATUS_COPY = {
  pending: ['Request sent', 'Your school is reviewing your details. You can sign out and check again later.'],
  approved: ['You’re approved', 'Sign in again to open your account.'],
  rejected: ['Request not approved', 'Email or visit the school office. Give them your sign-in email and ask them to review your request again.'],
  suspended: ['Account paused', 'Email or visit the school office to ask about your account.']
};

export function AccountStatusPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [leaving, setLeaving] = useState(false);
  const driver = user.role === 'driver';
  const query = useQuery({
    queryKey: ['account-approval-status', user._id],
    queryFn: async () => (await api.get('/auth/approval-status')).data.data,
    refetchInterval: (q) => q.state.data?.approvalStatus === 'approved' ? false : 15000,
    retry: 1
  });
  const status = query.data?.approvalStatus || user.approvalStatus;
  const school = query.data?.school;
  const [title, detail] = STATUS_COPY[status] || STATUS_COPY.pending;
  const approved = status === 'approved';

  async function leave() {
    setLeaving(true);
    await logout();
    navigate(driver ? '/login/driver' : '/login/parent', { replace: true });
  }

  return (
    <main className="page-stack" style={{ maxWidth: 560, margin: '48px auto', padding: '0 16px' }}>
      <Card style={{ padding: 'clamp(22px, 5vw, 40px)', overflowWrap: 'anywhere' }}>
        {status === 'pending' ? <Clock3 size={30} aria-hidden="true" /> : <ShieldCheck size={30} aria-hidden="true" />}
        <p>{driver ? 'Driver' : 'Parent'} · {user.email}</p>
        <div aria-live="polite">
          <h1 className="page-title">{title}</h1>
          <p style={{ color: 'var(--text-secondary)', lineHeight: 1.6 }}>{detail}</p>
        </div>
        {!approved && <div className="request-actions">
          {school?.supportEmail && <a className="inline-action-link" href={`mailto:${school.supportEmail}?subject=Account%20review`}>Email school</a>}
          {school?.supportPhone && <a className="inline-action-link" href={`tel:${school.supportPhone}`}>Call school</a>}
        </div>}
        {query.isError && <p role="alert">Could not check for updates. Try again or sign in again.</p>}
        <div className="request-actions">
          {!approved && <Button loading={query.isFetching} onClick={() => query.refetch()}>Check again</Button>}
          <Button variant={approved ? 'primary' : 'secondary'} loading={leaving} onClick={leave}>{approved ? 'Sign in again' : 'Sign out'}</Button>
        </div>
      </Card>
    </main>
  );
}

function RequestCard({ request, review }) {
  const [code, setCode] = useState('');
  const student = request.registrationStudentId;
  const driver = request.role === 'driver';
  const pending = request.approvalStatus === 'pending';
  const needsMatch = pending && !driver && !student;
  const busy = review.isPending;
  const send = (status) => review.mutate({ id: request._id, status, studentCode: status === 'approved' && needsMatch ? code.trim() : undefined });
  const matches = request.matches || [];
  return (
    <Card className="request-card school-review">
      <div>
        <div className="auth-form-kicker">{driver ? 'Driver' : 'Parent'}</div>
        <h2 className="page-title">{request.name}</h2>
        <p>{request.email} · {request.phone}</p>
        {driver ? <strong>Driving licence · {request.driverMeta?.licenseNumber}</strong> : <>
          <strong>{request.childName || student?.fullName} · {request.childClass || student?.grade}</strong>
          {student && <p>School record · {student.fullName} · {student.studentCode} · {student.guardianMobile || student.emergencyContact?.phone}</p>}
          {needsMatch && (matches.length ? (
            <fieldset className="match-list">
              <legend>Confirm the child</legend>
              {matches.map(item => <label key={item._id}>
                <input type="radio" name="child" checked={item.studentCode === code} onChange={() => setCode(item.studentCode)} />
                {item.fullName} · Class {item.grade} · {item.studentCode}
              </label>)}
              <small>Mobile number matches school records</small>
            </fieldset>
          ) : (
            <Input id={'child-' + request._id} label="No mobile match. Check school records or enter a student ID." value={code} onChange={e => setCode(e.target.value)} />
          ))}
          {needsMatch && <Link className="inline-action-link" to="/roster">Check or add a student</Link>}
        </>}
      </div>
      <div className="request-actions">
        {pending && <>
          <Button disabled={busy || (needsMatch && !code.trim())} onClick={() => send('approved')}><Check size={16} /> Approve {driver ? 'driver' : 'parent'}</Button>
          <Button variant="secondary" disabled={busy} onClick={() => send('rejected')}><X size={16} /> Reject</Button>
        </>}
        {request.approvalStatus === 'approved' && <Button variant="secondary" disabled={busy} onClick={() => send('suspended')}>Pause access</Button>}
        {request.approvalStatus === 'suspended' && <Button disabled={busy} onClick={() => send('approved')}>Restore access</Button>}
        {request.approvalStatus === 'rejected' && <Button disabled={busy} onClick={() => send('pending')}>Review again</Button>}
      </div>
    </Card>
  );
}

export function AccountApprovalsPage() {
  const queryClient = useQueryClient();
  const [actionError, setActionError] = useState('');
  const [actionSuccess, setActionSuccess] = useState('');
  const [selected, setSelected] = useState(null);
  const [statusFilter, setStatusFilter] = useState('pending');
  const approvalsQuery = useQuery({
    queryKey: ['account-approvals', statusFilter],
    queryFn: async () => (await api.get('/users/approvals', { params: { status: statusFilter } })).data.data,
    refetchInterval: 15000
  });
  const reviewMutation = useMutation({
    mutationFn: async ({ id, status, studentCode }) => (await api.patch(`/users/${id}/approval`, { status, studentCode })).data.data,
    onMutate: () => { setActionError(''); setActionSuccess(''); },
    onSuccess: async (result) => {
      setActionError('');
      setActionSuccess(result ? `Account status updated to ${result.approvalStatus}.` : 'Account status updated.');
      await queryClient.invalidateQueries({ queryKey: ['account-approvals'] });
      setSelected(null);
      await queryClient.invalidateQueries({ queryKey: ['notifications'] });
      await queryClient.invalidateQueries({ queryKey: ['drivers'] });
      await queryClient.invalidateQueries({ queryKey: ['users'] });
      await queryClient.invalidateQueries({ queryKey: ['students'] });
    },
    onError: (error) => setActionError(getApiErrorMessage(error, 'Could not update the request.'))
  });

  if (approvalsQuery.isLoading) return <div className="page-stack"><LoadingState rows={3} label="Loading registration requests" /></div>;
  if (approvalsQuery.isError) return <div className="page-stack"><ErrorState title="Could not load requests" message={getApiErrorMessage(approvalsQuery.error)} onRetry={() => approvalsQuery.refetch()} /></div>;

  const requests = approvalsQuery.data || [];
  const current = requests.find(r => r._id === selected) || requests[0];
  return (
    <div className="page-stack">
      <header className="page-header">
        <h1 className="page-title">Account requests <small className="school-count">{requests.length} {statusFilter === 'pending' ? 'waiting' : statusFilter}</small></h1>
        <Select aria-label="Show requests" value={statusFilter} disabled={reviewMutation.isPending}
          onChange={e => { setStatusFilter(e.target.value); setActionError(''); setActionSuccess(''); }}>
          <option value="pending">Waiting for review</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
          <option value="suspended">Paused</option>
        </Select>
      </header>
      {actionError ? <ErrorState title="Review not saved" message={actionError} /> : null}
      <SuccessBanner message={actionSuccess} onDismiss={() => setActionSuccess('')} />
      {requests.length === 0 ? (
        <EmptyState title={`No ${statusFilter} accounts`} description={statusFilter === 'pending' ? 'New parent and driver requests will appear here.' : `There are no ${statusFilter} accounts right now.`} />
      ) : (
        <div className="review-grid">
          <div className="school-panel review-list">
            {requests.map(request => <button key={request._id} disabled={reviewMutation.isPending}
              aria-pressed={request._id === current._id} onClick={() => {
                setSelected(request._id); setActionError(''); setActionSuccess('');
              }}>
              <span className="school-avatar">{getInitials(request.name)}</span>
              <span>{request.name}<small>{request.role === 'driver' ? 'Driver' : 'Parent'}</small></span>
            </button>)}
          </div>
          <RequestCard key={current._id} request={current} review={reviewMutation} />
        </div>
      )}
    </div>
  );
}
