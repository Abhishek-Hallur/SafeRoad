import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  Edit3,
  GraduationCap,
  MapPin,
  Phone,
  Plus,
  Route as RouteIcon,
  Search,
  Trash2
} from 'lucide-react';
import { lazy, Suspense, useRef, useState } from 'react';
import { api, extractApiFieldErrors, getApiErrorMessage } from '../api/client.js';
import { Badge } from '../components/Badge.jsx';
import { Button } from '../components/Button.jsx';
import { Card, StatCard } from '../components/Card.jsx';
import { Input, Select } from '../components/FormFields.jsx';
import { Modal } from '../components/Modal.jsx';
import { Pagination } from '../components/Pagination.jsx';
import { EmptyState, ErrorState, LoadingState, SuccessBanner } from '../components/StateBlocks.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useDebounce } from '../hooks/useDebounce.js';

const StudentLocationPicker = lazy(() => import('../components/StudentLocationPicker.jsx').then((module) => ({ default: module.StudentLocationPicker })));

const EMPTY_FORM = {
  fullName: '',
  studentCode: '',
  studentEmail: '',
  guardianMobile: '',
  grade: '',
  parentId: '',
  routeId: '',
  pickupStopId: '',
  dropoffStopId: '',
  pickupLocation: null,
  dropoffLocation: null,
  emergencyContact: { name: '', phone: '', relation: '' }
};

function getInitials(name) {
  if (!name) return '?';
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');
}

function distanceMeters(a, b) {
  const rad = (degrees) => (degrees * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function StudentsPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [routeFilter, setRouteFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [transportSetupOpen, setTransportSetupOpen] = useState(false);
  const [parentLinkOpen, setParentLinkOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const errorSummaryRef = useRef(null);
  const [actionError, setActionError] = useState('');
  const [banner, setBanner] = useState('');
  const debouncedSearch = useDebounce(search, 300);

  const studentsQuery = useQuery({
    queryKey: ['students', page, debouncedSearch, routeFilter],
    queryFn: async () => {
      const res = await api.get('/students', {
        params: {
          page,
          limit: 10,
          search: debouncedSearch || undefined,
          routeId: routeFilter || undefined
        }
      });
      return res.data;
    }
  });

  const parentsQuery = useQuery({
    queryKey: ['users', 'parents-select'],
    queryFn: async () => (await api.get('/users', { params: { role: 'parent', approvalStatus: 'approved', limit: 50 } })).data.data,
    enabled: modalOpen && parentLinkOpen
  });

  const routesQuery = useQuery({
    queryKey: ['routes', 'students-select'],
    queryFn: async () => (await api.get('/routes', { params: { limit: 50 } })).data.data
  });

  const busesQuery = useQuery({
    queryKey: ['buses', 'student-suggestion'],
    queryFn: async () => (await api.get('/buses', { params: { limit: 50 } })).data.data,
    enabled: modalOpen && transportSetupOpen && Boolean(form.pickupLocation)
  });

  const saveMutation = useMutation({
    mutationFn: (payload) =>
      editing ? api.patch(`/students/${editing._id}`, payload) : api.post('/students', payload),
    onSuccess: (response) => {
      setFieldErrors({});
      queryClient.invalidateQueries({ queryKey: ['students'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'alerts'] });
      setModalOpen(false);
      const savedStudent = response?.data?.data;
      setBanner(editing ? 'Student updated.' : `Student enrolled. Student ID: ${savedStudent?.studentCode || 'see the roster'}`);
    },
    onError: (err) => {
      setFieldErrors(extractApiFieldErrors(err));
      setFormError(getApiErrorMessage(err));
      requestAnimationFrame(() => errorSummaryRef.current?.focus());
    }
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => api.delete(`/students/${id}`),
    onSuccess: () => {
      setActionError('');
      setDeleteTarget(null);
      queryClient.invalidateQueries({ queryKey: ['students'] });
      setBanner('Student removed from roster.');
    },
    onError: (err) => {
      setDeleteTarget(null);
      setActionError(getApiErrorMessage(err, 'Could not remove student'));
    }
  });

  const selectedRoute = (routesQuery.data || []).find((r) => r._id === form.routeId);
  const availableStops = [...(selectedRoute?.stops || [])].sort((a, b) => a.order - b.order);

  function openCreate() {
    setEditing(null);
    setFormError('');
    setFieldErrors({});
    setForm(EMPTY_FORM);
    setTransportSetupOpen(false);
    setParentLinkOpen(false);
    setModalOpen(true);
  }

  function openEdit(student) {
    setEditing(student);
    setFormError('');
    setFieldErrors({});
    setForm({
      fullName: student.fullName,
      studentCode: student.studentCode,
      studentEmail: student.studentEmail || '',
      guardianMobile: student.guardianMobile || student.emergencyContact?.phone || '',
      grade: student.grade || '',
      parentId: student.parentId?._id || '',
      routeId: student.routeId?._id || '',
      pickupStopId: student.pickupStopId || '',
      dropoffStopId: student.dropoffStopId || '',
      pickupLocation: student.pickupLocation || null,
      dropoffLocation: student.dropoffLocation || null,
      emergencyContact: student.emergencyContact || { name: '', phone: '', relation: '' }
    });
    setTransportSetupOpen(Boolean(student.routeId || student.pickupLocation || student.dropoffLocation));
    setParentLinkOpen(Boolean(student.parentId));
    setModalOpen(true);
  }

  const students = studentsQuery.data?.data || [];
  const totalStudents = studentsQuery.data?.meta?.total ?? students.length;
  const assignedCount = students.filter((s) => Boolean(s.routeId)).length;
  const unassignedCount = students.length - assignedCount;
  const activeRouteCount = (routesQuery.data || []).length;
  const nearestRoute = form.pickupLocation && routesQuery.data?.length
    ? routesQuery.data
        .filter((route) => route.isActive !== false && route.stops?.length)
        .map((route) => ({
          route,
          distance: Math.min(...route.stops.map((stop) => distanceMeters(form.pickupLocation, stop)))
        }))
        .sort((a, b) => a.distance - b.distance)[0]
    : null;
  const suggestedBus = nearestRoute && !busesQuery.isError
    ? (busesQuery.data || []).find((bus) => String(bus.assignedRouteId?._id || bus.assignedRouteId) === String(nearestRoute.route._id))
    : null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <p className="page-eyebrow">
            <span className="status-dot status-dot-green" aria-hidden="true" />
            Student Roster
          </p>
          <h1 className="page-title">Student Management</h1>
          <p className="page-subtitle">
            Link students to parent accounts, bus routes, and pickup stops.
          </p>
        </div>
        <Button onClick={openCreate}>
          <Plus size={17} />
          <span>Add Student</span>
        </Button>
      </div>

      <div className="grid-kpi">
        <StatCard
          label="Enrolled Students"
          value={totalStudents}
          hint="Total roster count"
          icon={GraduationCap}
          iconTone="green"
        />
        <StatCard
          label="Route Assigned"
          value={assignedCount}
          hint={students.length > 0 ? `${Math.round((assignedCount / students.length) * 100)}% linked in view` : 'Assigned in view'}
          dotTone={assignedCount > 0 ? 'green' : 'muted'}
          icon={RouteIcon}
          iconTone="green"
        />
        <StatCard
          label="Unassigned"
          value={unassignedCount}
          hint={unassignedCount > 0 ? 'Needs route link' : 'All linked in view'}
          hintTone={unassignedCount > 0 ? 'amber' : undefined}
          dotTone={unassignedCount > 0 ? 'amber' : undefined}
          tone={unassignedCount > 0 ? 'amber' : 'default'}
          icon={AlertCircle}
          iconTone={unassignedCount > 0 ? 'amber' : 'neutral'}
        />
        <StatCard
          label="Active Corridors"
          value={activeRouteCount}
          hint="Available bus routes"
          icon={MapPin}
          iconTone="coral"
        />
      </div>

      <SuccessBanner message={banner} onDismiss={() => setBanner('')} />
      {actionError ? <ErrorState title="Roster action failed" message={actionError} /> : null}

      <Card style={{ padding: 14 }}>
        <div className="filter-toolbar">
          <div className="filter-search">
            <Input
              aria-label="Search students"
              leadingIcon={Search}
              placeholder="Type name, student ID, or class"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </div>
          <div className="filter-select">
            <Select
              aria-label="Filter students by route"
              value={routeFilter}
              onChange={(e) => {
                setRouteFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All routes</option>
              {(routesQuery.data || []).map((r) => (
                <option key={r._id} value={r._id}>
                  {r.code} — {r.name}
                </option>
              ))}
            </Select>
          </div>
        </div>
      </Card>

      {studentsQuery.isLoading ? (
        <LoadingState rows={4} />
      ) : studentsQuery.isError ? (
        <ErrorState message={getApiErrorMessage(studentsQuery.error)} onRetry={() => studentsQuery.refetch()} />
      ) : students.length === 0 ? (
        <EmptyState
          title="No students enrolled yet"
          description="Enroll a student to link them with a parent account, route, and pickup/drop-off stops."
          action={
            <Button onClick={openCreate}>
              <Plus size={16} /> Enroll Student
            </Button>
          }
        />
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
                    <th>Student</th>
                    <th>Grade</th>
                    <th>Parent / Guardian</th>
                    <th>Assigned Route</th>
                    <th>Emergency Contact</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {students.map((st) => (
                    <tr key={st._id}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
                          <span
                            aria-hidden="true"
                            style={{
                              width: 36,
                              height: 36,
                              borderRadius: 11,
                              backgroundColor: st.routeId ? 'var(--emerald-surface)' : 'var(--amber-surface)',
                              border: st.routeId ? '1px solid var(--emerald-border)' : '1px solid var(--amber-border)',
                              color: st.routeId ? 'var(--emerald-ink)' : 'var(--amber-ink)',
                              fontWeight: 500,
                              fontSize: '0.78rem',
                              display: 'grid',
                              placeItems: 'center',
                              flexShrink: 0
                            }}
                          >
                            {getInitials(st.fullName)}
                          </span>
                          <div>
                            <div style={{ fontWeight: 500, color: 'var(--text-primary)' }}>{st.fullName}</div>
                            <span className="badge badge-soft" style={{ marginTop: 2, fontSize: '0.68rem', padding: '1px 7px' }}>
                              {st.studentCode}
                            </span>
                            {st.studentEmail ? (
                              <div style={{ marginTop: 3, fontSize: '0.76rem', color: 'var(--text-muted)' }}>{st.studentEmail}</div>
                            ) : null}
                          </div>
                        </div>
                      </td>
                      <td>
                        <Badge tone="tint">{st.grade}</Badge>
                      </td>
                      <td>
                        <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                          {st.parentId?.name || '—'}
                        </div>
                        {st.parentId?.email ? (
                          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                            {st.parentId.email}
                          </div>
                        ) : null}
                      </td>
                      <td>
                        {st.routeId ? (
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <span className="badge badge-green">{st.routeId.code}</span>
                            <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                              {st.routeId.name}
                            </span>
                          </div>
                        ) : (
                          <Badge tone="amber">Unassigned</Badge>
                        )}
                      </td>
                      <td>
                        <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                          {st.emergencyContact?.name || '—'}
                        </div>
                        <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: 5, marginTop: 2 }}>
                          <Phone size={11} style={{ color: 'var(--primary)' }} />
                          <span className="mono">{st.emergencyContact?.phone}</span>
                          {st.emergencyContact?.relation ? (
                            <span style={{ color: 'var(--text-muted)' }}>({st.emergencyContact.relation})</span>
                          ) : null}
                        </div>
                      </td>
                      <td>
                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                          <Button variant="ghost" size="sm" onClick={() => openEdit(st)}>
                            <Edit3 size={14} /> Edit
                          </Button>
                          {user?.role === 'admin' ? (
                            <Button
                              variant="danger"
                              size="sm"
                              aria-label={`Remove student ${st.fullName}`}
                              onClick={() => setDeleteTarget(st)}
                            >
                              <Trash2 size={14} />
                            </Button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
          <Pagination meta={studentsQuery.data.meta} onPageChange={setPage} />
        </motion.div>
      )}

      <Modal
        isOpen={modalOpen}
        title={editing ? `Edit ${editing.fullName}` : 'Enroll Student'}
        subtitle="Add the student and guardian details first. Set up transport when you are ready."
        onClose={() => setModalOpen(false)}
      >
        {formError ? <ErrorState summaryRef={errorSummaryRef} title="Check student details" message={formError} /> : null}
        {(parentLinkOpen && parentsQuery.isError) || routesQuery.isError ? (
          <ErrorState
            title={routesQuery.isError ? 'Route options could not be loaded' : 'Parent accounts could not be loaded'}
            message={getApiErrorMessage(routesQuery.error || parentsQuery.error)}
            onRetry={() => {
              if (routesQuery.isError) routesQuery.refetch();
              if (parentLinkOpen && parentsQuery.isError) parentsQuery.refetch();
            }}
          />
        ) : null}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setFormError('');
            setFieldErrors({});
            const emergencyFields = Object.fromEntries(
              Object.entries(form.emergencyContact).map(([key, value]) => [key, value.trim()])
            );
            const hasEmergencyDetails = Object.values(emergencyFields).some(Boolean);
            saveMutation.mutate({
              ...form,
              studentCode: editing ? form.studentCode : undefined,
              grade: form.grade.trim(),
              emergencyContact: hasEmergencyDetails ? emergencyFields : undefined
            });
          }}
          style={{ display: 'flex', flexDirection: 'column', gap: 16, marginTop: formError ? 16 : 0 }}
        >
          <div className="form-section">
            <h3 className="form-section__title">Student and guardian</h3>
            <p className="form-section__description">Use the student ID and guardian mobile number the family will use when requesting access.</p>
            <Input
              label="Student full name"
              required
              error={fieldErrors.fullName}
              value={form.fullName}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
            />
            <div role="status" className="alert alert-info">
              {editing
                ? <>Student ID: <strong>{editing.studentCode}</strong></>
                : 'SafeRoad will create a unique 10-character Student ID when you save. Share it with the family.'}
            </div>
            <Input
              label="Guardian mobile number"
              required
              type="tel"
              inputMode="tel"
              placeholder="98765 43210"
              error={fieldErrors.guardianMobile}
              value={form.guardianMobile}
              onChange={(e) => setForm({ ...form, guardianMobile: e.target.value })}
            />
            <p style={{ margin: '-8px 0 0', color: 'var(--text-muted)', fontSize: 'var(--text-caption)' }}>The parent should use this same mobile number when requesting access.</p>
            <Input
              label="Student email (optional)"
              type="email"
              placeholder="student@example.com"
              error={fieldErrors.studentEmail}
              value={form.studentEmail}
              onChange={(e) => setForm({ ...form, studentEmail: e.target.value.trim().toLowerCase() })}
            />
            <p style={{ margin: '-8px 0 0', color: 'var(--text-muted)', fontSize: 'var(--text-caption)' }}>Optional. The parent signs in with their own Google account.</p>
          </div>
          <div className="form-section">
            <h3 className="form-section__title">School and safety details</h3>
            <Input
              label="Grade"
              error={fieldErrors.grade}
              value={form.grade}
              onChange={(e) => setForm({ ...form, grade: e.target.value })}
            />
          </div>
          <details open={parentLinkOpen} onToggle={(event) => setParentLinkOpen(event.currentTarget.open)} className="form-section form-section--collapsible">
            <summary><span><strong>Link a parent account (optional)</strong><small>Use this only if the parent already has an account</small></span></summary>
            <div style={{ paddingTop: 16 }}>
              <Select
                label="Parent account"
                error={fieldErrors.parentId}
                value={form.parentId}
                onChange={(e) => setForm({ ...form, parentId: e.target.value })}
              >
                <option value="">No parent linked yet</option>
                {(parentsQuery.data || []).map((p) => (
                  <option key={p._id} value={p._id}>
                    {p.name} ({p.email})
                  </option>
                ))}
              </Select>
              {parentsQuery.isLoading ? <LoadingState rows={1} label="Loading parent accounts" /> : null}
            </div>
          </details>
          {!editing ? (
            <p style={{ margin: '-10px 0 0', color: 'var(--text-muted)', fontSize: 'var(--text-caption)' }}>
              Parents can request access with Google using this student ID and the mobile number saved by the school.
            </p>
          ) : null}
          <details className="form-section form-section--collapsible">
            <summary><span><strong>Emergency contact (optional)</strong><small>Add a separate contact if needed</small></span></summary>
            <p style={{ margin: '12px 0 0', color: 'var(--text-muted)', fontSize: 'var(--text-caption)' }}>Leave all fields blank to skip this section. If you add an emergency contact, complete all three fields.</p>
            <div className="grid-2" style={{ paddingTop: 16 }}>
              <Input
                label="Emergency contact name"
                value={form.emergencyContact.name}
                onChange={(e) => setForm({ ...form, emergencyContact: { ...form.emergencyContact, name: e.target.value } })}
              />
              <Input
                label="Emergency contact mobile"
                type="tel"
                inputMode="tel"
                placeholder="98765 43210"
                error={fieldErrors['emergencyContact.phone']}
                value={form.emergencyContact.phone}
                onChange={(e) => setForm({ ...form, emergencyContact: { ...form.emergencyContact, phone: e.target.value } })}
              />
              <Input
                label="Relationship"
                value={form.emergencyContact.relation}
                onChange={(e) => setForm({ ...form, emergencyContact: { ...form.emergencyContact, relation: e.target.value } })}
              />
            </div>
          </details>
          <details open={transportSetupOpen} onToggle={(event) => setTransportSetupOpen(event.currentTarget.open)} className="form-section form-section--collapsible">
            <summary><span><strong>Transport setup</strong><small>Route, stops, and custom pickup or drop-off points</small></span></summary>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16, paddingTop: 16 }}>
              <Select
                label="Assigned route"
                value={form.routeId}
                onChange={(e) =>
                  setForm({ ...form, routeId: e.target.value, pickupStopId: '', dropoffStopId: '' })
                }
              >
                <option value="">No route assigned</option>
                {(routesQuery.data || []).map((r) => (
                  <option key={r._id} value={r._id}>
                    {r.code} — {r.name}
                  </option>
                ))}
              </Select>

          {availableStops.length > 0 ? (
            <div className="grid-2">
              <Select
                label="Pickup Stop"
                value={form.pickupStopId}
                onChange={(e) => setForm({ ...form, pickupStopId: e.target.value })}
              >
                <option value="">Select stop...</option>
                {availableStops.map((s) => (
                  <option key={s._id} value={s._id}>
                    #{s.order} {s.name}
                  </option>
                ))}
              </Select>
              <Select
                label="Drop-off Stop"
                value={form.dropoffStopId}
                onChange={(e) => setForm({ ...form, dropoffStopId: e.target.value })}
              >
                <option value="">Select stop...</option>
                {availableStops.map((s) => (
                  <option key={s._id} value={s._id}>
                    #{s.order} {s.name}
                  </option>
                ))}
              </Select>
            </div>
              ) : null}

          {nearestRoute ? (
            <div role="status" className="alert alert-info" style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
              <span>
                Nearest route suggestion: <strong>{nearestRoute.route.code} · {nearestRoute.route.name}</strong>
                {' '}({nearestRoute.distance < 1000 ? `${Math.round(nearestRoute.distance)} m` : `${(nearestRoute.distance / 1000).toFixed(1)} km`} from a stop)
                {suggestedBus ? ` · Bus ${suggestedBus.busNumber}` : ''}
              </span>
              {String(form.routeId) !== String(nearestRoute.route._id) ? (
                <Button type="button" size="sm" variant="secondary" onClick={() => setForm({ ...form, routeId: nearestRoute.route._id, pickupStopId: '', dropoffStopId: '' })}>Use suggestion</Button>
              ) : <Badge tone="green">Selected</Badge>}
            </div>
              ) : null}

          {transportSetupOpen ? <Suspense fallback={<LoadingState rows={2} label="Loading map tools" />}><div className="grid-2" style={{ alignItems: 'start' }}>
            <StudentLocationPicker
              label="Pickup location"
              value={form.pickupLocation}
              onChange={(pickupLocation) => setForm((current) => ({ ...current, pickupLocation }))}
            />
            <StudentLocationPicker
              label="Drop-off location"
              value={form.dropoffLocation}
              onChange={(dropoffLocation) => setForm((current) => ({ ...current, dropoffLocation }))}
            />
          </div></Suspense> : null}

          </div>
          </details>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12 }}>
            <Button type="button" variant="ghost" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saveMutation.isPending}>
              {editing ? 'Save Changes' : 'Enroll Student'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={Boolean(deleteTarget)}
        title={`Remove ${deleteTarget?.fullName || 'student'}?`}
        subtitle="This removes the student from their route and parent dashboard. This cannot be undone."
        onClose={() => setDeleteTarget(null)}
      >
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12 }}>
          <Button variant="ghost" onClick={() => setDeleteTarget(null)}>
            Keep Student
          </Button>
          <Button
            variant="danger"
            loading={deleteMutation.isPending}
            onClick={() => deleteMutation.mutate(deleteTarget._id)}
          >
            Remove Student
          </Button>
        </div>
      </Modal>
    </div>
  );
}
