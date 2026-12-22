import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import { Bus, Mail, Phone, Search } from 'lucide-react';
import { useState } from 'react';
import { api, getApiErrorMessage } from '../api/client.js';
import { Badge } from '../components/Badge.jsx';
import { Card } from '../components/Card.jsx';
import { Input } from '../components/FormFields.jsx';
import { Pagination } from '../components/Pagination.jsx';
import { EmptyState, ErrorState, LoadingState } from '../components/StateBlocks.jsx';
import { useDebounce } from '../hooks/useDebounce.js';

function getInitials(name) {
  if (!name) return '?';
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');
}

export function DriversPage() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);

  const driversQuery = useQuery({
    queryKey: ['drivers', page, debouncedSearch],
    queryFn: async () => {
      const res = await api.get('/users', {
        params: { role: 'driver', approvalStatus: 'approved', page, limit: 9, search: debouncedSearch || undefined }
      });
      return res.data;
    }
  });

  const drivers = driversQuery.data?.data || [];
  return (
    <div className="page-stack">
      <div className="page-header">
        <h1 className="page-title">Drivers</h1>
        <Link className="btn btn-primary" to="/buses">Assign a driver to a bus</Link>
      </div>
      <Card style={{ padding: 14 }}>
        <Input
          aria-label="Search drivers"
          leadingIcon={Search}
          placeholder="Search drivers by name, email, or phone..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
      </Card>

      {driversQuery.isLoading ? (
        <LoadingState rows={4} />
      ) : driversQuery.isError ? (
        <ErrorState message={getApiErrorMessage(driversQuery.error)} onRetry={() => driversQuery.refetch()} />
      ) : drivers.length === 0 ? (
        <EmptyState title="No matching drivers" description="Drivers appear here after school approval." action={<Link className="btn btn-primary" to="/approvals">Review requests</Link>} />
      ) : (
        <>
          <div className="grid-kpi" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))' }}>
            {drivers.map((driver, idx) => (
              <motion.div
                key={driver._id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25, delay: Math.min(idx * 0.04, 0.24), ease: [0.22, 1, 0.36, 1] }}
              >
                <Card
                  interactive
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 14,
                    height: '100%'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                      <span
                        aria-hidden="true"
                        style={{
                          width: 44,
                          height: 44,
                          borderRadius: 14,
                          backgroundColor: driver.isActive ? 'var(--emerald-surface)' : 'var(--bg-low)',
                          border: driver.isActive ? '1px solid var(--emerald-border)' : 'var(--border-hairline)',
                          color: driver.isActive ? 'var(--emerald-ink)' : 'var(--text-muted)',
                          fontWeight: 500,
                          fontSize: '0.9rem',
                          display: 'grid',
                          placeItems: 'center',
                          flexShrink: 0
                        }}
                      >
                        {getInitials(driver.name)}
                      </span>
                      <div style={{ minWidth: 0 }}>
                        <h3
                          className="font-display"
                          style={{
                            margin: 0,
                            fontSize: '1.1rem',
                            fontWeight: 500,
                            color: 'var(--text-primary)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap'
                          }}
                        >
                          {driver.name}
                        </h3>
                        <div className="mono" style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: 2 }}>
                          Licence {driver.driverMeta?.licenseNumber || 'Missing'}
                        </div>
                      </div>
                    </div>
                    <Badge status={driver.isActive ? 'active' : 'inactive'} />
                  </div>

                  <div
                    style={{
                      padding: 12,
                      borderRadius: 12,
                      backgroundColor: 'var(--bg-low)',
                      border: 'var(--border-hairline)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 7,
                      fontSize: '0.84rem',
                      color: 'var(--text-secondary)'
                    }}
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: 8, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      <Mail size={14} style={{ color: 'var(--primary)', flexShrink: 0 }} />
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {driver.email}
                      </span>
                    </span>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <Phone size={14} style={{ color: 'var(--emerald-ink)', flexShrink: 0 }} />
                      <span className="mono" style={{ fontSize: '0.8rem' }}>
                        {driver.phone || 'No phone on file'}
                      </span>
                    </span>
                  </div>

                  <div
                    style={{
                      marginTop: 'auto',
                      paddingTop: 12,
                      borderTop: 'var(--border-hairline)',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8
                    }}
                  >
                    {driver.assignedBus ? (
                      <span className="badge badge-green">
                        <Bus size={12} />
                        {driver.assignedBus.busNumber}
                      </span>
                    ) : (
                      <span className="badge badge-soft">No bus assigned</span>
                    )}
                    <span className="mono" style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
                      {driver.tripCount || 0} trips
                    </span>
                  </div>
                </Card>
              </motion.div>
            ))}
          </div>
          <Pagination meta={driversQuery.data.meta} onPageChange={setPage} />
        </>
      )}
    </div>
  );
}
