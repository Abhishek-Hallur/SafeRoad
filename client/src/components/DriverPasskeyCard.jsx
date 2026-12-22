import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Fingerprint, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { startRegistration } from '@simplewebauthn/browser';
import { api, getApiErrorMessage } from '../api/client.js';
import { Button } from './Button.jsx';
import { Card } from './Card.jsx';
import { Input } from './FormFields.jsx';
import { ErrorState, LoadingState } from './StateBlocks.jsx';

export function DriverPasskeyCard() {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const query = useQuery({
    queryKey: ['driver', 'passkeys'],
    queryFn: async () => (await api.get('/auth/passkeys')).data.data
  });
  const addMutation = useMutation({
    mutationFn: async () => {
      const response = await api.post('/auth/passkeys/registration/options');
      const { options, challengeToken } = response.data.data;
      const credential = await startRegistration({ optionsJSON: options });
      return api.post('/auth/passkeys/registration/verify', {
        challengeToken,
        credential,
        name: name.trim() || undefined
      });
    },
    onSuccess: () => {
      setName('');
      queryClient.invalidateQueries({ queryKey: ['driver', 'passkeys'] });
    }
  });
  const removeMutation = useMutation({
    mutationFn: (credentialId) => api.delete(`/auth/passkeys/${encodeURIComponent(credentialId)}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['driver', 'passkeys'] })
  });

  return (
    <Card>
      <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
        <Fingerprint size={22} aria-hidden="true" />
        <div>
          <h2 style={{ margin: '0 0 4px' }}>Set up trip check-in on this phone</h2>
          <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: 'var(--text-caption)' }}>
            Set up face, fingerprint, or your phone PIN. You will use it to check in when a trip starts and check out when it ends. SafeRoad does not save your face or fingerprint.
          </p>
        </div>
      </div>
      {query.isLoading ? <LoadingState rows={1} label="Loading saved devices" /> : null}
      {query.isError ? <ErrorState title="Could not load devices" message={getApiErrorMessage(query.error)} onRetry={() => query.refetch()} /> : null}
      {query.data?.length ? (
        <ul style={{ listStyle: 'none', padding: 0, margin: '14px 0', display: 'grid', gap: 8 }}>
          {query.data.map((item) => (
            <li key={item.credentialId} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: 10, background: 'var(--bg-low)', borderRadius: 'var(--radius-control)' }}>
              <span><strong>{item.name}</strong><small style={{ display: 'block', color: 'var(--text-muted)' }}>{item.createdAt ? new Date(item.createdAt).toLocaleDateString('en-IN') : 'Saved device'}</small></span>
              <Button type="button" size="sm" variant="ghost" aria-label={`Remove ${item.name}`} loading={removeMutation.isPending} onClick={() => removeMutation.mutate(item.credentialId)}><Trash2 size={15} /> Remove</Button>
            </li>
          ))}
        </ul>
      ) : null}
      {addMutation.isError ? <ErrorState title="Could not set up this phone" message={addMutation.error?.name === 'NotAllowedError' ? 'Setup was cancelled. Try again when you are ready.' : getApiErrorMessage(addMutation.error, 'Use a supported phone or browser, then try again.')} /> : null}
      {removeMutation.isError ? <ErrorState message={getApiErrorMessage(removeMutation.error, 'Could not remove this device.')} /> : null}
      <div style={{ display: 'flex', alignItems: 'end', gap: 8, flexWrap: 'wrap', marginTop: 14 }}>
        <div style={{ flex: '1 1 180px' }}><Input label="Phone name (optional)" value={name} maxLength={60} onChange={(event) => setName(event.target.value)} placeholder="My phone" /></div>
        <Button type="button" loading={addMutation.isPending} onClick={() => addMutation.mutate()}><Fingerprint size={16} /> Set up this phone</Button>
      </div>
    </Card>
  );
}
