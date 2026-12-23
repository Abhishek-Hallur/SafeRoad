import { Suspense, lazy } from 'react';
import { Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { AppShell } from './components/AppShell.jsx';
import { ProtectedRoute, getHomeRouteForRole } from './components/ProtectedRoute.jsx';
import { LoadingState } from './components/StateBlocks.jsx';
import { useAuth } from './context/AuthContext.jsx';

// Fetch only the requested screen's code alongside Firebase session restoration.
// ProtectedRoute still controls rendering and all private data requests.
function initialPage(path, load) {
  if (path.test(window.location.pathname)) load().catch(() => {});
  return lazy(load);
}

const LandingPage = initialPage(/^\/$/, () =>
  import('./pages/LandingPage.jsx').then((m) => ({ default: m.LandingPage }))
);
const LoginPage = initialPage(/^\/(login|register|forgot-password|reset-password)(\/|$)/, () =>
  import('./pages/AuthPages.jsx').then((m) => ({ default: m.LoginPage }))
);
const RegisterPage = lazy(() =>
  import('./pages/AuthPages.jsx').then((m) => ({ default: m.RegisterPage }))
);
const ForgotPasswordPage = lazy(() =>
  import('./pages/AuthPages.jsx').then((m) => ({ default: m.ForgotPasswordPage }))
);
const ResetPasswordPage = lazy(() =>
  import('./pages/AuthPages.jsx').then((m) => ({ default: m.ResetPasswordPage }))
);

const ParentDashboardPage = initialPage(/^\/(parent|student)\/(dashboard|location)\/?$/, () =>
  import('./pages/ParentDashboardPage.jsx').then((m) => ({ default: m.ParentDashboardPage }))
);
const ParentComplaintsScreen = lazy(() =>
  import('./pages/ParentScreens.jsx').then((m) => ({ default: m.ParentComplaintsScreen }))
);
const ParentProfileScreen = lazy(() =>
  import('./pages/ParentScreens.jsx').then((m) => ({ default: m.ParentProfileScreen }))
);

const DriverNavigationScreen = initialPage(/^\/driver\//, () =>
  import('./pages/DriverScreens.jsx').then((m) => ({ default: m.DriverNavigationScreen }))
);
const DriverIssuesScreen = lazy(() =>
  import('./pages/DriverScreens.jsx').then((m) => ({ default: m.DriverIssuesScreen }))
);
const DriverProfileScreen = lazy(() =>
  import('./pages/DriverScreens.jsx').then((m) => ({ default: m.DriverProfileScreen }))
);

const AdminBusesScreen = lazy(() =>
  import('./pages/AdminScreens.jsx').then((m) => ({ default: m.AdminBusesScreen }))
);
const AdminStudentsScreen = lazy(() =>
  import('./pages/AdminScreens.jsx').then((m) => ({ default: m.AdminStudentsScreen }))
);
const AdminIssuesScreen = lazy(() =>
  import('./pages/AdminScreens.jsx').then((m) => ({ default: m.AdminIssuesScreen }))
);
const DashboardPage = initialPage(/^\/dashboard\/?$/, () =>
  import('./pages/DashboardPage.jsx').then((m) => ({ default: m.DashboardPage }))
);

const BusesPage = initialPage(/^\/buses\/?$/, () =>
  import('./pages/BusesPage.jsx').then((m) => ({ default: m.BusesPage }))
);
const RoutesPage = initialPage(/^\/routes(\/|$)/, () =>
  import('./pages/RoutesPage.jsx').then((m) => ({ default: m.RoutesPage }))
);
const RouteDetailPage = lazy(() =>
  import('./pages/RoutesPage.jsx').then((m) => ({ default: m.RouteDetailPage }))
);
const TripsPage = lazy(() =>
  import('./pages/TripsPage.jsx').then((m) => ({ default: m.TripsPage }))
);
const TripDetailPage = lazy(() =>
  import('./pages/TripsPage.jsx').then((m) => ({ default: m.TripDetailPage }))
);
const StudentsPage = initialPage(/^\/roster\/?$/, () =>
  import('./pages/StudentsPage.jsx').then((m) => ({ default: m.StudentsPage }))
);
const DriversPage = lazy(() =>
  import('./pages/DriversPage.jsx').then((m) => ({ default: m.DriversPage }))
);
const AdminUsersPage = lazy(() =>
  import('./pages/AdminAndSettingsPages.jsx').then((m) => ({ default: m.AdminUsersPage }))
);
const SettingsPage = lazy(() =>
  import('./pages/AdminAndSettingsPages.jsx').then((m) => ({ default: m.SettingsPage }))
);
const NotificationsPage = lazy(() =>
  import('./pages/IncidentsAndNotificationsPages.jsx').then((m) => ({ default: m.NotificationsPage }))
);
const IncidentsPage = lazy(() =>
  import('./pages/IncidentsAndNotificationsPages.jsx').then((m) => ({ default: m.IncidentsPage }))
);
const TrackingPage = lazy(() =>
  import('./pages/TrackingPage.jsx').then((m) => ({ default: m.TrackingPage }))
);
const AccountStatusPage = lazy(() =>
  import('./pages/AccountApprovalPages.jsx').then((m) => ({ default: m.AccountStatusPage }))
);
const AccountApprovalsPage = lazy(() =>
  import('./pages/AccountApprovalPages.jsx').then((m) => ({ default: m.AccountApprovalsPage }))
);

function PublicOnly({ children }) {
  const { isAuthenticated, user, isInitializing } = useAuth();
  if (isInitializing) {
    return (
      <div style={{ padding: '48px 16px', maxWidth: 480, margin: '0 auto' }}>
        <LoadingState rows={3} label="Checking session" />
      </div>
    );
  }
  if (isAuthenticated) return <Navigate to={getHomeRouteForRole(user?.role, user?.approvalStatus)} replace />;
  return children;
}

function PortalLoginRoute() {
  const { portal } = useParams();
  if (!['parent', 'driver'].includes(portal)) return <Navigate to="/login/parent" replace />;
  return <PublicOnly><LoginPage key={portal} portal={portal} /></PublicOnly>;
}

function RouteSuspense({ children }) {
  const { pathname } = useLocation();
  return (
    <Suspense
      key={pathname}
      fallback={
        <div style={{ padding: '32px 16px', maxWidth: 640, margin: '0 auto' }}>
          <LoadingState rows={3} label="Loading screen" />
        </div>
      }
    >
      {children}
    </Suspense>
  );
}

export default function App() {
  return (
    <Suspense
      fallback={
        <div style={{ padding: '32px 16px', maxWidth: 640, margin: '0 auto' }}>
          <LoadingState rows={3} label="Loading screen" />
        </div>
      }
    >
      <Routes>
        <Route
          path="/"
          element={
            <RouteSuspense>
              <PublicOnly>
                <LandingPage />
              </PublicOnly>
            </RouteSuspense>
          }
        />
        <Route path="/login" element={<Navigate to="/login/parent" replace />} />
        <Route path="/login/:portal" element={<RouteSuspense><PortalLoginRoute /></RouteSuspense>} />
        <Route path="/register" element={<Navigate to="/register/parent" replace />} />
        {['parent', 'driver'].map((portal) => (
          <Route key={portal} path={`/register/${portal}`} element={<RouteSuspense><PublicOnly><RegisterPage key={portal} portal={portal} /></PublicOnly></RouteSuspense>} />
        ))}
        <Route path="/forgot-password" element={<RouteSuspense><PublicOnly><ForgotPasswordPage /></PublicOnly></RouteSuspense>} />
        <Route path="/reset-password" element={<RouteSuspense><PublicOnly><ResetPasswordPage /></PublicOnly></RouteSuspense>} />
        <Route path="/account-status" element={<RouteSuspense><ProtectedRoute><AccountStatusPage /></ProtectedRoute></RouteSuspense>} />

        <Route
          element={
            <ProtectedRoute>
              <AppShell />
            </ProtectedRoute>
          }
        >
          <Route path="/notifications" element={<NotificationsPage />} />
          <Route path="/incidents" element={<IncidentsPage />} />
          <Route path="/tracking" element={<TrackingPage />} />
          <Route
            path="/dashboard"
            element={
              <ProtectedRoute allowedRoles={['manager', 'admin']}>
                <DashboardPage />
              </ProtectedRoute>
            }
          />

          {/* Parent */}
          <Route
            path="/parent/dashboard"
            element={
              <ProtectedRoute allowedRoles={['parent']}>
                <ParentDashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/student/dashboard"
            element={
              <ProtectedRoute allowedRoles={['student']}>
                <ParentDashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/parent/location"
            element={
              <ProtectedRoute allowedRoles={['parent', 'student']}>
                <ParentDashboardPage showMap />
              </ProtectedRoute>
            }
          />
          <Route
            path="/parent/complaints"
            element={
              <ProtectedRoute allowedRoles={['parent', 'student']}>
                <ParentComplaintsScreen />
              </ProtectedRoute>
            }
          />
          <Route
            path="/parent/profile"
            element={
              <ProtectedRoute allowedRoles={['parent', 'student']}>
                <ParentProfileScreen />
              </ProtectedRoute>
            }
          />

          {/* Driver */}
          <Route
            path="/driver/navigation"
            element={
              <ProtectedRoute allowedRoles={['driver']}>
                <DriverNavigationScreen />
              </ProtectedRoute>
            }
          />
          <Route
            path="/driver/issues"
            element={
              <ProtectedRoute allowedRoles={['driver']}>
                <DriverIssuesScreen />
              </ProtectedRoute>
            }
          />
          <Route
            path="/driver/profile"
            element={
              <ProtectedRoute allowedRoles={['driver']}>
                <DriverProfileScreen />
              </ProtectedRoute>
            }
          />

          {/* Administrator & Manager */}
          <Route
            path="/admin/buses"
            element={
              <ProtectedRoute allowedRoles={['manager', 'admin']}>
                <AdminBusesScreen />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/students"
            element={
              <ProtectedRoute allowedRoles={['manager', 'admin']}>
                <AdminStudentsScreen />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/issues"
            element={
              <ProtectedRoute allowedRoles={['manager', 'admin']}>
                <AdminIssuesScreen />
              </ProtectedRoute>
            }
          />
          <Route
            path="/buses"
            element={
              <ProtectedRoute allowedRoles={['manager', 'admin']}>
                <BusesPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/routes"
            element={
              <ProtectedRoute allowedRoles={['manager', 'admin']}>
                <RoutesPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/routes/:id"
            element={
              <ProtectedRoute allowedRoles={['manager', 'admin']}>
                <RouteDetailPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/trips"
            element={
              <ProtectedRoute allowedRoles={['driver', 'manager', 'admin']}>
                <TripsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/trips/:id"
            element={
              <ProtectedRoute allowedRoles={['driver', 'manager', 'admin']}>
                <TripDetailPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/roster"
            element={
              <ProtectedRoute allowedRoles={['manager', 'admin']}>
                <StudentsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/drivers"
            element={
              <ProtectedRoute allowedRoles={['manager', 'admin']}>
                <DriversPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/users"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <AdminUsersPage />
              </ProtectedRoute>
            }
          />
          <Route path="/approvals" element={<ProtectedRoute allowedRoles={['manager', 'admin']}><AccountApprovalsPage /></ProtectedRoute>} />
          <Route
            path="/settings"
            element={
              <ProtectedRoute allowedRoles={['manager', 'admin']}>
                <SettingsPage />
              </ProtectedRoute>
            }
          />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}
