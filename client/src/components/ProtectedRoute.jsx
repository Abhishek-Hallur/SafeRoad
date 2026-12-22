import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { LoadingState } from './StateBlocks.jsx';

export function getHomeRouteForRole(role, approvalStatus = 'approved') {
  if (approvalStatus !== 'approved') return '/account-status';
  if (role === 'student') return '/student/dashboard';
  if (role === 'parent') return '/parent/dashboard';
  if (role === 'driver') return '/driver/navigation';
  return '/dashboard';
}

function getLoginRouteForPath(pathname, allowedRoles) {
  if (allowedRoles?.length === 1) return allowedRoles[0] === 'student' ? '/login/parent' : `/login/${allowedRoles[0]}`;
  if (allowedRoles?.includes('admin') && !allowedRoles.includes('driver')) return '/login/admin';
  if (allowedRoles?.includes('driver')) return '/login/driver';
  if (pathname.startsWith('/driver')) return '/login/driver';
  if (pathname.startsWith('/parent')) return '/login/parent';
  if (pathname.startsWith('/admin') || ['/dashboard', '/buses', '/routes', '/roster', '/drivers', '/users', '/settings', '/approvals'].includes(pathname)) return '/login/admin';
  return '/login/parent';
}

export function ProtectedRoute({ allowedRoles, children }) {
  const { user, isAuthenticated, isInitializing } = useAuth();
  const location = useLocation();

  if (isInitializing) {
    return (
      <div style={{ padding: '48px 16px', maxWidth: 480, margin: '0 auto' }}>
        <LoadingState rows={3} label="Loading SafeRoad" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to={getLoginRouteForPath(location.pathname, allowedRoles)} state={{ from: location }} replace />;
  }

  const approvalStatus = user.approvalStatus || 'approved';
  if (approvalStatus !== 'approved' && location.pathname !== '/account-status') {
    return <Navigate to="/account-status" replace />;
  }
  if (approvalStatus === 'approved' && location.pathname === '/account-status') {
    return <Navigate to={getHomeRouteForRole(user.role, user.approvalStatus)} replace />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to={getHomeRouteForRole(user.role, user.approvalStatus)} replace />;
  }

  return children;
}
