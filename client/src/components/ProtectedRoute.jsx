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

function getLoginRouteForPath(pathname, lastPortal) {
  return pathname.startsWith('/driver/') || lastPortal === 'driver' ? '/login/driver' : '/login/parent';
}

export function ProtectedRoute({ allowedRoles, children }) {
  const { user, lastPortal, isAuthenticated, isInitializing } = useAuth();
  const location = useLocation();

  if (isInitializing) {
    return (
      <div style={{ padding: '48px 16px', maxWidth: 480, margin: '0 auto' }}>
        <LoadingState rows={3} label="Loading SafeRoad" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to={getLoginRouteForPath(location.pathname, lastPortal)} state={{ from: location }} replace />;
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
