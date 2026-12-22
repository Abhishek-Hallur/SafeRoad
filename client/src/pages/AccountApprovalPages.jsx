import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Clock3, ShieldCheck, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, getApiErrorMessage } from '../api/client.js';
import { Badge } from '../components/Badge.jsx';
import { Button } from '../components/Button.jsx';
import { Card } from '../components/Card.jsx';
import { EmptyState, ErrorState, LoadingState, SuccessBanner } from '../components/StateBlocks.jsx';
import { getHomeRouteForRole } from '../components/ProtectedRoute.jsx';
import { useAuth } from '../context/AuthContext.jsx';

const STATUS_COPY = {
  pending: { title: 'Waiting for the school', detail: 'Your request was sent. The school is checking your child’s ID and mobile number. Do not send another request. When approved, the bus page opens here.' },
  approved: { title: 'Your account is ready', detail: 'The school approved your request. You can now see your child’s school bus updates.' },
  rejected: { title: 'The school needs to check your details', detail: 'Contact the school office and ask them to check the student ID and mobile number you entered.' },
  suspended: { title: 'Your account is paused', detail: 'Contact the school office if you think this is a mistake.' }
};

export function AccountStatusPage() {
  const { user, refreshProfile, logout } = useAuth();
  const navigate = useNavigate();
  const [loadError, setLoadError] = useState('');
  const statusQuery = useQuery({
    queryKey: ['account-approval-status'],
    queryFn: async () => (await api.get('/auth/approval-status')).data.data,
    refetchInterval: 15000,
    retry: 2
  });

  useEffect(() => {
    if (statusQuery.data?.approvalStatus === 'approved') {
      refreshProfile()
        .then((freshUser) => navigate(getHomeRouteForRole(freshUser.role, freshUser.approvalStatus), { replace: true }))
        .catch(() => setLoadError('Your approval is recorded, but we could not refresh your account. Please sign in again.'));
    }
  }, [statusQuery.data?.approvalStatus, refreshProfile, navigate]);

  if (statusQuery.isLoading) return <div className="page-stack"><LoadingState rows={2} label="Checking registration status" /></div>;
  if (statusQuery.isError) return <div className="page-stack"><ErrorState title="Could not check status" message={getApiErrorMessage(statusQuery.error, 'Check your connection and try again.')} onRetry={() => statusQuery.refetch()} /></div>;

  const status = statusQuery.data?.approvalStatus || user?.approvalStatus || 'pending';
  const copy = STATUS_COPY[status] || STATUS_COPY.pending;
  const student = statusQuery.data?.registrationStudentId;
  return (
    <div className="page-stack" style={{ maxWidth: 760, margin: '48px auto', padding: '0 16px' }}>
      <Card style={{ padding: 'clamp(24px, 5vw, 44px)' }}>
        <div style={{ width: 52, height: 52, borderRadius: 16, display: 'grid', placeItems: 'center', color: 'var(--primary-ink)', background: 'var(--primary-surface)', marginBottom: 20 }}>
          {status === 'pending' ? <Clock3 size={23} aria-hidden="true" /> : <ShieldCheck size={23} aria-hidden="true" />}
        </div>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          <h1 className="font-display" style={{ margin: 0 }}>{copy.title}</h1>
          <Badge status={status} />
        </div>
        <p style={{ color: 'var(--text-secondary)', lineHeight: 1.6, maxWidth: 580 }}>{copy.detail}</p>
        {student ? <p style={{ color: 'var(--text-muted)', fontSize: 'var(--text-label)' }}>Student record: <strong>{student.fullName}</strong> · ID {student.studentCode}</p> : null}
        {statusQuery.data?.latestNotice ? (
          <div role="status" style={{ padding: 14, borderRadius: 12, background: 'var(--bg-low)', margin: '20px 0' }}>
            <strong>{statusQuery.data.latestNotice.title}</strong>
            <p style={{ margin: '5px 0 0', color: 'var(--text-secondary)' }}>{statusQuery.data.latestNotice.message}</p>
          </div>
        ) : null}
        {loadError ? <ErrorState title="Refresh needed" message={loadError} /> : null}
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 24 }}>
          <Button variant="secondary" onClick={() => statusQuery.refetch()}>Check again</Button>
          <Button variant="ghost" onClick={async () => { await logout(); navigate('/login', { replace: true }); }}>Sign out ({user?.name})</Button>
        </div>
      </Card>
    </div>
  );
}

export function AccountApprovalsPage() {
  const queryClient = useQueryClient();
  const [actionError, setActionError] = useState('');
  const [actionSuccess, setActionSuccess] = useState('');
  const [statusFilter, setStatusFilter] = useState('pending');
  const approvalsQuery = useQuery({
    queryKey: ['account-approvals', statusFilter],
    queryFn: async () => (await api.get('/users/approvals', { params: { status: statusFilter } })).data.data,
    refetchInterval: 30000
  });
  const reviewMutation = useMutation({
    mutationFn: async ({ id, status }) => (await api.patch(`/users/${id}/approval`, { status })).data.data,
    onMutate: () => { setActionError(''); setActionSuccess(''); },
    onSuccess: async (result) => {
      setActionError('');
      setActionSuccess(result ? `Account status updated to ${result.approvalStatus}.` : 'Account status updated.');
      await queryClient.invalidateQueries({ queryKey: ['account-approvals'] });
      await queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
    onError: (error) => setActionError(getApiErrorMessage(error, 'Could not update the request.'))
  });

  if (approvalsQuery.isLoading) return <div className="page-stack"><LoadingState rows={3} label="Loading registration requests" /></div>;
  if (approvalsQuery.isError) return <div className="page-stack"><ErrorState title="Could not load requests" message={getApiErrorMessage(approvalsQuery.error)} onRetry={() => approvalsQuery.refetch()} /></div>;

  const requests = approvalsQuery.data || [];
  return (
    <div className="page-stack">
      <header className="page-header">
        <div>
          <p className="eyebrow">New account requests</p>
          <h1 className="font-display">Approve accounts</h1>
          <p>Check the student ID and mobile number saved by the school before giving access.</p>
        </div>
        <Badge status={statusFilter}>{requests.length} {statusFilter}</Badge>
      </header>
      {actionError ? <ErrorState title="Review not saved" message={actionError} /> : null}
      <SuccessBanner message={actionSuccess} onDismiss={() => setActionSuccess('')} />
      <div role="group" aria-label="Filter account requests" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {['pending', 'approved', 'rejected', 'suspended'].map((status) => (
          <Button key={status} size="sm" variant={statusFilter === status ? 'primary' : 'secondary'} aria-pressed={statusFilter === status} onClick={() => setStatusFilter(status)}>
            {status[0].toUpperCase() + status.slice(1)}
          </Button>
        ))}
      </div>
      {requests.length === 0 ? (
        <EmptyState title={`No ${statusFilter} accounts`} description={statusFilter === 'pending' ? 'New requests will appear here. The student ID and mobile must match the school record.' : `There are no ${statusFilter} accounts right now.`} />
      ) : requests.map((request) => {
        const student = request.registrationStudentId || {};
        const busy = reviewMutation.isPending && reviewMutation.variables?.id === request._id;
        return (
          <Card key={request._id} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', gap: 20, alignItems: 'center' }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <h2 className="font-display" style={{ margin: 0, fontSize: 'var(--text-card-title)' }}>{request.name}</h2>
                <Badge status={request.approvalStatus} />
              </div>
              <p style={{ margin: '8px 0', color: 'var(--text-secondary)' }}>{request.accountType === 'college_student' ? 'College student' : 'Parent / guardian'} · {request.relationshipToStudent || 'Relationship not provided'}</p>
              <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 'var(--text-label)' }}>
                <span>Login email: {request.email}</span><span>Guardian mobile: {request.phone || 'not provided'}</span>
              </div>
              <div style={{ marginTop: 14, padding: 12, borderRadius: 10, background: 'var(--bg-low)' }}>
                <strong>{student.fullName || 'Student record not found'}</strong>
                <span style={{ color: 'var(--text-secondary)' }}> · ID {student.studentCode || request.registrationStudentCode} · {student.grade || 'Class not set'}</span>
                <div style={{ marginTop: 4, color: 'var(--text-muted)', fontSize: 'var(--text-caption)' }}>
                  Registered guardian mobile: {student.guardianMobile || student.emergencyContact?.phone || 'not available'}
                  {' · '}{request.consentAt ? `Consent received ${new Date(request.consentAt).toLocaleDateString('en-IN')}` : 'Consent record not available'}
                </div>
              </div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 145 }}>
              {request.approvalStatus === 'pending' ? <>
                <Button size="sm" loading={busy && reviewMutation.variables.status === 'approved'} disabled={reviewMutation.isPending} onClick={() => reviewMutation.mutate({ id: request._id, status: 'approved' })}><Check size={15} /> Approve</Button>
                <Button size="sm" variant="secondary" loading={busy && reviewMutation.variables.status === 'rejected'} disabled={reviewMutation.isPending} onClick={() => reviewMutation.mutate({ id: request._id, status: 'rejected' })}><X size={15} /> Reject</Button>
              </> : null}
              {request.approvalStatus === 'approved' ? <Button size="sm" variant="secondary" disabled={reviewMutation.isPending} onClick={() => reviewMutation.mutate({ id: request._id, status: 'suspended' })}>Suspend access</Button> : null}
              {request.approvalStatus === 'suspended' ? <Button size="sm" disabled={reviewMutation.isPending} onClick={() => reviewMutation.mutate({ id: request._id, status: 'approved' })}><Check size={15} /> Reinstate</Button> : null}
              {request.approvalStatus === 'rejected' ? <Button size="sm" variant="secondary" disabled={reviewMutation.isPending} onClick={() => reviewMutation.mutate({ id: request._id, status: 'pending' })}>Reopen review</Button> : null}
            </div>
          </Card>
        );
      })}
    </div>
  );
}
