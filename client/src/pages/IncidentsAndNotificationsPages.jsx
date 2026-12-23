import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  Bell,
  BellRing,
  Bus,
  CheckCheck,
  CheckCircle2,
  MapPin,
  Plus,
  Search,
  ShieldAlert,
  UserCheck
} from 'lucide-react';
import { useRef, useState } from 'react';
import { API_ORIGIN, api, extractApiFieldErrors, getApiErrorMessage } from '../api/client.js';
import { Badge } from '../components/Badge.jsx';
import { Button } from '../components/Button.jsx';
import { Card, StatCard } from '../components/Card.jsx';
import { Input, Select, Textarea } from '../components/FormFields.jsx';
import { Modal } from '../components/Modal.jsx';
import { Pagination } from '../components/Pagination.jsx';
import { EmptyState, ErrorState, LoadingState, SuccessBanner } from '../components/StateBlocks.jsx';
import { useAuth } from '../context/AuthContext.jsx';

const INCIDENT_STATUS_TABS = [
  { value: '', label: 'All Incidents' },
  { value: 'open', label: 'Open' },
  { value: 'investigating', label: 'Investigating' },
  { value: 'resolved', label: 'Resolved' }
];

export function IncidentsPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const canResolve = ['manager', 'admin'].includes(user?.role);

  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState('');
  const [severityFilter, setSeverityFilter] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [resolveTarget, setResolveTarget] = useState(null);
  const [resolutionForm, setResolutionForm] = useState({ status: 'resolved', resolutionNotes: '' });
  const [attachment, setAttachment] = useState(null);
  const [banner, setBanner] = useState('');
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const errorSummaryRef = useRef(null);
  const [actionError, setActionError] = useState('');

  const [form, setForm] = useState({
    title: '',
    description: '',
    severity: 'medium',
    category: 'safety',
    busId: '',
    locationLabel: ''
  });

  const incidentsQuery = useQuery({
    queryKey: ['incidents', page, statusFilter, severityFilter],
    queryFn: async () => {
      const res = await api.get('/incidents', {
        params: {
          page,
          limit: 10,
          status: statusFilter || undefined,
          severity: severityFilter || undefined
        }
      });
      return res.data;
    }
  });

  const busesQuery = useQuery({
    queryKey: ['buses', 'incident-select'],
    enabled: createOpen,
    queryFn: async () => (await api.get('/buses', { params: { limit: 50 } })).data.data
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      const fd = new FormData();
      Object.entries(form).forEach(([k, v]) => {
        if (v) fd.append(k, v);
      });
      if (attachment) fd.append('attachment', attachment);
      return api.post('/incidents', fd, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
    },
    onSuccess: () => {
      setFieldErrors({});
      queryClient.invalidateQueries({ queryKey: ['incidents'] });
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      setCreateOpen(false);
      setAttachment(null);
      setBanner('Incident report submitted and safety alerts sent.');
    },
    onError: (err) => {
      setFieldErrors(extractApiFieldErrors(err));
      setFormError(getApiErrorMessage(err));
      requestAnimationFrame(() => errorSummaryRef.current?.focus());
    }
  });

  const statusMutation = useMutation({
    mutationFn: () =>
      api.patch(`/incidents/${resolveTarget._id}/status`, resolutionForm),
    onSuccess: () => {
      setActionError('');
      queryClient.invalidateQueries({ queryKey: ['incidents'] });
      setResolveTarget(null);
      setBanner('Incident status updated.');
    },
    onError: (err) => setActionError(getApiErrorMessage(err, 'Unable to update incident status'))
  });

  const incidents = incidentsQuery.data?.data || [];
  const totalIncidents = incidentsQuery.data?.meta?.total ?? incidents.length;
  const openCount = incidents.filter((i) => i.status === 'open').length;
  const investigatingCount = incidents.filter((i) => i.status === 'investigating').length;
  const resolvedCount = incidents.filter((i) => i.status === 'resolved').length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <p className="page-eyebrow">
            <span className={`status-dot ${openCount > 0 ? 'status-dot-red' : 'status-dot-green'}`} aria-hidden="true" />
            Safety &amp; Dispatch
          </p>
          <h1 className="page-title">Incident Reports</h1>
          <p className="page-subtitle">
            Report emergencies, bus delays, and problems. School staff can follow each report until it is fixed.
          </p>
        </div>
        <Button
          variant="danger"
          onClick={() => {
            setFormError('');
            setFieldErrors({});
            setAttachment(null);
            setForm({
              title: '',
              description: '',
              severity: 'medium',
              category: 'safety',
              busId: '',
              locationLabel: ''
            });
            setCreateOpen(true);
          }}
        >
          <Plus size={17} />
          <span>Report Incident</span>
        </Button>
      </div>

      <div className="grid-kpi">
        <StatCard
          label="Total Reports"
          value={totalIncidents}
          hint="Logged safety events"
          icon={ShieldAlert}
          iconTone="neutral"
        />
        <StatCard
          label="Open Alerts"
          value={openCount}
          hint={openCount > 0 ? 'Action required' : 'All clear in view'}
          hintTone={openCount > 0 ? 'danger' : undefined}
          dotTone={openCount > 0 ? 'red' : undefined}
          tone={openCount > 0 ? 'coral' : 'default'}
          icon={AlertTriangle}
          iconTone={openCount > 0 ? 'coral' : 'neutral'}
        />
        <StatCard
          label="Investigating"
          value={investigatingCount}
          hint="Under active review"
          dotTone={investigatingCount > 0 ? 'amber' : undefined}
          icon={Search}
          iconTone={investigatingCount > 0 ? 'amber' : 'neutral'}
        />
        <StatCard
          label="Resolved"
          value={resolvedCount}
          hint="Closed safely in view"
          icon={CheckCircle2}
          iconTone="green"
        />
      </div>

      <SuccessBanner message={banner} onDismiss={() => setBanner('')} />
      {actionError ? <ErrorState title="Update failed" message={actionError} /> : null}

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
          <div className="segmented-bar" role="group" aria-label="Filter incidents by status">
            {INCIDENT_STATUS_TABS.map((tab) => {
              const active = statusFilter === tab.value;
              return (
                <button
                  key={tab.value || 'all'}
                  type="button"
                  aria-pressed={active}
                  className={`segmented-tab ${active ? 'active' : ''}`}
                  onClick={() => {
                    setStatusFilter(tab.value);
                    setPage(1);
                  }}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
          <div className="filter-select">
            <Select
              aria-label="Filter incidents by severity"
              value={severityFilter}
              onChange={(e) => {
                setSeverityFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All severities</option>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="critical">Critical</option>
            </Select>
          </div>
        </div>
      </Card>

      {incidentsQuery.isLoading ? (
        <LoadingState rows={4} />
      ) : incidentsQuery.isError ? (
        <ErrorState message={getApiErrorMessage(incidentsQuery.error)} onRetry={() => incidentsQuery.refetch()} />
      ) : incidents.length === 0 ? (
        <EmptyState title="No safety reports" description="There are no bus or route problems to show right now." />
      ) : (
        <>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {incidents.map((inc, idx) => {
              const cardTone =
                inc.status !== 'resolved' && ['critical', 'high'].includes(inc.severity)
                  ? 'coral'
                  : inc.status === 'investigating'
                    ? 'amber'
                    : 'default';

              return (
                <motion.div
                  key={inc._id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.24, delay: Math.min(idx * 0.03, 0.2), ease: [0.22, 1, 0.36, 1] }}
                >
                  <Card tone={cardTone} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'flex-start',
                        flexWrap: 'wrap',
                        gap: 12
                      }}
                    >
                      <div style={{ minWidth: 0, flex: '1 1 280px' }}>
                        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 8, flexWrap: 'wrap' }}>
                          <Badge status={inc.severity} />
                          <Badge status={inc.status} />
                          <Badge tone="tint">{inc.category}</Badge>
                          {inc.createdAt ? (
                            <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                              {new Date(inc.createdAt).toLocaleString('en-IN')}
                            </span>
                          ) : null}
                        </div>
                        <h3 className="font-display" style={{ margin: 0, fontSize: '1.18rem', fontWeight: 500, color: 'var(--text-primary)' }}>
                          {inc.title}
                        </h3>
                      </div>
                      {canResolve ? (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            setResolveTarget(inc);
                            setResolutionForm({
                              status: inc.status === 'open' ? 'investigating' : 'resolved',
                              resolutionNotes: inc.resolutionNotes || ''
                            });
                          }}
                        >
                          Update Status
                        </Button>
                      ) : null}
                    </div>

                    <p style={{ margin: 0, color: 'var(--text-primary)', lineHeight: 1.55 }}>
                      {inc.description}
                    </p>

                    {inc.attachmentUrl ? (
                      <div>
                        <img
                          src={`${API_ORIGIN}${inc.attachmentUrl}`}
                          alt="Incident attachment"
                          style={{
                            maxWidth: 280,
                            borderRadius: 12,
                            border: 'var(--border-hairline)',
                            display: 'block'
                          }}
                        />
                      </div>
                    ) : null}

                    {inc.resolutionNotes ? (
                      <div
                        style={{
                          padding: '10px 14px',
                          borderRadius: 12,
                          backgroundColor: 'var(--emerald-surface)',
                          border: '1px solid var(--emerald-border)',
                          color: 'var(--emerald-ink)',
                          fontSize: '0.84rem',
                          display: 'flex',
                          alignItems: 'flex-start',
                          gap: 8
                        }}
                      >
                        <CheckCircle2 size={15} style={{ marginTop: 2, flexShrink: 0 }} />
                        <span>
                          <strong>Resolution note:</strong> {inc.resolutionNotes}
                        </span>
                      </div>
                    ) : null}

                    <div
                      style={{
                        paddingTop: 12,
                        borderTop: 'var(--border-hairline)',
                        fontSize: '0.8rem',
                        color: 'var(--text-secondary)',
                        display: 'flex',
                        gap: 10,
                        flexWrap: 'wrap',
                        alignItems: 'center'
                      }}
                    >
                      <span className="badge badge-soft">
                        <UserCheck size={12} />
                        {inc.reportedBy?.name || 'User'} ({inc.reportedBy?.role || 'staff'})
                      </span>
                      {inc.busId ? (
                        <span className="badge badge-tint">
                          <Bus size={12} />
                          {inc.busId.busNumber}
                        </span>
                      ) : null}
                      {inc.locationLabel ? (
                        <span className="badge badge-tint">
                          <MapPin size={12} />
                          {inc.locationLabel}
                        </span>
                      ) : null}
                    </div>
                  </Card>
                </motion.div>
              );
            })}
          </div>
          <Pagination meta={incidentsQuery.data.meta} onPageChange={setPage} />
        </>
      )}

      <Modal isOpen={createOpen} title="Report Safety Incident" onClose={() => setCreateOpen(false)}>
        {formError ? <ErrorState summaryRef={errorSummaryRef} title="Check incident details" message={formError} /> : null}
        {busesQuery.isError ? (
          <ErrorState
            title="Bus list could not be loaded"
            message={`${getApiErrorMessage(busesQuery.error)} You can still submit this report without linking a bus.`}
            onRetry={() => busesQuery.refetch()}
          />
        ) : null}
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            setFormError('');
            const nextErrors = {};
            if (form.title.trim().length < 3) nextErrors.title = 'Enter a short summary (at least 3 characters).';
            if (form.description.trim().length < 5) nextErrors.description = 'Describe what happened (at least 5 characters).';
            setFieldErrors(nextErrors);
            if (Object.keys(nextErrors).length > 0) {
              setFormError('Please fix the highlighted fields.');
              requestAnimationFrame(() => errorSummaryRef.current?.focus());
              return;
            }
            createMutation.mutate();
          }}
          style={{ display: 'flex', flexDirection: 'column', gap: 16, marginTop: formError ? 16 : 0 }}
        >
          <Input
            label="Title"
            required
            placeholder="Brief incident summary"
            error={fieldErrors.title}
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
          />
          <div className="grid-2">
            <Select
              label="Severity"
              value={form.severity}
              onChange={(e) => setForm({ ...form, severity: e.target.value })}
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="critical">Critical</option>
            </Select>
            <Select
              label="Category"
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
            >
              <option value="safety">Safety</option>
              <option value="delay">Delay</option>
              <option value="traffic">Traffic</option>
              <option value="mechanical">Mechanical</option>
              <option value="medical">Medical</option>
              <option value="other">Other</option>
            </Select>
          </div>
          <div className="grid-2">
            <Select
              label="Related Bus (optional)"
              value={form.busId}
              onChange={(e) => setForm({ ...form, busId: e.target.value })}
            >
              <option value="">None</option>
              {(busesQuery.data || []).map((b) => (
                <option key={b._id} value={b._id}>
                  {b.busNumber}
                </option>
              ))}
            </Select>
            <Input
              label="Location (optional)"
              placeholder="Intersection or stop name"
              value={form.locationLabel}
              onChange={(e) => setForm({ ...form, locationLabel: e.target.value })}
            />
          </div>
          <Textarea
            label="Description"
            required
            rows={3}
            error={fieldErrors.description}
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />
          <div className="field-group">
            <label className="field-label" htmlFor="inc-file">
              Photo Attachment (optional, max 2MB)
            </label>
            <input
              id="inc-file"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="field-control"
              onChange={(e) => setAttachment(e.target.files?.[0] || null)}
            />
            {attachment ? (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 4, fontSize: '0.825rem' }}>
                <span>Selected: {attachment.name}</span>
                <Button variant="ghost" size="sm" onClick={() => setAttachment(null)}>
                  Clear file
                </Button>
              </div>
            ) : null}
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12 }}>
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="danger" loading={createMutation.isPending}>
              Submit Report
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={Boolean(resolveTarget)}
        title="Update Incident Status"
        onClose={() => setResolveTarget(null)}
      >
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            statusMutation.mutate();
          }}
          style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
        >
          <Select
            label="Status"
            value={resolutionForm.status}
            onChange={(e) => setResolutionForm({ ...resolutionForm, status: e.target.value })}
          >
            <option value="open">Open</option>
            <option value="investigating">Investigating</option>
            <option value="resolved">Resolved</option>
          </Select>
          <Textarea
            label="Resolution Notes"
            rows={3}
            value={resolutionForm.resolutionNotes}
            onChange={(e) => setResolutionForm({ ...resolutionForm, resolutionNotes: e.target.value })}
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12 }}>
            <Button variant="ghost" onClick={() => setResolveTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" loading={statusMutation.isPending}>
              Save Status
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function NotificationsPage() {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [confirmReadAllOpen, setConfirmReadAllOpen] = useState(false);
  const [actionError, setActionError] = useState('');

  const notifQuery = useQuery({
    queryKey: ['notifications', page, unreadOnly],
    queryFn: async () => {
      const res = await api.get('/notifications', {
        params: { page, limit: 12, isRead: unreadOnly ? 'false' : undefined }
      });
      return res.data;
    },
    refetchInterval: 10000
  });

  const markOneMutation = useMutation({
    mutationFn: (id) => api.patch(`/notifications/${id}/read`),
    onSuccess: () => {
      setActionError('');
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
    onError: (err) => setActionError(getApiErrorMessage(err, 'Failed to mark notification read'))
  });

  const markAllMutation = useMutation({
    mutationFn: () => api.post('/notifications/read-all'),
    onSuccess: () => {
      setActionError('');
      setConfirmReadAllOpen(false);
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
    onError: (err) => {
      setConfirmReadAllOpen(false);
      setActionError(getApiErrorMessage(err, 'Failed to mark all notifications read'));
    }
  });

  const notifications = notifQuery.data?.data || [];
  const meta = notifQuery.data?.meta;
  const totalNotifications = meta?.totalAll ?? meta?.total ?? notifications.length;
  const unreadCount = meta?.unreadCount ?? notifications.filter((n) => !n.isRead).length;
  const readCount = Math.max(0, totalNotifications - unreadCount);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <p className="page-eyebrow">
            <span className={`status-dot ${unreadCount > 0 ? 'status-dot-red' : 'status-dot-green'}`} aria-hidden="true" />
            Inbox
          </p>
          <h1 className="page-title">Notifications</h1>
          <p className="page-subtitle">
            Trip starts, approaching stops, delays, student check-ins, and safety alerts.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <div className="segmented-bar" role="group" aria-label="Notification filter">
            <button
              type="button"
              aria-pressed={!unreadOnly}
              className={`segmented-tab ${!unreadOnly ? 'active' : ''}`}
              onClick={() => {
                setUnreadOnly(false);
                setPage(1);
              }}
            >
              All Alerts
            </button>
            <button
              type="button"
              aria-pressed={unreadOnly}
              className={`segmented-tab ${unreadOnly ? 'active' : ''}`}
              onClick={() => {
                setUnreadOnly(true);
                setPage(1);
              }}
            >
              Unread Only
            </button>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setConfirmReadAllOpen(true)}
            loading={markAllMutation.isPending}
          >
            <CheckCheck size={16} /> Mark all read
          </Button>
        </div>
      </div>

      <div className="grid-kpi-3">
        <StatCard
          label="Total Alerts"
          value={totalNotifications}
          hint="In your notification feed"
          icon={Bell}
          iconTone="neutral"
        />
        <StatCard
          label="Unread Alerts"
          value={unreadCount}
          hint={unreadCount > 0 ? 'Needs acknowledgment' : 'Inbox clear'}
          hintTone={unreadCount > 0 ? 'danger' : 'green'}
          dotTone={unreadCount > 0 ? 'red' : undefined}
          tone={unreadCount > 0 ? 'coral' : 'default'}
          icon={BellRing}
          iconTone={unreadCount > 0 ? 'coral' : 'neutral'}
        />
        <StatCard
          label="Read Alerts"
          value={readCount}
          hint="Acknowledged alerts"
          icon={CheckCheck}
          iconTone="green"
        />
      </div>

      {actionError ? <ErrorState title="Notification error" message={actionError} /> : null}

      {notifQuery.isLoading ? (
        <LoadingState rows={4} />
      ) : notifQuery.isError ? (
        <ErrorState message={getApiErrorMessage(notifQuery.error)} onRetry={() => notifQuery.refetch()} />
      ) : notifications.length === 0 ? (
        <EmptyState title="No notifications" description="You are all caught up." />
      ) : (
        <>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {notifications.map((n, idx) => (
              <motion.div
                key={n._id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2, delay: Math.min(idx * 0.025, 0.2), ease: [0.22, 1, 0.36, 1] }}
              >
                <Card
                  tone={n.isRead ? 'default' : 'tint'}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 14,
                    padding: 16,
                    borderColor: n.isRead ? undefined : 'var(--primary-border)'
                  }}
                >
                  <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start', flex: '1 1 300px' }}>
                    <span
                      aria-hidden="true"
                      style={{
                        width: 38,
                        height: 38,
                        borderRadius: 12,
                        backgroundColor: n.isRead ? 'var(--bg-low)' : 'var(--primary-fixed)',
                        border: n.isRead ? 'var(--border-hairline)' : '1px solid var(--primary-border)',
                        color: n.isRead ? 'var(--text-muted)' : 'var(--primary)',
                        display: 'grid',
                        placeItems: 'center',
                        flexShrink: 0,
                        marginTop: 2
                      }}
                    >
                      {n.isRead ? <Bell size={16} /> : <BellRing size={16} />}
                    </span>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        {!n.isRead ? <span className="status-dot status-dot-red" aria-hidden="true" /> : null}
                        <span className="font-display" style={{ fontWeight: 500, fontSize: '1rem', color: 'var(--text-primary)' }}>
                          {n.title}
                        </span>
                      </div>
                      <div
                        style={{
                          fontSize: '0.88rem',
                          color: n.isRead ? 'var(--text-secondary)' : 'var(--text-primary)',
                          marginTop: 4,
                          lineHeight: 1.5
                        }}
                      >
                        {n.message}
                      </div>
                      <div className="mono" style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: 6 }}>
                        {new Date(n.createdAt).toLocaleString('en-IN')}
                      </div>
                    </div>
                  </div>
                  {!n.isRead ? (
                    <Button variant="primary" size="sm" onClick={() => markOneMutation.mutate(n._id)}>
                      Mark read
                    </Button>
                  ) : (
                    <Badge tone="tint">Read</Badge>
                  )}
                </Card>
              </motion.div>
            ))}
          </div>
          <Pagination meta={notifQuery.data.meta} onPageChange={setPage} />
        </>
      )}

      <Modal
        isOpen={confirmReadAllOpen}
        title="Mark all notifications as read?"
        subtitle="All unread alerts in your inbox will be marked as read."
        onClose={() => setConfirmReadAllOpen(false)}
      >
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12 }}>
          <Button variant="ghost" onClick={() => setConfirmReadAllOpen(false)}>
            Cancel
          </Button>
          <Button variant="primary" loading={markAllMutation.isPending} onClick={() => markAllMutation.mutate()}>
            Mark All Read
          </Button>
        </div>
      </Modal>
    </div>
  );
}
