import { Bell, BusFront, ClipboardList, House, MapPinned, Users, UserCheck, MessageCircle, User } from 'lucide-react';
import { Suspense, useEffect, useRef } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { ThemeToggle } from './ThemeToggle.jsx';
import { ProfileAvatar } from './ProfileAvatar.jsx';
import { LoadingState } from './StateBlocks.jsx';
import '../styles/admin.css';

const adminTabs = [
  ['/dashboard', 'Home', House],
  ['/approvals', 'Requests', UserCheck],
  ['/roster', 'Students', Users],
  ['/buses', 'Buses', BusFront],
  ['/tracking', 'Live Map', MapPinned]
];
const transport = [['/buses', 'Buses'], ['/drivers', 'Drivers'], ['/routes', 'Routes'], ['/trips', 'Trips']];

const driverTabs = [
  ['/driver/navigation', 'My bus', BusFront],
  ['/trips', 'Trips', ClipboardList],
  ['/driver/issues', 'Get help', MessageCircle],
  ['/driver/profile', 'Profile', User]
];

export function SchoolShell({ user, onLogout, unread }) {
  const { pathname, search } = useLocation();
  const admin = ['admin', 'manager'].includes(user.role);
  const driver = user.role === 'driver';
  const child = new URLSearchParams(search).get('child');
  const suffix = child ? '?child=' + encodeURIComponent(child) : '';
  const tabs = admin ? adminTabs : driver ? driverTabs : [
    [(user.role === 'student' ? '/student/dashboard' : '/parent/dashboard') + suffix, 'Home', House],
    ['/parent/location' + suffix, 'Find my bus', MapPinned],
    ['/parent/complaints' + suffix, 'Get help', MessageCircle],
    ['/parent/profile' + suffix, 'Profile', User]
  ];
  const menu = useRef(null);
  const transportPage = admin && transport.some(([url]) => pathname === url || pathname.startsWith(url + '/'));

  useEffect(() => {
    const panel = menu.current;
    panel.open = false;
    const outside = event => {
      if (!panel.contains(event.target)) panel.open = false;
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [pathname, search]);

  return <div className={admin ? 'mobile-shell school' : 'mobile-shell school rider'} data-role={admin ? 'admin' : driver ? 'driver' : 'parent'}>
    <a href="#main-content" className="skip-link">Skip to content</a>
    <header className="school-header">
      <div className="school-bar">
        <Link to={tabs[0][0]} className="school-brand"><span><BusFront size={24} /></span>SafeRoad</Link>
        <nav className="school-nav" style={{ '--tabs': tabs.length }} aria-label="Main">
          {tabs.map(([url, label, Icon]) => (
            <NavLink key={url} to={url} className={({ isActive }) => isActive || (url === '/buses' && transportPage) ? 'chosen' : ''}>
              <Icon size={20} aria-hidden="true" />{label}
            </NavLink>
          ))}
        </nav>
        <div className="school-account">
          <ThemeToggle />
          <Link className="btn btn-ghost icon-btn" to="/notifications" aria-label={'Notifications, ' + unread + ' unread'}>
            <Bell size={21} />{unread > 0 && <i />}
          </Link>
          <details ref={menu} onKeyDown={event => {
            if (event.key === 'Escape') {
              menu.current.open = false;
              menu.current.querySelector('summary').focus();
            }
          }}>
            <summary aria-label="Account and settings"><ProfileAvatar user={user} size="sm" /></summary>
            <div className="school-menu">
              <strong>{user.name}</strong>
              {admin ? <Link to="/settings">Settings</Link> : <Link to={tabs.at(-1)[0]}>My profile</Link>}
              {user.role === 'admin' && <Link to="/users">Staff accounts</Link>}
              {admin && <Link to="/incidents">Reported problems</Link>}
              <button type="button" onClick={onLogout}>Sign out</button>
            </div>
          </details>
        </div>
      </div>
    </header>
    <main id="main-content" className="app-main" tabIndex={-1}>
      {transportPage && <nav className="school-subnav" aria-label="Transport">
        {transport.map(([url, label]) => <NavLink key={url} to={url}>{label}</NavLink>)}
      </nav>}
      <Suspense key={pathname} fallback={<LoadingState rows={3} label="Loading page" />}>
        <Outlet />
      </Suspense>
    </main>
  </div>;
}
