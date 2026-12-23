import { useMutation } from '@tanstack/react-query';
import { EmailAuthProvider, reauthenticateWithCredential, updatePassword } from 'firebase/auth';
import { KeyRound } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { getFirebaseAuthMessage, requireFirebaseAuth } from '../firebase.js';
import { Button } from './Button.jsx';
import { Card } from './Card.jsx';
import { Input } from './FormFields.jsx';
import { ErrorState, SuccessBanner } from './StateBlocks.jsx';

export function ChangePasswordCard() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [banner, setBanner] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const timerRef = useRef(null);
  const loginRoute = user?.role === 'driver' ? '/login/driver' : '/login/parent';

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const mutation = useMutation({
    mutationFn: async () => {
      setErrorMsg('');
      setBanner('');
      if (newPassword.length < 8 || !/[A-Z]/.test(newPassword) || !/[a-z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
        throw new Error('Use 8+ characters with uppercase, lowercase, and a number.');
      }
      const auth = requireFirebaseAuth();
      const user = auth.currentUser;
      if (!user?.email) throw new Error('Please sign in again before changing your password.');
      await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, currentPassword));
      await updatePassword(user, newPassword);
      return { data: { data: { message: 'Password updated successfully.' } } };
    },
    onSuccess: (res) => {
      setCurrentPassword('');
      setNewPassword('');
      setBanner(res.data?.data?.message || 'Password updated. Please sign in again.');
      timerRef.current = setTimeout(async () => {
        await logout();
        navigate(loginRoute, { replace: true });
      }, 1600);
    },
    onError: (err) => setErrorMsg(getFirebaseAuthMessage(err))
  });

  return (
    <Card>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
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
        <h2 style={{ margin: 0 }}>Change password</h2>
      </div>

      <SuccessBanner message={banner} onDismiss={() => setBanner('')} />
      {errorMsg ? (
        <div style={{ marginBottom: 12 }}>
          <ErrorState title="Password update failed" message={errorMsg} />
        </div>
      ) : null}

      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          const nextErrors = {};
          if (!currentPassword) nextErrors.currentPassword = 'Enter your current password.';
          if (!newPassword) {
            nextErrors.newPassword = 'Enter a new password.';
          } else if (newPassword.length < 8 || !/[A-Z]/.test(newPassword) || !/[a-z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
            nextErrors.newPassword = 'Use 8+ characters with uppercase, lowercase, and a number.';
          }
          setFieldErrors(nextErrors);
          if (Object.keys(nextErrors).length > 0) return;
          mutation.mutate();
        }}
        style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
      >
        <Input
          label="Current password"
          type="password"
          required
          error={fieldErrors.currentPassword}
          value={currentPassword}
          onChange={(e) => {
            setCurrentPassword(e.target.value);
            if (fieldErrors.currentPassword) setFieldErrors((prev) => ({ ...prev, currentPassword: '' }));
          }}
        />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <Input
            label="New password"
            type="password"
            required
            error={fieldErrors.newPassword}
            value={newPassword}
            onChange={(e) => {
              setNewPassword(e.target.value);
              if (fieldErrors.newPassword) setFieldErrors((prev) => ({ ...prev, newPassword: '' }));
            }}
          />
          <span style={{ fontSize: 'var(--text-caption)', color: 'var(--text-muted)' }}>
            Use 8+ characters with uppercase, lowercase, and a number.
          </span>
        </div>
        <Button
          type="submit"
          variant="secondary"
          loading={mutation.isPending}
          style={{ alignSelf: 'flex-start' }}
        >
          Update password
        </Button>
      </form>
    </Card>
  );
}
