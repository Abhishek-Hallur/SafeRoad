import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Plus, QrCode, Search, Trash2 } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { schoolOptions } from '../api/schoolOptions.js';
import { getInitials } from '../components/ProfileAvatar.jsx';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { api, extractApiFieldErrors, getApiErrorMessage } from '../api/client.js';
import { Badge } from '../components/Badge.jsx';
import { Button } from '../components/Button.jsx';
import { Card } from '../components/Card.jsx';
import { Input, Select } from '../components/FormFields.jsx';
import { Modal } from '../components/Modal.jsx';
import { Pagination } from '../components/Pagination.jsx';
import { EmptyState, ErrorState, LoadingState, SuccessBanner } from '../components/StateBlocks.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useDebounce } from '../hooks/useDebounce.js';

const FleetMap = lazy(() => import('../components/FleetMap.jsx').then(module => ({ default: module.FleetMap })));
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
  const [params, setParams] = useSearchParams();
  const [saved, setSaved] = useState(null);
  const [editOpen, setEditOpen] = useState(false);
  const modalOpen = params.has('add') || editOpen;
  const [transportSetupOpen, setTransportSetupOpen] = useState(false);
  const [parentLinkOpen, setParentLinkOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [qrStudent, setQrStudent] = useState(null);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [form, setForm] = useState(EMPTY_FORM);

  useEffect(() => {
    let active = true;
    setQrDataUrl('');
    if (qrStudent?.studentCode) {
      import('qrcode')
        .then(({ default: QRCode }) =>
          QRCode.toDataURL(`SAFEROAD:STUDENT:${qrStudent.studentCode}`, {
            width: 320,
            margin: 2,
            errorCorrectionLevel: 'M'
          })
        )
        .then((value) => { if (active) setQrDataUrl(value); })
        .catch(() => { if (active) setQrDataUrl(null); });
    }
    return () => { active = false; };
  }, [qrStudent]);

  function printStudentQr() {
    if (!qrDataUrl || !qrStudent) return;
    let frame = document.getElementById('saferoad-student-qr-print');
    if (!frame) {
      frame = document.createElement('iframe');
      frame.id = 'saferoad-student-qr-print';
      Object.assign(frame.style, { position: 'fixed', width: '0', height: '0', border: '0', visibility: 'hidden' });
      document.body.appendChild(frame);
    }
    const esc = (v) => String(v || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const doc = frame.contentWindow.document;
    doc.open();
    doc.write(`<!doctype html><html><head><title>SafeRoad pass ${esc(qrStudent.studentCode)}</title><style>body{font:16px Arial,sans-serif;text-align:center;padding:24px;color:#10222c}img{width:300px;height:300px;image-rendering:pixelated}h1{font-size:26px;margin-bottom:4px}p{color:#465963;margin:4px 0}</style></head><body><h1>${esc(qrStudent.fullName)}</h1><p>${qrStudent.grade ? 'Class ' + esc(qrStudent.grade) + ' · ' : ''}ID ${esc(qrStudent.studentCode)}</p><img src="${qrDataUrl}" alt="Student QR pass"><p>Show this code to your school bus driver.</p></body></html>`);
    doc.close();
    window.setTimeout(() => { frame.contentWindow.focus(); frame.contentWindow.print(); }, 200);
  }
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const errorSummaryRef = useRef(null);
  const [actionError, setActionError] = useState('');
  const [banner, setBanner] = useState('');
  const debouncedSearch = useDebounce(search, 300);

  const studentsQuery = useQuery({
    enabled: !modalOpen,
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
    queryFn: ({ signal }) => schoolOptions('/users', { role: 'parent', approvalStatus: 'approved', view: 'picker' }, signal),
    enabled: modalOpen && parentLinkOpen && !transportSetupOpen
  });

  const routesQuery = useQuery({
    queryKey: ['routes', 'school-options'],
    queryFn: ({ signal }) => schoolOptions('/routes', {}, signal),
    enabled: !modalOpen || transportSetupOpen
  });

  const busesQuery = useQuery({
    queryKey: ['buses', 'school-options'],
    queryFn: ({ signal }) => schoolOptions('/buses', {}, signal),
    enabled: transportSetupOpen
  });

  const saveMutation = useMutation({
    mutationFn: (payload) =>
      editing ? api.patch(`/students/${editing._id}`, payload) : api.post('/students', payload),
    onSuccess: (response) => {
      setFieldErrors({});
      const savedStudent = response.data.data;
      if (transportSetupOpen && routeFilter && routeFilter !== savedStudent.routeId?._id) {
        setRouteFilter('');
        setPage(1);
      }
      if (editing) {
        queryClient.setQueriesData({ queryKey: ['students'], predicate: query => typeof query.queryKey[1] === 'number' },
          previous => previous && {
            ...previous,
            data: previous.data.map(item => item._id === savedStudent._id ? savedStudent : item)
          });
      }
      queryClient.invalidateQueries({ queryKey: ['students'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'alerts'] });
      queryClient.invalidateQueries({ queryKey: ['account-approvals'] });
      setSaved(editing ? null : response.data.data);
      if (transportSetupOpen) {
        const routeName = savedStudent.routeId?.name;
        setBanner(routeName ? savedStudent.fullName + ' assigned to ' + routeName + '.' : 'Route assignment cleared.');
      } else {
        setBanner(editing ? 'Student updated.' : '');
      }
      closeForm();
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

  function closeForm() {
    setEditing(null);
    setForm(EMPTY_FORM);
    setTransportSetupOpen(false);
    setParentLinkOpen(false);
    setEditOpen(false);
    setParams({}, { replace: true });
  }

  function openCreate() {
    setSaved(null);
    setBanner('');
    setEditing(null);
    setFormError('');
    setFieldErrors({});
    setForm(EMPTY_FORM);
    setTransportSetupOpen(false);
    setParentLinkOpen(false);
    setParams({ add: '1' });
  }

  function openEdit(student, transport = false) {
    setSaved(null);
    setBanner('');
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
      routeId: student.routeId?._id || student.routeId || '',
      pickupStopId: student.pickupStopId || '',
      dropoffStopId: student.dropoffStopId || '',
      pickupLocation: student.pickupLocation || null,
      dropoffLocation: student.dropoffLocation || null,
      emergencyContact: student.emergencyContact || { name: '', phone: '', relation: '' }
    });
    setTransportSetupOpen(transport);
    setParentLinkOpen(false);
    setEditOpen(true);
  }

  const students = studentsQuery.data?.data || [];
  const routeBuses = (busesQuery.data || []).filter(bus =>
    form.routeId && (bus.assignedRouteId?._id || bus.assignedRouteId) === form.routeId
  );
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

  function submit(event) {
    event.preventDefault();
    setFormError('');
    if (transportSetupOpen) {
      setFieldErrors({});
      const { routeId, pickupStopId, dropoffStopId, pickupLocation, dropoffLocation } = form;
      saveMutation.mutate({ routeId, pickupStopId, dropoffStopId, pickupLocation, dropoffLocation });
      return;
    }
    const nextErrors = {};
    if (form.fullName.trim().length < 2) nextErrors.fullName = 'Enter the student’s full name (at least 2 characters).';
    if (!editing && !form.grade.trim()) nextErrors.grade = 'Enter the student’s class.';
    if (!form.guardianMobile.trim()) {
      nextErrors.guardianMobile = 'Enter the parent’s mobile number.';
    } else if (!/^(?:\+?91[ -]?)?[6-9]\d{4}[ -]?\d{5}$/.test(form.guardianMobile.trim())) {
      nextErrors.guardianMobile = 'Enter a valid 10-digit mobile number.';
    }
    if (form.studentEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.studentEmail.trim())) {
      nextErrors.studentEmail = 'Enter a valid email address.';
    }
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      setFormError('Please fix the highlighted fields.');
      requestAnimationFrame(() => errorSummaryRef.current?.focus());
      return;
    }
    const { fullName, grade, guardianMobile, studentEmail, parentId } = form;
    const contact = form.emergencyContact;
    const emergencyContact = [contact.phone, contact.name, contact.relation].some(value => value?.trim()) ? contact : undefined;
    saveMutation.mutate({ fullName, grade, guardianMobile, studentEmail, parentId, emergencyContact });
  }

  if (modalOpen) return <div className="page-stack">
    <h1 className="page-title">{transportSetupOpen ? 'Assign a bus' : editing ? 'Edit student' : 'Add student'}</h1>
    {transportSetupOpen && <strong>{editing.fullName} · Class {editing.grade}</strong>}
    <form noValidate className="school-panel student-form" onSubmit={submit}>
      <div className="school-fields">
        {formError && <ErrorState summaryRef={errorSummaryRef} title="Check student details" message={formError} />}
        {transportSetupOpen ? <>
          {routesQuery.isLoading && <LoadingState rows={1} />}
          {routesQuery.isError && <ErrorState message="Could not load routes." onRetry={() => routesQuery.refetch()} />}
              <Select
                label="Route"
                disabled={routesQuery.isLoading || routesQuery.isError}
                value={form.routeId}
                onChange={(e) =>
                  setForm({ ...form, routeId: e.target.value, pickupStopId: '', dropoffStopId: '' })
                }
              >
                <option value="">No route assigned</option>
                {form.routeId && !selectedRoute &&
                  <option value={form.routeId}>{editing.routeId?.name || 'Current route'}</option>}
                {(routesQuery.data || []).map((r) => (
                  <option key={r._id} value={r._id}>
                    {r.code} — {r.name}
                  </option>
                ))}
              </Select>

          {availableStops.length > 0 ? (
            <div className="grid-2">
              <Select
                label="Pickup stop"
                value={form.pickupStopId}
                onChange={(e) => setForm({ ...form, pickupStopId: e.target.value })}
              >
                <option value="">Choose pickup stop</option>
                {availableStops.map((s) => (
                  <option key={s._id} value={s._id}>
                    #{s.order} {s.name}
                  </option>
                ))}
              </Select>
              <Select
                label="Drop-off stop"
                value={form.dropoffStopId}
                onChange={(e) => setForm({ ...form, dropoffStopId: e.target.value })}
              >
                <option value="">Choose drop-off stop</option>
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
                Nearby route <strong>{nearestRoute.route.code} · {nearestRoute.route.name}</strong>
                {' '}({nearestRoute.distance < 1000 ? `${Math.round(nearestRoute.distance)} m` : `${(nearestRoute.distance / 1000).toFixed(1)} km`} from a stop)
                {suggestedBus ? ` · Bus ${suggestedBus.busNumber}` : ''}
              </span>
              {String(form.routeId) !== String(nearestRoute.route._id) ? (
                <Button type="button" size="sm" variant="secondary" onClick={() => setForm({ ...form, routeId: nearestRoute.route._id, pickupStopId: '', dropoffStopId: '' })}>Use suggestion</Button>
              ) : <Badge tone="green">Selected</Badge>}
            </div>
              ) : null}


          {form.routeId && <div className="route-drivers">
            <strong>Bus and driver</strong>
            {busesQuery.isLoading ? <LoadingState rows={1} /> : busesQuery.isError ?
              <ErrorState message="Unable to check buses" onRetry={() => busesQuery.refetch()} /> :
              routeBuses.length ? routeBuses.map(bus => <p key={bus._id}>Bus {bus.busNumber} · {bus.driverId?.name || 'No driver yet'}</p>) :
              <p>No bus on this route yet. <Link className="inline-action-link" to="/buses">Manage buses</Link></p>}
          </div>}
          <details>
            <summary>Custom pickup or drop-off point</summary>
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


          </details>
        </> : <>
          <Input label="Student name" required minLength={2} maxLength={100} value={form.fullName}
            error={fieldErrors.fullName} onChange={e => setForm({ ...form, fullName: e.target.value })} />
          <Input label="Class" maxLength={20} required={!editing} value={form.grade}
            error={fieldErrors.grade} onChange={e => setForm({ ...form, grade: e.target.value })} />
          <Input label="Parent’s mobile number" type="tel" placeholder="10-digit mobile number" required
            error={fieldErrors.guardianMobile} value={form.guardianMobile} onChange={e => setForm({ ...form, guardianMobile: e.target.value })} />
          <span className="school-note"><Check size={19} />{editing ? 'Student ID ' + editing.studentCode : 'Student ID will be created automatically'}</span>
          <details open={Boolean(fieldErrors.studentEmail || fieldErrors.parentId || Object.keys(fieldErrors).some(k => k.startsWith('emergencyContact')))}>
            <summary>More details (optional)</summary>
            <Input label="Student email" type="email" error={fieldErrors.studentEmail} value={form.studentEmail}
              onChange={e => setForm({ ...form, studentEmail: e.target.value })} />
            {parentLinkOpen && parentsQuery.isError && <ErrorState message="Could not load parents." onRetry={() => parentsQuery.refetch()} />}
          <details open={parentLinkOpen} onToggle={(event) => setParentLinkOpen(event.currentTarget.open)} className="form-section form-section--collapsible">
            <summary><span><strong>Parent account</strong></span></summary>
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

          </details>
        </>}
        <div className="school-buttons">
          <Button type="submit" size="lg" disabled={transportSetupOpen && (routesQuery.isLoading || routesQuery.isError)}
            loading={saveMutation.isPending}>{transportSetupOpen ? 'Save assignment' : 'Save student'}</Button>
          <Button variant="ghost" disabled={saveMutation.isPending} onClick={closeForm}>Cancel</Button>
        </div>
      </div>
      {transportSetupOpen ? <div className="school-preview">
        {selectedRoute ? <Suspense fallback={<LoadingState rows={3} />}>
          <FleetMap key={selectedRoute._id} route={selectedRoute} highlightStopIds={[form.pickupStopId, form.dropoffStopId]} height={380} showLegend={false} />
        </Suspense> : <><span className="school-art art-map" />{routesQuery.data?.length === 0 ? <Link className="btn btn-secondary" to="/routes">Create a route</Link> : 'Choose a route to see its stops.'}</>}
      </div> : <div className="school-preview bag"><span className="school-art art-bag" />You can add bus details later.</div>}
    </form>
  </div>;

  return (
    <div className="page-stack">
      <div className="page-header">
        <h1 className="page-title">Students</h1>
        <Button onClick={openCreate}><Plus size={18} /> Add student</Button>
      </div>
      {saved && <div className="school-line school-panel" role="status">
        <strong>{saved.fullName} saved · ID {saved.studentCode}</strong>
        <Button onClick={() => openEdit(saved, true)}>Assign a bus</Button>
        <Button variant="ghost" onClick={() => setSaved(null)}>Later</Button>
      </div>}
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

      {studentsQuery.isLoading ? <LoadingState rows={3} /> : studentsQuery.isError ?
        <ErrorState message={getApiErrorMessage(studentsQuery.error)} onRetry={() => studentsQuery.refetch()} /> :
        !students.length ? <EmptyState title={search || routeFilter ? 'No matching students' : 'No students yet'}
          description={search || routeFilter ? 'Try another name or route.' : 'Choose Add student to get started.'} /> :
        <>
          {students.map(st => <div className="school-panel record" key={st._id}>
            <span className="school-avatar">{getInitials(st.fullName)}</span>
            <div className="record-main"><strong>{st.fullName}</strong>
              <small>{st.grade && 'Class ' + st.grade + ' · '}{st.studentCode}</small>
            </div>
            <div>{st.parentId?.name || 'Parent'}<small>{st.guardianMobile || st.parentId?.phone || 'No mobile saved'}</small></div>
            <div className="school-buttons">
              <Button variant="secondary" onClick={() => setQrStudent(st)} aria-label={'Show QR pass for ' + st.fullName}><QrCode size={18} /> QR</Button>
              <Button variant="secondary" onClick={() => openEdit(st, true)}>{st.routeId?.name || 'Assign a bus'}</Button>
              <Button onClick={() => openEdit(st)}>Edit</Button>
              {user.role === 'admin' && <Button variant="ghost" aria-label={'Remove ' + st.fullName} onClick={() => setDeleteTarget(st)}><Trash2 size={17} /></Button>}
            </div>
          </div>)}
          <Pagination meta={studentsQuery.data.meta} onPageChange={setPage} />
        </>}
      <Modal
        isOpen={Boolean(qrStudent)}
        title={`QR pass for ${qrStudent?.fullName || 'student'}`}
        subtitle="Drivers can scan this code to mark boarding and drop-off."
        onClose={() => setQrStudent(null)}
      >
        {qrDataUrl === null ? (
          <ErrorState message="Could not create the QR pass. Close and reopen it to try again." />
        ) : qrDataUrl ? (
          <img
            src={qrDataUrl}
            alt={`Student QR pass for ${qrStudent?.fullName}`}
            style={{ display: 'block', width: 240, height: 240, margin: '8px auto', imageRendering: 'pixelated' }}
          />
        ) : (
          <LoadingState rows={1} label="Creating student QR pass" />
        )}
        <p style={{ textAlign: 'center', color: 'var(--text-secondary)', margin: '0 0 12px' }}>
          Student ID: <strong>{qrStudent?.studentCode}</strong>
        </p>
        <div className="school-buttons" style={{ justifyContent: 'center' }}>
          {qrDataUrl ? (
            <a
              href={qrDataUrl}
              download={`saferoad-student-${qrStudent?.studentCode || 'pass'}.png`}
              className="btn btn-secondary"
            >
              Download PNG
            </a>
          ) : null}
          <Button type="button" variant="primary" disabled={!qrDataUrl} onClick={printStudentQr}>
            Print QR pass
          </Button>
        </div>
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
