import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import QRCode from 'qrcode';
import {
  Bus,
  CheckCircle2,
  Edit3,
  MapPin,
  Plus,
  QrCode,
  Search,
  Trash2,
  Users,
  Wrench
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { API_ORIGIN, api, applyApiErrorsToForm, getApiErrorMessage } from '../api/client.js';
import { Badge } from '../components/Badge.jsx';
import { Button } from '../components/Button.jsx';
import { Card, StatCard } from '../components/Card.jsx';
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
  { value: '', label: 'All Fleet' },
  { value: 'active', label: 'Active' },
  { value: 'maintenance', label: 'Maintenance' },
  { value: 'inactive', label: 'Inactive' }
];

function getInitials(name) {
  if (!name) return '?';
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');
}

export function BusesPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const canManage = ['manager', 'admin'].includes(user?.role);

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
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
      QRCode.toDataURL(`SAFEROAD:BUS:${qrBus.busNumber}`, { width: 320, margin: 2, errorCorrectionLevel: 'M' })
        .then((value) => { if (active) setQrDataUrl(value); })
        .catch(() => { if (active) setQrDataUrl(''); });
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

  const driversQuery = useQuery({
    queryKey: ['users', 'drivers-select'],
    enabled: canManage,
    queryFn: async () => {
      const res = await api.get('/users', { params: { role: 'driver', approvalStatus: 'approved', limit: 50 } });
      return res.data.data;
    }
  });

  const routesQuery = useQuery({
    queryKey: ['routes', 'select'],
    enabled: canManage,
    queryFn: async () => {
      const res = await api.get('/routes', { params: { limit: 50 } });
      return res.data.data;
    }
  });

  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting }
  } = useForm({
    resolver: zodResolver(busFormSchema),
    defaultValues: { status: 'active', capacity: 40 }
  });

  const saveMutation = useMutation({
    mutationFn: async (values) => {
      const fd = new FormData();
      Object.entries(values).forEach(([k, v]) => {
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
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['buses'] });
      setModalOpen(false);
      setEditingBus(null);
      setPhotoFile(null);
      setBanner(editingBus ? 'Bus updated successfully.' : 'Bus added to fleet.');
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
    setEditingBus(null);
    setPhotoFile(null);
    setFormError('');
    reset({
      busNumber: '',
      plateNumber: '',
      capacity: 40,
      status: 'active',
      driverId: '',
      assignedRouteId: ''
    });
    setModalOpen(true);
  }

  function openEdit(bus) {
    setEditingBus(bus);
    setPhotoFile(null);
    setFormError('');
    reset({
      busNumber: bus.busNumber,
      plateNumber: bus.plateNumber,
      capacity: bus.capacity,
      status: bus.status,
      driverId: bus.driverId?._id || '',
      assignedRouteId: bus.assignedRouteId?._id || ''
    });
    setModalOpen(true);
  }

  const buses = busesQuery.data?.data || [];
  const totalFleet = busesQuery.data?.meta?.total ?? buses.length;
  const activeCount = buses.filter((b) => b.status === 'active').length;
  const maintenanceCount = buses.filter((b) => b.status === 'maintenance').length;
  const assignedCount = buses.filter((b) => Boolean(b.assignedRouteId)).length;
  const totalSeats = buses.reduce((acc, b) => acc + (Number(b.capacity) || 0), 0);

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
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <p className="page-eyebrow">
            <span className="status-dot status-dot-green" aria-hidden="true" />
            Fleet Inventory
          </p>
          <h1 className="page-title">Bus Management</h1>
          <p className="page-subtitle">
            Manage school buses, seat capacities, driver assignments, and corridor links.
          </p>
        </div>
        {canManage ? (
          <Button onClick={openCreate}>
            <Plus size={17} />
            <span>Add Bus</span>
          </Button>
        ) : null}
      </div>

      <div className="grid-kpi">
        <StatCard
          label="Total Fleet"
          value={totalFleet}
          hint={`${assignedCount} route-linked`}
          hintTone="green"
          icon={Bus}
          iconTone="green"
        />
        <StatCard
          label="Active Vehicles"
          value={activeCount}
          hint={buses.length > 0 ? `${Math.round((activeCount / buses.length) * 100)}% ready in view` : 'In current view'}
          dotTone={activeCount > 0 ? 'green' : 'muted'}
          icon={CheckCircle2}
          iconTone="green"
        />
        <StatCard
          label="Maintenance"
          value={maintenanceCount}
          hint={maintenanceCount > 0 ? 'Requires inspection' : 'No holds in view'}
          hintTone={maintenanceCount > 0 ? 'amber' : undefined}
          dotTone={maintenanceCount > 0 ? 'amber' : undefined}
          tone={maintenanceCount > 0 ? 'amber' : 'default'}
          icon={Wrench}
          iconTone={maintenanceCount > 0 ? 'amber' : 'neutral'}
        />
        <StatCard
          label="Seat Capacity"
          value={totalSeats}
          hint="Combined seats in view"
          icon={Users}
          iconTone="coral"
        />
      </div>

      <SuccessBanner message={banner} onDismiss={() => setBanner('')} />
      {actionError ? <ErrorState title="Fleet action failed" message={actionError} /> : null}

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
              <Button onClick={openCreate}>
                <Plus size={16} /> Add Bus
              </Button>
            ) : null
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
                    <th>Vehicle</th>
                    <th>Capacity</th>
                    <th>Driver</th>
                    <th>Assigned Route</th>
                    <th>Status</th>
                    {canManage ? <th style={{ textAlign: 'right' }}>Actions</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {buses.map((bus) => {
                    const capPct = Math.min(100, Math.max(10, Math.round(((bus.capacity || 0) / 80) * 100)));
                    const barColor =
                      bus.status === 'active'
                        ? 'var(--emerald)'
                        : bus.status === 'maintenance'
                          ? 'var(--amber)'
                          : 'var(--text-muted)';

                    return (
                      <tr key={bus._id}>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                            {bus.photoUrl ? (
                              <img
                                src={`${API_ORIGIN}${bus.photoUrl}`}
                                alt={bus.busNumber}
                                style={{
                                  width: 42,
                                  height: 42,
                                  borderRadius: 12,
                                  objectFit: 'cover',
                                  border: 'var(--border-hairline)',
                                  flexShrink: 0
                                }}
                              />
                            ) : (
                              <span
                                aria-hidden="true"
                                style={{
                                  width: 42,
                                  height: 42,
                                  borderRadius: 12,
                                  backgroundColor:
                                    bus.status === 'active'
                                      ? 'var(--emerald-surface)'
                                      : bus.status === 'maintenance'
                                        ? 'var(--amber-surface)'
                                        : 'var(--bg-low)',
                                  color:
                                    bus.status === 'active'
                                      ? 'var(--emerald-ink)'
                                      : bus.status === 'maintenance'
                                        ? 'var(--amber-ink)'
                                        : 'var(--text-muted)',
                                  border: 'var(--border-hairline)',
                                  display: 'grid',
                                  placeItems: 'center',
                                  flexShrink: 0
                                }}
                              >
                                <Bus size={18} strokeWidth={1.85} />
                              </span>
                            )}
                            <div style={{ minWidth: 0 }}>
                              <div className="mono" style={{ fontWeight: 500, fontSize: '0.92rem', color: 'var(--text-primary)' }}>
                                {bus.busNumber}
                              </div>
                              <span className="badge badge-soft" style={{ marginTop: 3, fontSize: '0.68rem', padding: '2px 8px' }}>
                                {bus.plateNumber}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td>
                          <div style={{ minWidth: 120, display: 'flex', flexDirection: 'column', gap: 6 }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.8rem' }}>
                              <span className="mono" style={{ fontWeight: 500, color: 'var(--text-primary)' }}>
                                {bus.capacity}
                              </span>
                              <span style={{ color: 'var(--text-muted)', fontSize: '0.72rem' }}>seats</span>
                            </div>
                            <div
                              aria-hidden="true"
                              style={{
                                height: 5,
                                borderRadius: 9999,
                                backgroundColor: 'var(--bg-container)',
                                overflow: 'hidden'
                              }}
                            >
                              <div
                                style={{
                                  width: `${capPct}%`,
                                  height: '100%',
                                  backgroundColor: barColor,
                                  borderRadius: 9999
                                }}
                              />
                            </div>
                          </div>
                        </td>
                        <td>
                          {bus.driverId ? (
                            <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                              <span
                                aria-hidden="true"
                                style={{
                                  width: 30,
                                  height: 30,
                                  borderRadius: 9999,
                                  backgroundColor: 'var(--primary-fixed)',
                                  border: '1px solid var(--primary-border)',
                                  color: 'var(--primary)',
                                  fontSize: '0.72rem',
                                  fontWeight: 500,
                                  display: 'grid',
                                  placeItems: 'center',
                                  flexShrink: 0
                                }}
                              >
                                {getInitials(bus.driverId.name)}
                              </span>
                              <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                                {bus.driverId.name}
                              </span>
                            </div>
                          ) : (
                            <span className="badge badge-soft">Unassigned</span>
                          )}
                        </td>
                        <td>
                          {bus.assignedRouteId ? (
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                              <span className="badge badge-green">
                                <MapPin size={11} />
                                {bus.assignedRouteId.code}
                              </span>
                              <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                                {bus.assignedRouteId.name}
                              </span>
                            </div>
                          ) : (
                            <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>No route linked</span>
                          )}
                        </td>
                        <td>
                          <Badge status={bus.status} />
                        </td>
                        {canManage ? (
                          <td>
                            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                              <Button variant="ghost" size="sm" onClick={() => setQrBus(bus)} aria-label={`Show bus QR code for ${bus.busNumber}`}>
                                <QrCode size={14} /><span>Bus QR</span>
                              </Button>
                              <Button variant="ghost" size="sm" onClick={() => openEdit(bus)}>
                                <Edit3 size={14} />
                                <span>Edit</span>
                              </Button>
                              {user?.role === 'admin' ? (
                                <Button
                                  variant="danger"
                                  size="sm"
                                  aria-label={`Remove bus ${bus.busNumber}`}
                                  onClick={() => setDeleteTarget(bus)}
                                >
                                  <Trash2 size={14} />
                                </Button>
                              ) : null}
                            </div>
                          </td>
                        ) : null}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
          <Pagination meta={busesQuery.data.meta} onPageChange={setPage} />
        </motion.div>
      )}

      <Modal
        isOpen={Boolean(qrBus)}
        title={`QR code for ${qrBus?.busNumber || 'bus'}`}
        subtitle="Print this code and place it inside the matching bus. Drivers scan it before starting a route."
        onClose={() => setQrBus(null)}
      >
        {qrDataUrl ? <img src={qrDataUrl} alt={`Bus QR code for ${qrBus?.busNumber}`} style={{ display: 'block', width: 240, height: 240, margin: '8px auto', imageRendering: 'pixelated' }} /> : <LoadingState rows={1} label="Creating bus QR code" />}
        <p style={{ textAlign: 'center', color: 'var(--text-secondary)', margin: 0 }}>Bus number: <strong>{qrBus?.busNumber}</strong></p>
        <p style={{ color: 'var(--text-muted)', fontSize: 'var(--text-caption)' }}>This code confirms the bus number. Keep it inside the bus; it is not a login code.</p>
        <Button type="button" variant="secondary" disabled={!qrDataUrl} onClick={printBusQr}>Print QR code</Button>
      </Modal>

      <Modal
        isOpen={modalOpen}
        title={editingBus ? `Edit ${editingBus.busNumber}` : 'Add School Bus'}
        subtitle="Configure vehicle registration, capacity, and driver/route assignment."
        onClose={() => setModalOpen(false)}
      >
        {formError ? <ErrorState message={formError} /> : null}
        {driversQuery.isError || routesQuery.isError ? (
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
          onSubmit={handleSubmit((vals) => saveMutation.mutate(vals))}
          style={{ display: 'flex', flexDirection: 'column', gap: 16, marginTop: formError ? 16 : 0 }}
        >
          <div className="grid-2">
            <Input
              label="Bus Number"
              placeholder="SR-104"
              error={errors.busNumber?.message}
              {...register('busNumber')}
            />
            <Input
              label="Plate Number"
              placeholder="7ABC104"
              error={errors.plateNumber?.message}
              {...register('plateNumber')}
            />
          </div>
          <div className="grid-2">
            <Input
              label="Capacity"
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
          <Select label="Assigned Driver" error={errors.driverId?.message} {...register('driverId')}>
            <option value="">Unassigned</option>
            {(driversQuery.data || []).map((d) => (
              <option key={d._id} value={d._id}>
                {d.name} ({d.email})
              </option>
            ))}
          </Select>
          <Select label="Assigned Route" error={errors.assignedRouteId?.message} {...register('assignedRouteId')}>
            <option value="">No route assigned</option>
            {(routesQuery.data || []).map((r) => (
              <option key={r._id} value={r._id}>
                {r.code} — {r.name}
              </option>
            ))}
          </Select>
          <div className="field-group">
            <label className="field-label" htmlFor="bus-photo">
              Vehicle Inspection Photo (optional, JPEG/PNG/WebP max 2MB)
            </label>
            <input
              id="bus-photo"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="field-control"
              onChange={(e) => setPhotoFile(e.target.files?.[0] || null)}
            />
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12 }}>
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={isSubmitting || saveMutation.isPending}>
              {editingBus ? 'Save Changes' : 'Add Bus'}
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
