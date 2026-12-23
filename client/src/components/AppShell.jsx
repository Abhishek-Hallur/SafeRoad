import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { SchoolShell } from './SchoolShell.jsx';

export function AppShell() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname, search]);

  const unreadQuery = useQuery({
    queryKey: ['notifications', 'unread-badge'],
    queryFn: async () => (await api.get('/notifications', { params: { view: 'unread-count', limit: 1 } })).data,
    refetchInterval: 30000
  });
  const unreadCount = unreadQuery.data?.meta?.unreadCount ?? 0;

  async function handleLogout() {
    await logout();
    navigate(user?.role === 'driver' ? '/login/driver' : '/login/parent', { replace: true });
  }

  return <SchoolShell user={user} onLogout={handleLogout} unread={unreadCount} />;
}
