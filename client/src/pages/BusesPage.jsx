import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { schoolOptions } from '../api/schoolOptions.js';
import { BusFront, Plus, QrCode, Search, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useController, useForm } from 'react-hook-form';
import { z } from 'zod';
import { resolveAssetUrl, api, applyApiErrorsToForm, getApiErrorMessage } from '../api/client.js';
import { Badge } from '../components/Badge.jsx';
import { Button } from '../components/Button.jsx';
import { Card } from '../components/Card.jsx';
import { Input, Select } from '../components/FormFields.jsx';
import { Modal } from '../components/Modal.jsx';
import { Pagination } from '../components/Pagination.jsx';
import { EmptyState, ErrorState, LoadingState, SuccessBanner } from '../components/StateBlocks.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useDebounce } from '../hooks/useDebounce.js';

const busFormSchema = z.object({
  busNumber: z.string().min(2, 'Bus number is required'),
  plateNumber: z.string().min(3, 'Plate number is required'),
  capacity: z.coerce.number().int().min(5).max(100),
  status: z.enum(['active', 'maintenance', 'inactive']),
  driverId: z.string().optional(),
  assignedRouteId: z.string().optional()
});

const STATUS_TABS = [
  { value: '', label: 'All buses' },
  { value: 'active', label: 'Active' },
  { value: 'maintenance', label: 'Maintenance' },
  { value: 'inactive', label: 'Inactive' }
];

function assignmentId(value) {
  return typeof value === 'string' ? value : value?._id || '';
}

const driverOptions = {
  queryKey: ['users', 'drivers-select'],
  queryFn: ({ signal }) => schoolOptions('/users', {
    role: 'driver', approvalStatus: 'approved', view: 'picker'
  }, signal)
};
const routeOptions = {
  queryKey: ['routes', 'school-options'],
  queryFn: ({ signal }) => schoolOptions('/routes', {}, signal)
};

export function BusesPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const canManage = ['manager', 'admin'].includes(user?.role);

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [params, setParams] = useSearchParams();
  const [formOpen, setFormOpen] = useState(false);
  const modalOpen = formOpen || params.has('add');
  function setModalOpen(open) {
    setFormOpen(open);
    if (!open && params.has('add')) setParams({}, { replace: true });
  }
  const [editingBus, setEditingBus] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [qrBus, setQrBus] = useState(null);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [photoFile, setPhotoFile] = useState(null);
  const [banner, setBanner] = useState('');
  const [actionError, setActionError] = useState('');
  const [formError, setFormError] = useState('');
  const debouncedSearch = useDebounce(search, 300);

  useEffect(() => {
    let active = true;
    setQrDataUrl('');
    if (qrBus?.busNumber) {
      import('qrcode')
        .then(({ default: QRCode }) => QRCode.toDataURL(`SAFEROAD:BUS:${qrBus.busNumber}`, { width: 320, margin: 2, errorCorrectionLevel: 'M' }))
        .then((value) => { if (active) setQrDataUrl(value); })
        .catch(() => { if (active) setQrDataUrl(null); });
    }
    return () => { active = false; };
  }, [qrBus]);

  const busesQuery = useQuery({
    queryKey: ['buses', page, debouncedSearch, statusFilter],
    queryFn: async () => {
      const res = await api.get('/buses', {
        params: {
          page,
          limit: 8,
          search: debouncedSearch || undefined,
          status: statusFilter || undefined
        }
      });
      return res.data;
    }
  });

  const driversQuery = useQuery({ ...driverOptions, enabled: canManage && modalOpen });
  // Only reuse a complete, unfiltered list and preserve its original freshness.
  const allRoutes = queryClient.getQueryState(['routes', 1, '', '']);
  const routesQuery = useQuery({
    ...routeOptions,
    enabled: canManage && modalOpen,
    initialData: () => !allRoutes?.isInvalidated && allRoutes?.data?.meta?.total === allRoutes?.data?.data?.length
      ? allRoutes?.data?.data : undefined,
    initialDataUpdatedAt: allRoutes?.dataUpdatedAt
  });

  function prepareForm() {
    if (!canManage || navigator.connection?.saveData) return;
    queryClient.prefetchQuery(driverOptions);
    queryClient.prefetchQuery(routeOptions);
  }
  const formEvents = { onFocus: prepareForm, onPointerEnter: prepareForm };

  const {
    control,
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting, dirtyFields }
  } = useForm({
    resolver: zodResolver(busFormSchema),
    defaultValues: { status: 'inactive', capacity: 40, busNumber: '', plateNumber: '', driverId: '', assignedRouteId: '' }
  });
  const { field: driverField } = useController({ name: 'driverId', control });
  const { field: routeField } = useController({ name: 'assignedRouteId', control });
  const drivers = driversQuery.data || [];
  const routes = routesQuery.data || [];
  const loadingOptions = driversQuery.isLoading || routesQuery.isLoading;
  const optionsFailed = driversQuery.isError || routesQuery.isError;

  const saveMutation = useMutation({
    mutationFn: async (values) => {
      const fd = new FormData();
      Object.entries(values).forEach(([k, v]) => {
        if (editingBus && !dirtyFields[k]) return;
        if (v !== undefined && v !== null) fd.append(k, String(v));
      });
      if (photoFile) fd.append('photo', photoFile);

      if (editingBus) {
        return api.patch(`/buses/${editingBus._id}`, fd, {
          headers: { 'Content-Type': 'multipart/form-data' }
        });
      }
      return api.post('/buses', fd, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
    },
    onSuccess: async response => {
      const savedBus = response.data.data;
      if (!editingBus) {
        setStatusFilter('');
        setSearch('');
        setPage(1);
      } else if (statusFilter && statusFilter !== savedBus.status) {
        setStatusFilter('');
        setPage(1);
      }
      queryClient.invalidateQueries({ queryKey: ['drivers'] });
      queryClient.invalidateQueries({ queryKey: ['users', 'drivers-select'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'alerts'] });
      queryClient.invalidateQueries({ queryKey: ['tracking', 'live'] });
      await queryClient.invalidateQueries({ queryKey: ['buses'] });
      if (!editingBus) setQrBus(savedBus);
      setModalOpen(false);
      setEditingBus(null);
      setPhotoFile(null);
      setBanner('Bus ' + savedBus.busNumber + ' saved.' +
        (savedBus.assignedRouteId?.name ? ' Route: ' + savedBus.assignedRouteId.name : ''));
    },
    onError: (err) => {
      applyApiErrorsToForm(err, setError);
      setFormError(getApiErrorMessage(err));
    }
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => api.delete(`/buses/${id}`),
    onSuccess: () => {
      setActionError('');
      setDeleteTarget(null);
      queryClient.invalidateQueries({ queryKey: ['buses'] });
      setBanner('Bus removed from fleet.');
    },
    onError: (err) => {
      setDeleteTarget(null);
      setActionError(getApiErrorMessage(err, 'Could not remove bus'));
    }
  });

  function openCreate() {
    setBanner('');
    setEditingBus(null);
    setPhotoFile(null);
    setFormError('');
    reset({
      busNumber: '',
      plateNumber: '',
      capacity: 40,
      status: 'inactive',
      driverId: '',
      assignedRouteId: ''
    });
    setModalOpen(true);
  }

  function openEdit(bus) {
    setBanner('');
    setEditingBus(bus);
    setPhotoFile(null);
    setFormError('');
    reset({
      busNumber: bus.busNumber,
      plateNumber: bus.plateNumber,
      capacity: bus.capacity,
      status: bus.status,
      driverId: assignmentId(bus.driverId),
      assignedRouteId: assignmentId(bus.assignedRouteId)
    });
    setModalOpen(true);
  }

  const buses = busesQuery.data?.data || [];
  function printBusQr() {
    if (!qrDataUrl || !qrBus) return;
    let frame = document.getElementById('saferoad-bus-qr-print');
    if (!frame) {
      frame = document.createElement('iframe');
      frame.id = 'saferoad-bus-qr-print';
      Object.assign(frame.style, { position: 'fixed', width: '0', height: '0', border: '0', visibility: 'hidden' });
      document.body.appendChild(frame);
    }
    const safeBusNumber = String(qrBus.busNumber).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
    const doc = frame.contentWindow.document;
    doc.open();
    doc.write(`<!doctype html><html><head><title>SafeRoad bus ${safeBusNumber}</title><style>body{font:16px Arial,sans-serif;text-align:center;padding:24px;color:#10222c}img{width:320px;height:320px;image-rendering:pixelated}h1{font-size:28px}p{color:#465963}</style></head><body><h1>SafeRoad · Bus ${safeBusNumber}</h1><img src="${qrDataUrl}" alt="Bus QR"><p>Scan this code before starting the route.</p></body></html>`);
    doc.close();
    window.setTimeout(() => { frame.contentWindow.focus(); frame.contentWindow.print(); }, 200);
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="page-header">
        <h1 className="page-title">Buses</h1>
        <Button {...formEvents} onClick={openCreate}><Plus size={18} /> Add bus</Button>
      </div>
      <SuccessBanner message={banner} onDismiss={() => setBanner('')} />
      {actionError ? <ErrorState title="Could not update bus" message={actionError} /> : null}

      <Card style={{ padding: 14 }}>
        <div className="filter-toolbar">
          <div className="filter-search">
            <Input
              aria-label="Search buses"
              leadingIcon={Search}
              placeholder="Search bus number or plate..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </div>

          <div className="segmented-bar" role="group" aria-label="Filter buses by status">
            {STATUS_TABS.map((tab) => {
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
        </div>
      </Card>

      {busesQuery.isLoading ? (
        <LoadingState rows={4} />
      ) : busesQuery.isError ? (
        <ErrorState message={getApiErrorMessage(busesQuery.error)} onRetry={() => busesQuery.refetch()} />
      ) : buses.length === 0 ? (
        <EmptyState
          title="No buses match your view"
          description="Add a bus to start assigning drivers, routes, and live trips."
          action={
            canManage ? (
              <Button {...formEvents} onClick={openCreate}>
                <Plus size={16} /> Add bus
              </Button>
            ) : null
          }
        />
      ) : (
        <>
          {buses.map(bus => (
            <div key={bus._id} className="school-panel record bus-record">
              {bus.photoUrl ? <img src={resolveAssetUrl(bus.photoUrl)} alt="" /> :
                <span className="bus-symbol"><BusFront size={34} /></span>}
              <div className="record-main">
                <strong>Bus {bus.busNumber}</strong>
                <small>{bus.plateNumber} · {bus.capacity} seats</small>
              </div>
              <div>{bus.assignedRouteId?.name || 'No route yet'}<small>{bus.driverId?.name || 'No driver yet'}</small></div>
              <Badge status={bus.status} />
              <div className="school-buttons">
                <Button variant="secondary" onClick={() => setQrBus(bus)} aria-label={'Show QR code for bus ' + bus.busNumber}><QrCode size={18} /> QR</Button>
                <Button {...formEvents} onClick={() => openEdit(bus)}>Edit</Button>
                {user.role === 'admin' && <Button variant="ghost" aria-label={'Remove bus ' + bus.busNumber} onClick={() => setDeleteTarget(bus)}><Trash2 size={18} /></Button>}
              </div>
            </div>
          ))}
          <Pagination meta={busesQuery.data.meta} onPageChange={setPage} />
        </>
      )}

      <Modal
        isOpen={Boolean(qrBus)}
        title={`QR code for ${qrBus?.busNumber || 'bus'}`}
        subtitle="Print this code and place it inside the matching bus. Drivers scan it before starting a route."
        onClose={() => setQrBus(null)}
      >
        {qrDataUrl === null ? <ErrorState message="Could not create the QR code. Close and reopen it to try again." /> :
          qrDataUrl ? <img src={qrDataUrl} alt={`Bus QR code for ${qrBus?.busNumber}`} style={{ display: 'block', width: 240, height: 240, margin: '8px auto', imageRendering: 'pixelated' }} /> : <LoadingState rows={1} label="Creating bus QR code" />}
        <p style={{ textAlign: 'center', color: 'var(--text-secondary)', margin: 0 }}>Bus number: <strong>{qrBus?.busNumber}</strong></p>
        <p style={{ color: 'var(--text-muted)', fontSize: 'var(--text-caption)' }}>This code confirms the bus number. Keep it inside the bus; it is not a login code.</p>
        <Button type="button" variant="secondary" disabled={!qrDataUrl} onClick={printBusQr}>Print QR code</Button>
      </Modal>

      <Modal
        isOpen={modalOpen}
        title={editingBus ? `Edit ${editingBus.busNumber}` : 'Add bus'}

        onClose={() => { if (!saveMutation.isPending) setModalOpen(false); }}
      >
        {formError ? <ErrorState message={formError} /> : null}
        {optionsFailed ? (
          <ErrorState
            title="Assignment options could not be loaded"
            message={getApiErrorMessage(driversQuery.error || routesQuery.error)}
            onRetry={() => {
              driversQuery.refetch();
              routesQuery.refetch();
            }}
          />
        ) : null}
        <form
          noValidate
          onSubmit={handleSubmit((vals) => saveMutation.mutate(vals))}
          style={{ display: 'flex', flexDirection: 'column', gap: 16, marginTop: formError ? 16 : 0 }}
        >
          <div className="grid-2">
            <Input
              label="Bus number"
              placeholder="SR-104"
              error={errors.busNumber?.message}
              {...register('busNumber')}
            />
            <Input
              label="Registration number"
              placeholder="KA 25 AB 1234"
              error={errors.plateNumber?.message}
              {...register('plateNumber')}
            />
          </div>
          <div className="grid-2">
            <Input
              label="Number of seats"
              type="number"
              error={errors.capacity?.message}
              {...register('capacity')}
            />
            <Select label="Status" error={errors.status?.message} {...register('status')}>
              <option value="active">Active</option>
              <option value="maintenance">Maintenance</option>
              <option value="inactive">Inactive</option>
            </Select>
          </div>
          {loadingOptions && <span role="status">Loading drivers and routes…</span>}
          <Select label="Driver" error={errors.driverId?.message} {...driverField} disabled={driversQuery.isLoading || driversQuery.isError}>
            <option value="">Unassigned</option>
            {driverField.value && !drivers.some(d => d._id === driverField.value) &&
              <option value={driverField.value}>{editingBus?.driverId?.name || 'Current driver'}</option>}
            {drivers.map((d) => (
              <option key={d._id} value={d._id}>
                {d.name} ({d.email})
              </option>
            ))}
          </Select>
          <Select label="Route" error={errors.assignedRouteId?.message} {...routeField} disabled={routesQuery.isLoading || routesQuery.isError}>
            <option value="">No route assigned</option>
            {routeField.value && !routes.some(r => r._id === routeField.value) &&
              <option value={routeField.value}>{editingBus?.assignedRouteId?.name || 'Current route'}</option>}
            {routes.map((r) => (
              <option key={r._id} value={r._id}>
                {r.code} — {r.name}
              </option>
            ))}
          </Select>
          {routesQuery.data?.length === 0 && <Link to="/routes" className="inline-action-link">Create a route</Link>}
          <details><summary>Bus photo (optional)</summary>
          <div className="field-group">
            <label className="field-label" htmlFor="bus-photo">
              Bus photo (optional, up to 2 MB)
            </label>
            <input
              id="bus-photo"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="field-control"
              onChange={(e) => setPhotoFile(e.target.files?.[0] || null)}
            />
          </div>
          </details>
          <div className="school-buttons">
            <Button variant="ghost" disabled={saveMutation.isPending} onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={loadingOptions || Boolean(editingBus && optionsFailed)} loading={isSubmitting || saveMutation.isPending}>
              {editingBus ? 'Save changes' : 'Save bus'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={Boolean(deleteTarget)}
        title={`Remove bus ${deleteTarget?.busNumber || ''}?`}
        subtitle="This permanently deletes the bus record from your fleet. Historical trip logs will remain, and this cannot be undone."
        onClose={() => setDeleteTarget(null)}
      >
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12 }}>
          <Button variant="ghost" onClick={() => setDeleteTarget(null)}>
            Keep Bus
          </Button>
          <Button
            variant="danger"
            loading={deleteMutation.isPending}
            onClick={() => deleteMutation.mutate(deleteTarget._id)}
          >
            Remove Bus
          </Button>
        </div>
      </Modal>
    </div>
  );
}
