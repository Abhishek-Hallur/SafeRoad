import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { EmailAuthProvider, reauthenticateWithCredential, updatePassword } from 'firebase/auth';
import {
  KeyRound,
  Mail,
  Phone,
  Plus,
  Search,
  Shield,
  SlidersHorizontal,
  User,
  UserCheck,
  Users
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api, extractApiFieldErrors, getApiErrorMessage } from '../api/client.js';
import { Badge } from '../components/Badge.jsx';
import { Button } from '../components/Button.jsx';
import { Card, StatCard } from '../components/Card.jsx';
import { Input, Select } from '../components/FormFields.jsx';
import { Modal } from '../components/Modal.jsx';
import { Pagination } from '../components/Pagination.jsx';
import { ProfileAvatar } from '../components/ProfileAvatar.jsx';
import { EmptyState, ErrorState, LoadingState, SuccessBanner } from '../components/StateBlocks.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { getFirebaseAuthMessage, requireFirebaseAuth } from '../firebase.js';
import { useDebounce } from '../hooks/useDebounce.js';

const ROLE_TABS = [
  { value: '', label: 'All Roles' },
  { value: 'parent', label: 'Parents' },
  { value: 'driver', label: 'Drivers' },
  { value: 'manager', label: 'Managers' },
  { value: 'admin', label: 'Admins' }
];

const ROLE_BADGE_TONE = {
  admin: 'danger',
  manager: 'amber',
  driver: 'green',
  parent: 'tint'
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

export function AdminUsersPage() {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [banner, setBanner] = useState('');
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const errorSummaryRef = useRef(null);
  const debouncedSearch = useDebounce(search, 300);

  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    role: 'parent',
    phone: '',
    isActive: true,
    licenseNumber: ''
  });

  const usersQuery = useQuery({
    queryKey: ['admin-users', page, debouncedSearch, roleFilter],
    queryFn: async () => {
      const res = await api.get('/users', {
        params: {
          page,
          limit: 10,
          search: debouncedSearch || undefined,
          role: roleFilter || undefined
        }
      });
      return res.data;
    }
  });

  const saveMutation = useMutation({
    mutationFn: () => {
      const payload = {
        name: form.name,
        role: form.role,
        phone: form.phone,
        isActive: form.isActive,
        ...(form.role === 'driver' && form.licenseNumber
          ? { driverMeta: { licenseNumber: form.licenseNumber } }
          : {})
      };
      if (editing) {
        return api.patch(`/users/${editing._id}`, payload);
      }
      return api.post('/users', {
        ...payload,
        email: form.email,
        password: form.password
      });
    },
    onSuccess: () => {
      setFieldErrors({});
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      setModalOpen(false);
      setBanner(editing ? 'User account updated.' : 'New user created.');
    },
    onError: (err) => {
      setFieldErrors(extractApiFieldErrors(err));
      setFormError(getApiErrorMessage(err));
      requestAnimationFrame(() => errorSummaryRef.current?.focus());
    }
  });

  const users = usersQuery.data?.data || [];
  const totalUsers = usersQuery.data?.meta?.total ?? users.length;
  const activeCount = users.filter((u) => u.isActive).length;
  const staffCount = users.filter((u) => ['driver', 'manager', 'admin'].includes(u.role)).length;
  const parentCount = users.filter((u) => u.role === 'parent').length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <p className="page-eyebrow">
            <span className="status-dot status-dot-green" aria-hidden="true" />
            Administration
          </p>
          <h1 className="page-title">User &amp; Role Management</h1>
          <p className="page-subtitle">
            Provision parents, drivers, transport managers, and system administrators.
          </p>
        </div>
        <Button
          onClick={() => {
            setEditing(null);
            setFormError('');
            setFieldErrors({});
            setForm({
              name: '',
              email: '',
              password: '',
              role: 'driver',
              phone: '',
              isActive: true,
              licenseNumber: ''
            });
            setModalOpen(true);
          }}
        >
          <Plus size={17} /> Add User
        </Button>
      </div>

      <div className="grid-kpi">
        <StatCard
          label="Total Accounts"
          value={totalUsers}
          hint="Provisioned directory"
          icon={Users}
          iconTone="neutral"
        />
        <StatCard
          label="Active Accounts"
          value={activeCount}
          hint={users.length > 0 ? `${Math.round((activeCount / users.length) * 100)}% enabled in view` : 'Enabled in view'}
          dotTone={activeCount > 0 ? 'green' : 'muted'}
          icon={UserCheck}
          iconTone="green"
        />
        <StatCard
          label="Fleet &amp; Ops Staff"
          value={staffCount}
          hint="Drivers, managers & admins"
          icon={Shield}
          iconTone="amber"
        />
        <StatCard
          label="Parent Guardians"
          value={parentCount}
          hint="Family portal accounts"
          icon={User}
          iconTone="coral"
        />
      </div>

      <SuccessBanner message={banner} onDismiss={() => setBanner('')} />

      <Card style={{ padding: 14 }}>
        <div className="filter-toolbar">
          <div className="filter-search">
            <Input
              aria-label="Search users"
              leadingIcon={Search}
              placeholder="Search name or email..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </div>

          <div className="segmented-bar" role="group" aria-label="Filter users by role">
            {ROLE_TABS.map((tab) => {
              const active = roleFilter === tab.value;
              return (
                <button
                  key={tab.value || 'all'}
                  type="button"
                  aria-pressed={active}
                  className={`segmented-tab ${active ? 'active' : ''}`}
                  onClick={() => {
                    setRoleFilter(tab.value);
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

      {usersQuery.isLoading ? (
        <LoadingState rows={4} />
      ) : usersQuery.isError ? (
        <ErrorState message={getApiErrorMessage(usersQuery.error)} onRetry={() => usersQuery.refetch()} />
      ) : users.length === 0 ? (
        <EmptyState title="No users found" />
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
                    <th>Account</th>
                    <th>Contact</th>
                    <th>Role</th>
                    <th>Status</th>
                    <th style={{ textAlign: 'right' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => (
                    <tr key={u._id}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
                          <span
                            aria-hidden="true"
                            style={{
                              width: 36,
                              height: 36,
                              borderRadius: 11,
                              backgroundColor:
                                u.role === 'admin'
                                  ? 'var(--primary-fixed)'
                                  : u.role === 'manager'
                                    ? 'var(--amber-surface)'
                                    : u.role === 'driver'
                                      ? 'var(--emerald-surface)'
                                      : 'var(--bg-low)',
                              border: 'var(--border-hairline)',
                              color:
                                u.role === 'admin'
                                  ? 'var(--primary)'
                                  : u.role === 'manager'
                                    ? 'var(--amber-ink)'
                                    : u.role === 'driver'
                                      ? 'var(--emerald-ink)'
                                      : 'var(--text-secondary)',
                              fontWeight: 500,
                              fontSize: '0.76rem',
                              display: 'grid',
                              placeItems: 'center',
                              flexShrink: 0
                            }}
                          >
                            {getInitials(u.name)}
                          </span>
                          <div>
                            <div style={{ fontWeight: 500, color: 'var(--text-primary)' }}>{u.name}</div>
                            {u.driverMeta?.licenseNumber ? (
                              <span className="mono" style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                                LIC: {u.driverMeta.licenseNumber}
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </td>
                      <td>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.84rem', color: 'var(--text-primary)' }}>
                            <Mail size={12} style={{ color: 'var(--text-muted)' }} />
                            {u.email}
                          </span>
                          {u.phone ? (
                            <span className="mono" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                              <Phone size={11} />
                              {u.phone}
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td>
                        <Badge tone={ROLE_BADGE_TONE[u.role] || 'tint'}>{u.role}</Badge>
                      </td>
                      <td>
                        <Badge status={u.isActive ? 'active' : 'inactive'} />
                      </td>
                      <td>
                        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setEditing(u);
                              setFormError('');
                              setFieldErrors({});
                              setForm({
                                name: u.name,
                                email: u.email,
                                password: '',
                                role: u.role,
                                phone: u.phone || '',
                                isActive: u.isActive,
                                licenseNumber: u.driverMeta?.licenseNumber || ''
                              });
                              setModalOpen(true);
                            }}
                          >
                            <UserCheck size={14} /> Edit Role / Status
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
          <Pagination meta={usersQuery.data.meta} onPageChange={setPage} />
        </motion.div>
      )}

      <Modal
        isOpen={modalOpen}
        title={editing ? `Edit ${editing.name}` : 'Create User Account'}
        onClose={() => setModalOpen(false)}
      >
        {formError ? <ErrorState summaryRef={errorSummaryRef} title="Check user details" message={formError} /> : null}
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            setFormError('');
            const nextErrors = {};
            if (form.name.trim().length < 2) nextErrors.name = 'Enter a full name (at least 2 characters).';
            if (!editing) {
              if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
                nextErrors.email = 'Enter a valid email address.';
              }
              if (form.password.length < 8 || !/[A-Z]/.test(form.password) || !/[a-z]/.test(form.password) || !/[0-9]/.test(form.password)) {
                nextErrors.password = 'Use 8+ characters with uppercase, lowercase, and a number.';
              }
            }
            setFieldErrors(nextErrors);
            if (Object.keys(nextErrors).length > 0) {
              setFormError('Please fix the highlighted fields.');
              requestAnimationFrame(() => errorSummaryRef.current?.focus());
              return;
            }
            saveMutation.mutate();
          }}
          style={{ display: 'flex', flexDirection: 'column', gap: 16, marginTop: formError ? 16 : 0 }}
        >
          <Input
            label="Full Name"
            required
            error={fieldErrors.name}
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
          {!editing ? (
            <>
              <Input
                label="Email"
                type="email"
                required
                error={fieldErrors.email}
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
              <Input
                label="Initial Password"
                type="password"
                required
                placeholder="Min 8 chars, upper, lower & number"
                error={fieldErrors.password}
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
              />
              {form.role === 'driver' ? (
                <p style={{ margin: '-6px 0 4px', color: 'var(--text-secondary)', fontSize: 'var(--text-caption)' }}>
                  Give this sign-in password to the driver privately. They can change it later in Profile.
                </p>
              ) : null}
            </>
          ) : null}
          <div className="grid-2">
            <Select
              label="Role"
              value={form.role}
              onChange={(e) => setForm({ ...form, role: e.target.value })}
            >
              <option value="parent">Parent</option>
              <option value="driver">Driver</option>
              <option value="manager">Transport Manager</option>
              <option value="admin">Admin</option>
            </Select>
            <Select
              label="Account Status"
              value={form.isActive ? 'true' : 'false'}
              onChange={(e) => setForm({ ...form, isActive: e.target.value === 'true' })}
            >
              <option value="true">Active</option>
              <option value="false">Inactive</option>
            </Select>
          </div>
          <Input
            label="Phone"
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
          />
          {form.role === 'driver' ? (
            <Input
              label="Driver License Number"
              value={form.licenseNumber}
              onChange={(e) => setForm({ ...form, licenseNumber: e.target.value })}
            />
          ) : null}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12 }}>
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saveMutation.isPending}>
              {editing ? 'Save User' : 'Create User'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function SettingsPage() {
  const { user, refreshProfile } = useAuth();
  const [profile, setProfile] = useState({ name: user?.name || '', phone: user?.phone || '' });
  const [passwords, setPasswords] = useState({ currentPassword: '', newPassword: '' });

  useEffect(() => {
    if (user) {
      setProfile({ name: user.name || '', phone: user.phone || '' });
    }
  }, [user]);
  const [sysForm, setSysForm] = useState({
    schoolName: '',
    supportEmail: '',
    supportPhone: '',
    delayAlertThresholdMinutes: 5
  });
  const [banner, setBanner] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [profileErrors, setProfileErrors] = useState({});
  const [passwordErrors, setPasswordErrors] = useState({});
  const [sysErrors, setSysErrors] = useState({});

  const isAdminOrManager = ['manager', 'admin'].includes(user?.role);

  const settingsQuery = useQuery({
    queryKey: ['system-settings'],
    enabled: isAdminOrManager,
    queryFn: async () => (await api.get('/settings')).data.data
  });

  useEffect(() => {
    if (settingsQuery.data) {
      setSysForm({
        schoolName: settingsQuery.data.schoolName || '',
        supportEmail: settingsQuery.data.supportEmail || '',
        supportPhone: settingsQuery.data.supportPhone || '',
        delayAlertThresholdMinutes: settingsQuery.data.delayAlertThresholdMinutes ?? 5
      });
    }
  }, [settingsQuery.data]);

  const profileMutation = useMutation({
    mutationFn: () => api.patch('/auth/me', profile),
    onSuccess: async () => {
      await refreshProfile();
      setErrorMsg('');
      setBanner('Profile updated.');
    },
    onError: (err) => setErrorMsg(getApiErrorMessage(err))
  });

  const passwordMutation = useMutation({
    mutationFn: async () => {
      if (passwords.newPassword.length < 8 || !/[A-Z]/.test(passwords.newPassword) || !/[a-z]/.test(passwords.newPassword) || !/[0-9]/.test(passwords.newPassword)) {
        throw new Error('Use 8+ characters with uppercase, lowercase, and a number.');
      }
      const auth = requireFirebaseAuth();
      const currentUser = auth.currentUser;
      if (!currentUser?.email) throw new Error('Please sign in again before changing your password.');
      await reauthenticateWithCredential(currentUser, EmailAuthProvider.credential(currentUser.email, passwords.currentPassword));
      await updatePassword(currentUser, passwords.newPassword);
    },
    onSuccess: () => {
      setErrorMsg('');
      setPasswords({ currentPassword: '', newPassword: '' });
      setBanner('Password changed successfully.');
    },
    onError: (err) => setErrorMsg(getFirebaseAuthMessage(err))
  });

  const sysMutation = useMutation({
    mutationFn: () => api.patch('/settings', sysForm),
    onSuccess: () => {
      setErrorMsg('');
      setBanner('Platform settings saved.');
    },
    onError: (err) => setErrorMsg(getApiErrorMessage(err))
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <p className="page-eyebrow">
            <span className="status-dot status-dot-green" aria-hidden="true" />
            Preferences
          </p>
          <h1 className="page-title">Account &amp; System Settings</h1>
          <p className="page-subtitle">
            Manage your profile identity, password security, and school fleet thresholds.
          </p>
        </div>
      </div>

      <Card tone="tint" style={{ padding: 18 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 14
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <ProfileAvatar user={user} size="lg" editable onUpdated={refreshProfile} />
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Badge tone={ROLE_BADGE_TONE[user?.role] || 'tint'}>{user?.role || 'member'}</Badge>
            <Badge status="active">Signed in</Badge>
          </div>
        </div>
      </Card>

      <SuccessBanner message={banner} onDismiss={() => setBanner('')} />
      {errorMsg ? <ErrorState message={errorMsg} /> : null}

      <div className="grid-2">
        <Card>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
            <span
              aria-hidden="true"
              style={{
                width: 34,
                height: 34,
                borderRadius: 10,
                backgroundColor: 'var(--emerald-surface)',
                color: 'var(--emerald-ink)',
                display: 'grid',
                placeItems: 'center'
              }}
            >
              <User size={16} />
            </span>
            <h2 className="font-display" style={{ margin: 0, fontSize: '1.15rem', fontWeight: 500 }}>
              Profile Details
            </h2>
          </div>
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              if (profile.name.trim().length < 2) {
                setProfileErrors({ name: 'Enter your full name (at least 2 characters).' });
                return;
              }
              setProfileErrors({});
              profileMutation.mutate();
            }}
            style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
          >
            <Input
              label="Full Name"
              error={profileErrors.name}
              value={profile.name}
              onChange={(e) => {
                setProfile({ ...profile, name: e.target.value });
                if (profileErrors.name) setProfileErrors({});
              }}
            />
            <Input label="Email" value={user?.email || ''} disabled />
            <Input
              label="Phone"
              value={profile.phone}
              onChange={(e) => setProfile({ ...profile, phone: e.target.value })}
            />
            <div>
              <Button type="submit" loading={profileMutation.isPending}>
                Save Profile
              </Button>
            </div>
          </form>
        </Card>

        <Card>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
            <span
              aria-hidden="true"
              style={{
                width: 34,
                height: 34,
                borderRadius: 10,
                backgroundColor: 'var(--amber-surface)',
                color: 'var(--amber-ink)',
                display: 'grid',
                placeItems: 'center'
              }}
            >
              <KeyRound size={16} />
            </span>
            <h2 className="font-display" style={{ margin: 0, fontSize: '1.15rem', fontWeight: 500 }}>
              Change Password
            </h2>
          </div>
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              const nextErrors = {};
              if (!passwords.currentPassword) nextErrors.currentPassword = 'Enter your current password.';
              if (passwords.newPassword.length < 8 || !/[A-Z]/.test(passwords.newPassword) || !/[a-z]/.test(passwords.newPassword) || !/[0-9]/.test(passwords.newPassword)) {
                nextErrors.newPassword = 'Use 8+ characters with uppercase, lowercase, and a number.';
              }
              setPasswordErrors(nextErrors);
              if (Object.keys(nextErrors).length > 0) return;
              passwordMutation.mutate();
            }}
            style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
          >
            <Input
              label="Current Password"
              type="password"
              required
              error={passwordErrors.currentPassword}
              value={passwords.currentPassword}
              onChange={(e) => {
                setPasswords({ ...passwords, currentPassword: e.target.value });
                if (passwordErrors.currentPassword) setPasswordErrors((prev) => ({ ...prev, currentPassword: '' }));
              }}
            />
            <Input
              label="New Password"
              type="password"
              required
              error={passwordErrors.newPassword}
              value={passwords.newPassword}
              onChange={(e) => {
                setPasswords({ ...passwords, newPassword: e.target.value });
                if (passwordErrors.newPassword) setPasswordErrors((prev) => ({ ...prev, newPassword: '' }));
              }}
            />
            <div>
              <Button type="submit" variant="secondary" loading={passwordMutation.isPending}>
                Update Password
              </Button>
            </div>
          </form>
        </Card>
      </div>

      {isAdminOrManager ? (
        <Card>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 12,
              marginBottom: 16
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span
                aria-hidden="true"
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 10,
                  backgroundColor: 'var(--primary-fixed)',
                  color: 'var(--primary)',
                  display: 'grid',
                  placeItems: 'center'
                }}
              >
                <SlidersHorizontal size={16} />
              </span>
              <h2 className="font-display" style={{ margin: 0, fontSize: '1.15rem', fontWeight: 500 }}>
                School &amp; Fleet Thresholds
              </h2>
            </div>
            <Badge tone={user?.role === 'admin' ? 'green' : 'tint'}>
              {user?.role === 'admin' ? 'Admin Editable' : 'Read-Only View'}
            </Badge>
          </div>
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              const nextErrors = {};
              if (sysForm.schoolName.trim().length < 2) nextErrors.schoolName = 'Enter a school name (at least 2 characters).';
              if (sysForm.supportEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(sysForm.supportEmail.trim())) {
                nextErrors.supportEmail = 'Enter a valid email address.';
              }
              const threshold = Number(sysForm.delayAlertThresholdMinutes);
              if (!Number.isFinite(threshold) || threshold < 1 || threshold > 120) {
                nextErrors.delayAlertThresholdMinutes = 'Enter a value between 1 and 120 minutes.';
              }
              setSysErrors(nextErrors);
              if (Object.keys(nextErrors).length > 0) return;
              sysMutation.mutate();
            }}
            style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
          >
            <div className="grid-2">
              <Input
                label="School Name"
                disabled={user?.role !== 'admin'}
                error={sysErrors.schoolName}
                value={sysForm.schoolName}
                onChange={(e) => {
                  setSysForm({ ...sysForm, schoolName: e.target.value });
                  if (sysErrors.schoolName) setSysErrors((prev) => ({ ...prev, schoolName: '' }));
                }}
              />
              <Input
                label="Transport Support Email"
                placeholder="school@example.in"
                disabled={user?.role !== 'admin'}
                error={sysErrors.supportEmail}
                value={sysForm.supportEmail}
                onChange={(e) => {
                  setSysForm({ ...sysForm, supportEmail: e.target.value });
                  if (sysErrors.supportEmail) setSysErrors((prev) => ({ ...prev, supportEmail: '' }));
                }}
              />
            </div>
            <div className="grid-2">
              <Input
                label="Delay Alert Threshold (minutes)"
                type="number"
                disabled={user?.role !== 'admin'}
                error={sysErrors.delayAlertThresholdMinutes}
                value={sysForm.delayAlertThresholdMinutes}
                onChange={(e) => {
                  setSysForm({ ...sysForm, delayAlertThresholdMinutes: Number(e.target.value) });
                  if (sysErrors.delayAlertThresholdMinutes) setSysErrors((prev) => ({ ...prev, delayAlertThresholdMinutes: '' }));
                }}
              />
            </div>
            {user?.role === 'admin' ? (
              <div>
                <Button type="submit" loading={sysMutation.isPending}>
                  Save System Settings
                </Button>
              </div>
            ) : (
              <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                Only Admin accounts can modify global school settings.
              </p>
            )}
          </form>
        </Card>
      ) : null}
    </div>
  );
}
