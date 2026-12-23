import { zodResolver } from '@hookform/resolvers/zod';
import { sendPasswordResetEmail } from 'firebase/auth';
import { ArrowLeft, Bus, Lock, Mail, Users } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { z } from 'zod';
import { applyApiErrorsToForm } from '../api/client.js';
import { Button } from '../components/Button.jsx';
import { Input } from '../components/FormFields.jsx';
import { ErrorState, SuccessBanner } from '../components/StateBlocks.jsx';
import { ThemeToggle } from '../components/ThemeToggle.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { firebaseAuth, getFirebaseAuthMessage, requireFirebaseAuth } from '../firebase.js';

const emailField = z.string().trim().min(1, 'Enter your email address').email('Enter a valid email address').toLowerCase();
const loginSchema = z.object({ email: emailField, password: z.string().min(1, 'Enter your password') });
const accountFields = {
  name: z.string().trim().min(2, 'Enter your full name').max(80),
  phone: z.string().trim().regex(/^(?:\+?91[ -]?)?[6-9]\d{4}[ -]?\d{5}$/, 'Enter a 10-digit mobile number'),
  email: emailField,
  consent: z.literal(true, { error: 'Tick the box to send your request' })
};

function MinimalAuthShell({ title, subtitle, children, audience = 'parent' }) {
  const driver = audience === 'driver';
  const Icon = driver ? Bus : Users;
  return (
    <div className="auth-minimal-screen" data-role={audience}>
      <header className="auth-experience__topbar">
        <Link to="/" className="role-brand" aria-label="SafeRoad home">
          <span className="role-brand-mark" aria-hidden="true"><Bus size={18} /></span>
          <span className="font-display auth-experience__brand">SafeRoad</span>
        </Link>
        <div className="auth-experience__top-actions">
          <Link to="/" aria-label="Back to home" className="auth-experience__back-link">
            <ArrowLeft size={18} aria-hidden="true" /> Home
          </Link>
          <ThemeToggle />
        </div>
      </header>
      <main className="auth-experience__layout">
        <aside className="auth-story-panel" aria-label={driver ? 'Driver' : 'Parent'}>
          <div className="auth-story-panel__content">
            <div className="auth-story-panel__eyebrow">
              <Icon size={18} aria-hidden="true" /> {driver ? 'Driver' : 'Parent'}
            </div>
            <h2 className="font-display">{driver ? 'Ready for your trip?' : 'Where is my child’s bus?'}</h2>
            <p>{driver ? 'See your stops, start your trip and mark who is on the bus.' : 'See the bus on the map and find out when your child gets on or off.'}</p>
          </div>
        </aside>
        <section className="auth-form-region" aria-labelledby="auth-form-title">
          <div className="auth-minimal-card">
            <h1 id="auth-form-title" className="font-display">{title}</h1>
            <p className="auth-form-subtitle">{subtitle}</p>
            {children}
          </div>
        </section>
      </main>
    </div>
  );
}

function GoogleButton({ onClick, busy, disabled }) {
  return (
    <Button type="button" variant="secondary" size="lg" loading={busy} disabled={disabled} onClick={onClick} style={{ width: '100%' }}>
      <span aria-hidden="true" style={{ fontWeight: 800, fontSize: 19, color: '#4285F4' }}>G</span>
      Continue with Google
    </Button>
  );
}

export function LoginPage({ portal }) {
  const { login, loginWithGoogle, getAuthErrorMessage } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const driver = portal === 'driver';
  const signup = '/register/' + portal;
  const { register, handleSubmit, watch, setValue, formState: { errors } } = useForm({ resolver: zodResolver(loginSchema) });

  async function signIn(values) {
    setError('');
    setBusy(true);
    try {
      // PublicOnly handles every successful login using the account returned by the server.
      if (values) await login(values);
      else await loginWithGoogle();
    } catch (err) {
      if (err.response?.data?.error?.code === 'SCHOOL_ACCOUNT_NOT_FOUND' || err.code === 'auth/user-not-found') {
        navigate(signup, { state: { email: values?.email } });
      } else {
        if (err.customData?.email) setValue('email', err.customData.email);
        setError(err.code === 'auth/invalid-credential'
          ? 'Check your email and password. If you’re new, choose Sign up below.'
          : getAuthErrorMessage(err));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <MinimalAuthShell title={driver ? 'Driver sign-in' : 'Parent sign-in'} audience={portal}
      subtitle={driver ? 'Sign in to see your trip.' : 'Sign in to see your child’s bus.'}>
      <GoogleButton onClick={() => signIn()} disabled={busy} />
      <div className="auth-divider">or use email</div>
      <form noValidate onSubmit={handleSubmit(signIn)}>
        <Input label="Email" type="email" autoComplete="username" leadingIcon={Mail} error={errors.email?.message} {...register('email')} />
        <Input label="Password" type="password" autoComplete="current-password" leadingIcon={Lock} error={errors.password?.message} {...register('password')} />
        <Link className="inline-action-link" to={'/forgot-password?portal=' + portal}>Forgot password?</Link>
        {error && <div className="field-error" role="alert">{error}</div>}
        <Button type="submit" size="lg" loading={busy}>Sign in</Button>
      </form>
      <Link to={signup} state={{ email: watch('email') }} className="auth-next inline-action-link">
        {driver ? 'New driver? Sign up' : 'New parent? Sign up'}
      </Link>
      <Link className="auth-switch" to={driver ? '/login/parent' : '/login/driver'}>
        {driver ? 'Parent sign-in' : 'Driver sign-in'}
      </Link>
    </MinimalAuthShell>
  );
}

export function RegisterPage({ portal }) {
  const { register: sendRequest, loginWithGoogle, getAuthErrorMessage, logout } = useAuth();
  const driver = portal === 'driver';
  const { state } = useLocation();
  const [identity, setIdentity] = useState(() => firebaseAuth?.currentUser);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [error, setError] = useState('');
  const schema = z.object({
    ...accountFields,
    ...(!identity && { password: z.string().min(8, 'Use at least 8 characters').max(128) }),
    ...(driver ? {
      licenseNumber: z.string().trim().toUpperCase().regex(/^[A-Z0-9 -]{5,40}$/, 'Enter a valid driving licence number')
    } : {
      childName: z.string().trim().min(2, 'Enter your child’s full name').max(100),
      childClass: z.string().trim().min(1, 'Enter your child’s class').max(20)
    })
  });
  const { register, handleSubmit, setValue, setError: fieldError, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { email: identity?.email || state?.email || '', name: identity?.displayName || '' }
  });

  function useIdentity(account) {
    setIdentity(account);
    setValue('email', account?.email || '');
    setValue('name', account?.displayName || '');
    setValue('password', '');
    setError('');
  }

  async function chooseGoogle() {
    setGoogleBusy(true);
    setError('');
    try {
      await loginWithGoogle();
    } catch (err) {
      if (err.response?.data?.error?.code === 'SCHOOL_ACCOUNT_NOT_FOUND' && firebaseAuth?.currentUser) {
        useIdentity(firebaseAuth.currentUser);
      } else setError(getAuthErrorMessage(err));
    } finally {
      setGoogleBusy(false);
    }
  }

  async function submit(values) {
    setError('');
    try {
      await sendRequest({ ...values, applicantType: driver ? 'school_driver' : 'school_parent' });
    } catch (err) {
      if (firebaseAuth?.currentUser?.email?.toLowerCase() === values.email) setIdentity(firebaseAuth.currentUser);
      applyApiErrorsToForm(err, fieldError);
      setError(getAuthErrorMessage(err));
    }
  }

  return (
    <MinimalAuthShell title={driver ? 'Driver sign-up' : 'Parent sign-up'} audience={portal}
      subtitle="Send your details to the school. Once approved, sign in again.">
      {!identity && <>
        <GoogleButton onClick={chooseGoogle} busy={googleBusy} disabled={isSubmitting} />
        <div className="auth-divider">or use email</div>
      </>}
      <form noValidate onSubmit={handleSubmit(submit)}>
        <Input label="Your email" type="email" readOnly={Boolean(identity)} autoComplete="email" error={errors.email?.message} {...register('email')} />
        {identity ? (
          <button type="button" className="inline-action-link" disabled={isSubmitting} onClick={async () => { await logout(); useIdentity(null); }}>Use another email</button>
        ) : (
          <Input label="Create a password" type="password" autoComplete="new-password" placeholder="At least 8 characters" error={errors.password?.message} {...register('password')} />
        )}
        <Input label="Your full name" autoComplete="name" error={errors.name?.message} {...register('name')} />
        <Input label={driver ? 'Mobile number' : 'Mobile number given to the school'} type="tel" autoComplete="tel" placeholder="10 digits" error={errors.phone?.message} {...register('phone')} />
        {driver ? (
          <Input label="Driving licence number" autoCapitalize="characters" maxLength={40} error={errors.licenseNumber?.message} {...register('licenseNumber')} />
        ) : <>
          <Input label="Child’s full name" autoComplete="off" error={errors.childName?.message} {...register('childName')} />
          <Input label="Child’s class" placeholder="For example, 5 A" error={errors.childClass?.message} {...register('childClass')} />
        </>}
        <label className="auth-consent">
          <input type="checkbox" aria-invalid={Boolean(errors.consent)} aria-describedby={errors.consent ? 'consent-error' : undefined} {...register('consent')} />
          {driver ? 'I agree that the school can check my licence.' : 'I am the parent or guardian. I agree that the school can link my account to my child.'}
        </label>
        {errors.consent && <span id="consent-error" className="field-error" role="alert">{errors.consent.message}</span>}
        {error && <span className="field-error" role="alert">{error}</span>}
        <Button type="submit" size="lg" loading={isSubmitting} disabled={googleBusy}>Send request to school</Button>
      </form>
      <Link className="auth-next inline-action-link" to={'/login/' + portal}>Back to sign in</Link>
    </MinimalAuthShell>
  );
}

export function ForgotPasswordPage() {
  const [params] = useSearchParams();
  const portal = params.get('portal') === 'driver' ? 'driver' : 'parent';
  const [message, setMessage] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting }
  } = useForm({
    resolver: zodResolver(z.object({ email: z.string().email('Enter a valid email') }))
  });

  async function onSubmit(values) {
    setErrorMsg('');
    try {
      await sendPasswordResetEmail(requireFirebaseAuth(), values.email, {
        url: `${window.location.origin}/login/${portal}`,
        handleCodeInApp: false
      });
      setMessage('If you have an account, check your email for a reset link. Look in spam too.');
    } catch (err) {
      if (err?.code === 'auth/user-not-found') {
        setMessage('If you have an account, check your email for a reset link. Look in spam too.');
      } else {
        setErrorMsg(getFirebaseAuthMessage(err));
      }
    }
  }

  return (
    <MinimalAuthShell audience={portal} title="Reset password" subtitle="Enter your email and we will send you a secure reset link.">
      <SuccessBanner message={message} />
      {errorMsg ? (
        <div style={{ marginBottom: 14 }}>
          <ErrorState title="Could not send reset link" message={errorMsg} />
        </div>
      ) : null}
      <form noValidate onSubmit={handleSubmit(onSubmit)} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <Input label="Email" type="email" autoComplete="email" error={errors.email?.message} {...register('email')} />
        <Button
          type="submit"
          variant="primary"
          size="lg"
          loading={isSubmitting}
          style={{ width: '100%' }}
        >
          Send reset link
        </Button>
        <div style={{ textAlign: 'center', fontSize: 'var(--text-label)' }}>
          <Link to={'/login/' + portal} className="inline-action-link">Back to sign in</Link>
        </div>
      </form>
    </MinimalAuthShell>
  );
}

export function ResetPasswordPage() {
  return (
    <MinimalAuthShell title="Check your email" subtitle="Open the password reset link from Firebase to choose a new password.">
      <div className="auth-form-stack">
        <p style={{ color: 'var(--text-secondary)', lineHeight: 1.55, margin: 0 }}>
          The secure reset page is hosted by Firebase. After you save your new password, return here and sign in again.
        </p>
        <Link to="/login" className="btn btn-primary btn-lg" style={{ width: '100%', textAlign: 'center' }}>Back to sign in</Link>
      </div>
    </MinimalAuthShell>
  );
}
