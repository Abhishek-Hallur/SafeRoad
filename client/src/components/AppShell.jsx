import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  Bell,
  Bus,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  MapPin,
  Navigation,
  Route as RouteIcon,
  Settings,
  Shield,
  User,
  Users,
  UserCheck
} from 'lucide-react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { api } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { Button } from './Button.jsx';
import { ProfileAvatar } from './ProfileAvatar.jsx';
import { ThemeToggle } from './ThemeToggle.jsx';

const ADMIN_SECONDARY_TABS = [
  { to: '/buses', label: 'Buses', icon: Bus },
  { to: '/routes', label: 'Routes', icon: RouteIcon },
  { to: '/trips', label: 'Trips', icon: ClipboardList },
  { to: '/roster', label: 'Students', icon: Users },
  { to: '/drivers', label: 'Drivers', icon: User },
  { to: '/settings', label: 'Settings', icon: Settings },
  { to: '/approvals', label: 'Sign-up requests', icon: UserCheck }
];

const ROLE_CONFIG = {
  parent: {
    themeKey: 'parent',
    label: 'Parent',
    profilePath: '/parent/profile',
    tabs: [
      { to: '/parent/dashboard', label: 'Bus updates', icon: LayoutDashboard },
      { to: '/parent/location', label: 'Find my bus', icon: MapPin },
      { to: '/parent/complaints', label: 'Report a problem', icon: AlertTriangle },
      { to: '/parent/profile', label: 'Profile', icon: User }
    ]
  },
  student: {
    themeKey: 'parent',
    label: 'College student',
    profilePath: '/parent/profile',
    tabs: [
      { to: '/student/dashboard', label: 'My bus', icon: LayoutDashboard },
      { to: '/parent/location', label: 'Find my bus', icon: MapPin },
      { to: '/parent/complaints', label: 'Report a problem', icon: AlertTriangle },
      { to: '/parent/profile', label: 'Profile', icon: User }
    ]
  },
  driver: {
    themeKey: 'driver',
    label: 'Driver',
    profilePath: '/driver/profile',
    tabs: [
      { to: '/driver/navigation', label: 'My bus', icon: Navigation },
      { to: '/driver/issues', label: 'Report a problem', icon: AlertTriangle },
      { to: '/driver/profile', label: 'Profile', icon: User }
    ]
  },
  manager: {
    themeKey: 'admin',
    label: 'Manager',
    profilePath: '/settings',
    tabs: [
      { to: '/dashboard', label: 'Home', icon: LayoutDashboard },
      { to: '/admin/buses', label: 'Bus map', icon: MapPin },
      { to: '/admin/students', label: 'Student pickup', icon: Users },
      { to: '/admin/issues', label: 'Safety reports', icon: AlertTriangle }
    ],
    extraTabs: ADMIN_SECONDARY_TABS
  },
  admin: {
    themeKey: 'admin',
    label: 'Admin',
    profilePath: '/settings',
    tabs: [
      { to: '/dashboard', label: 'Home', icon: LayoutDashboard },
      { to: '/admin/buses', label: 'Bus map', icon: MapPin },
      { to: '/admin/students', label: 'Student pickup', icon: Users },
      { to: '/admin/issues', label: 'Safety reports', icon: AlertTriangle }
    ],
    extraTabs: [
      ...ADMIN_SECONDARY_TABS.slice(0, 4),
      ADMIN_SECONDARY_TABS[4],
      { to: '/users', label: 'Users', icon: Shield },
      ADMIN_SECONDARY_TABS[5],
      ADMIN_SECONDARY_TABS[6]
    ]
  }
};

export function AppShell() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const config = ROLE_CONFIG[user?.role] || ROLE_CONFIG.parent;
  const desktopTabs = config.tabs;

  const unreadQuery = useQuery({
    queryKey: ['notifications', 'unread-badge'],
    queryFn: async () => (await api.get('/notifications', { params: { limit: 1 } })).data,
    refetchInterval: 15000
  });
  const unreadCount = unreadQuery.data?.meta?.unreadCount ?? 0;

  async function handleLogout() {
    await logout();
    navigate('/login');
  }

  return (
    <div className="mobile-shell" data-role={config.themeKey}>
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>

      <header className="role-topbar">
        <div className="role-topbar-inner">
          <div className="role-brand">
            <span className="role-brand-mark" aria-hidden="true">
              <Bus size={16} strokeWidth={1.75} />
            </span>
            <span className="font-display" style={{ fontWeight: 700, fontSize: '1.05rem' }}>
              SafeRoad
            </span>
            <span className="role-pill">{config.label}</span>
          </div>

          <div className="topbar-actions">
            <ThemeToggle showLabel />

            <NavLink
              to="/notifications"
              className="btn btn-ghost icon-btn"
              aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : 'Notifications'}
              title="Notifications"
              style={{ position: 'relative' }}
            >
              <Bell size={18} strokeWidth={1.5} aria-hidden="true" />
              {unreadCount > 0 ? (
                <span
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    top: 6,
                    right: 6,
                    minWidth: 16,
                    height: 16,
                    padding: '0 4px',
                    borderRadius: 9999,
                    backgroundColor: 'var(--danger-btn-bg)',
                    color: '#ffffff',
                    fontSize: '0.68rem',
                    fontWeight: 700,
                    lineHeight: '16px',
                    textAlign: 'center'
                  }}
                >
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              ) : null}
            </NavLink>

            <Link
              to={config.profilePath}
              aria-label={`Account profile: ${user?.name || 'User'}`}
              title={user?.name || 'Profile'}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                minHeight: 44,
                minWidth: 44,
                padding: '2px 4px',
                borderRadius: 'var(--radius-control)'
              }}
            >
              <ProfileAvatar user={user} size="sm" interactive />
              <span
                className="hidden md:inline"
                style={{ fontSize: 'var(--text-label)', fontWeight: 500, color: 'var(--text-secondary)' }}
              >
                {user?.name}
              </span>
            </Link>

            <Button
              variant="ghost"
              size="sm"
              className="btn-pill sm:px-4"
              onClick={handleLogout}
              aria-label="Sign out"
            >
              <LogOut size={16} strokeWidth={1.5} aria-hidden="true" />
              <span className="hidden sm:inline">Sign out</span>
            </Button>
          </div>
        </div>
      </header>

      <nav className="desktop-tabs" aria-label="Primary navigation">
        <div className="desktop-tabs-inner">
          {desktopTabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <NavLink
                key={tab.to}
                to={tab.to}
                className={({ isActive }) => `desktop-tab-link ${isActive ? 'active' : ''}`}
              >
                <Icon size={16} strokeWidth={1.6} aria-hidden="true" />
                <span>{tab.label}</span>
              </NavLink>
            );
          })}
        </div>
      </nav>

      <main id="main-content" tabIndex={-1} className="app-main">
        {config.extraTabs ? (
          <nav className="admin-subnav-bar" aria-label="Fleet management navigation">
            <span className="admin-subnav-label">School bus service</span>
            {config.extraTabs.map((tab) => {
              const Icon = tab.icon;
              return (
                <NavLink
                  key={tab.to}
                  to={tab.to}
                  className={({ isActive }) => `admin-subnav-pill ${isActive ? 'active' : ''}`}
                >
                  <Icon size={15} strokeWidth={1.75} aria-hidden="true" />
                  <span>{tab.label}</span>
                </NavLink>
              );
            })}
          </nav>
        ) : null}

        <Outlet />
      </main>

      <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
        {config.tabs.map((tab) => {
          const Icon = tab.icon;
          return (
            <NavLink
              key={tab.to}
              to={tab.to}
              className={({ isActive }) => `mobile-bottom-link ${isActive ? 'active' : ''}`}
            >
              <Icon size={18} strokeWidth={1.75} aria-hidden="true" />
              <span>{tab.label}</span>
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
}
