import { zodResolver } from '@hookform/resolvers/zod';
import { sendPasswordResetEmail } from 'firebase/auth';
import { ArrowLeft, Bell, Bus, CheckCircle2, Fingerprint, Lock, Mail, MapPin, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { applyApiErrorsToForm } from '../api/client.js';
import { Button } from '../components/Button.jsx';
import { Input } from '../components/FormFields.jsx';
import { getHomeRouteForRole } from '../components/ProtectedRoute.jsx';
import { ErrorState, SuccessBanner } from '../components/StateBlocks.jsx';
import { ThemeToggle } from '../components/ThemeToggle.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { firebaseAuth, getFirebaseAuthMessage, requireFirebaseAuth } from '../firebase.js';

const loginSchema = z.object({
  email: z.string().email('Enter a valid email address'),
  password: z.string().min(1, 'Password is required')
});

const registerSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters'),
  email: z.string().email('Enter a valid email address'),
  phone: z.string().trim().regex(/^(?:\+?91[ -]?)?[6-9]\d{4}[ -]?\d{5}$/, 'Enter a 10-digit Indian mobile number'),
  applicantType: z.enum(['school_parent']),
  studentCode: z.string().trim().min(2, 'Enter the student ID given by the school').max(24),
  relationshipToStudent: z.string().trim().optional(),
  consent: z.literal(true, { errorMap: () => ({ message: 'Consent is required to continue' }) }),
  authProvider: z.literal('google')
}).superRefine((data, ctx) => {
  if (data.applicantType === 'school_parent' && (data.relationshipToStudent || '').trim().length < 2) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['relationshipToStudent'], message: 'Enter your relationship to the student' });
  }
});

function MinimalAuthShell({ title, subtitle, children, audience = 'families' }) {
  const story = {
    parent: { eyebrow: 'Bus updates for your child', heading: 'Know where your child’s bus is.', detail: 'See the bus route and get updates when your child gets on and off the bus.', features: ['See the bus on the map', 'Know when your child gets on or off', 'Get messages from the school'], note: 'If you are new, ask for a parent account.' },
    driver: { eyebrow: 'Driver sign-in', heading: 'Your route, ready for today.', detail: 'See your bus, pickup stops, and the students on your trip.', features: ['See your assigned route', 'Mark student pickup and drop-off', 'Tell the school about a delay'], note: 'Use the sign-in details given by your school.' },
    admin: { eyebrow: 'School staff sign-in', heading: 'Manage school bus trips.', detail: 'Check buses, routes, students, and parent access in one place.', features: ['Manage buses and routes', 'Review parent requests', 'Keep student records up to date'], note: 'Only approved school staff can use this account.' }
  }[audience] || { eyebrow: 'Bus updates for your child', heading: 'Know where your child’s bus is.', detail: 'See the bus route and get updates when your child gets on and off the bus.', features: [], note: 'If you are new, ask for a parent account.' };
  return (
    <div className="auth-minimal-screen">
      <header className="auth-experience__topbar">
        <Link to="/" className="role-brand" aria-label="SafeRoad home">
          <span className="role-brand-mark" aria-hidden="true"><Bus size={18} strokeWidth={1.8} /></span>
          <span className="font-display auth-experience__brand">SafeRoad</span>
          <span className="auth-experience__brand-note">School bus service</span>
        </Link>
        <div className="auth-experience__top-actions">
          <Link to="/" className="auth-experience__back-link">
            <ArrowLeft size={15} aria-hidden="true" />
            <span>Back to website</span>
          </Link>
          <ThemeToggle showLabel />
        </div>
      </header>

      <main className="auth-experience__layout">
        <aside className="auth-story-panel" aria-label={story[0]}>
          <div className="auth-story-panel__content">
            <div className="auth-story-panel__eyebrow">
              <ShieldCheck size={16} aria-hidden="true" />
              {story.eyebrow}
            </div>
            <h2 className="font-display">{story.heading}</h2>
            <p>{story.detail}</p>
            <div className="auth-story-panel__features">
              {story.features.map((feature, index) => <div key={feature}>{index === 0 ? <MapPin size={17} aria-hidden="true" /> : index === 1 ? <CheckCircle2 size={17} aria-hidden="true" /> : <Bell size={17} aria-hidden="true" />}<span>{feature}</span></div>)}
            </div>
            <div className="auth-story-panel__note">
              <span className="auth-story-panel__note-mark"><Bus size={17} aria-hidden="true" /></span>
              <span>{story.note}</span>
            </div>
          </div>
        </aside>

        <section className="auth-form-region" aria-labelledby="auth-form-title">
          <div className="auth-minimal-card">
            <div className="auth-form-kicker">{audience === 'admin' ? 'School staff account' : audience === 'driver' ? 'Driver account' : audience === 'student' ? 'Student account' : 'Parent account'}</div>
            <h1 id="auth-form-title" className="font-display">{title}</h1>
            <p className="auth-form-subtitle">{subtitle}</p>
            {children}
          </div>
          <p className="auth-form-footnote">
            <ShieldCheck size={14} aria-hidden="true" />
            You can only see students and bus routes linked to your account by the school.
          </p>
        </section>
      </main>

      <footer className="auth-experience__footer">
        <span>SafeRoad</span>
        <span>Bus updates from your school</span>
      </footer>
    </div>
  );
}

const PORTAL_LOGIN = {
  parent: { name: 'Parent', title: 'Parent sign-in', subtitle: 'Sign in to see your child’s bus and school updates.', methods: ['password', 'google'], home: '/parent/dashboard' },
  driver: { name: 'Driver', title: 'Driver sign-in', subtitle: 'Use the email and password given to you by the school.', methods: ['password', 'passkey'], home: '/driver/navigation' },
  admin: { name: 'School admin', title: 'School staff sign-in', subtitle: 'For approved school administrators and transport staff.', methods: ['password', 'google'], home: '/dashboard' }
};

export function LoginPage({ portal = 'parent' }) {
  const portalInfo = PORTAL_LOGIN[portal] || PORTAL_LOGIN.parent;
  const { login, loginWithGoogle, loginWithPasskey, getAuthErrorMessage, user: signedInUser } = useAuth();
  const navigate = useNavigate();
  const [serverError, setServerError] = useState('');
  const [showParentSignupLink, setShowParentSignupLink] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [isPasskeyLoading, setIsPasskeyLoading] = useState(false);

  const {
    register,
    watch,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting }
  } = useForm({ resolver: zodResolver(loginSchema) });
  const emailValue = watch('email', '');

  function roleMismatchMessage(user) {
    const matches = portal === 'admin' ? ['admin', 'manager'].includes(user?.role) : user?.role === portal;
    if (matches) return '';
    if (user?.role === 'student') return 'This account is for a student. Ask your parent or guardian to use the parent email saved with the school.';
    const actual = user?.role === 'manager' ? 'school staff' : PORTAL_LOGIN[user?.role]?.name?.toLowerCase();
    return actual
      ? `This email belongs to a ${actual} account. Please use the ${actual} sign-in.`
      : `This email is not a ${portalInfo.name.toLowerCase()} account. Ask the school if you need help.`;
  }

  async function onSubmit(values) {
    setServerError('');
    setShowParentSignupLink(false);
    try {
      const user = await login(values);
      const mismatch = roleMismatchMessage(user);
      if (mismatch) { setServerError(mismatch); return; }
      navigate(getHomeRouteForRole(user.role, user.approvalStatus), { replace: true });
    } catch (err) {
      setServerError(getAuthErrorMessage(err));
    }
  }

  async function onGoogleLogin() {
    setServerError('');
    setShowParentSignupLink(false);
    setIsGoogleLoading(true);
    try {
      const user = await loginWithGoogle();
      const mismatch = roleMismatchMessage(user);
      if (mismatch) { setServerError(mismatch); return; }
      navigate(getHomeRouteForRole(user.role, user.approvalStatus), { replace: true });
    } catch (err) {
      if (err?.response?.status === 404 && portal === 'parent') {
        setServerError('There is no parent account for this email yet. Send a parent request with your child’s school ID. The school must check and approve it before bus updates appear.');
        setShowParentSignupLink(true);
      } else {
        setServerError(getAuthErrorMessage(err));
      }
      if (err?.code === 'auth/account-exists-with-different-credential' && err.customData?.email) {
        setValue('email', err.customData.email);
      }
    } finally {
      setIsGoogleLoading(false);
    }
  }

  async function onDriverPasskeyLogin() {
    setServerError('');
    setIsPasskeyLoading(true);
    try {
      const user = await loginWithPasskey(emailValue);
      const mismatch = roleMismatchMessage(user);
      if (mismatch) { setServerError(mismatch); return; }
      navigate(getHomeRouteForRole(user.role, user.approvalStatus), { replace: true });
    } catch (err) {
      setServerError(getAuthErrorMessage(err));
    } finally {
      setIsPasskeyLoading(false);
    }
  }

  return (
    <MinimalAuthShell title={portalInfo.title} subtitle={portalInfo.subtitle} audience={portal}>
      {signedInUser && roleMismatchMessage(signedInUser) ? (
        <div className="alert alert-warning" role="status" style={{ marginBottom: 14 }}>
          You are signed in as a {PORTAL_LOGIN[signedInUser.role]?.name || 'different user'}. Open the right page: <Link className="inline-action-link" to={getHomeRouteForRole(signedInUser.role, signedInUser.approvalStatus)}>Go to my page</Link>.
        </div>
      ) : null}
      {serverError ? (
        <div style={{ marginBottom: 14 }}>
          <ErrorState title="Sign-in failed" message={serverError} />
          {showParentSignupLink ? <p style={{ margin: '10px 0 0', color: 'var(--text-secondary)', fontSize: 'var(--text-label)' }}><Link className="inline-action-link" to="/register">Send a parent account request</Link></p> : null}
        </div>
      ) : null}

      <form onSubmit={handleSubmit(onSubmit)} className="auth-form-stack">
        <Input
          label={portal === 'driver' ? 'Driver school email' : portal === 'admin' ? 'Approved school email' : 'Parent email'}
          type="email"
          placeholder={portal === 'driver' ? 'Email given by your school' : portal === 'admin' ? 'Email approved by the school' : 'Email linked to your child'}
          leadingIcon={Mail}
          error={errors.email?.message}
          {...register('email')}
        />
        <Input
          label="Password"
          type="password"
          placeholder="Enter your password"
          leadingIcon={Lock}
          error={errors.password?.message}
          {...register('password')}
        />
        <Button type="submit" size="lg" className="btn-pill" loading={isSubmitting} disabled={isGoogleLoading} style={{ width: '100%', marginTop: 4 }}>
          Sign in as {portalInfo.name}
        </Button>
      </form>

      {portalInfo.methods.includes('google') ? <>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '18px 0', color: 'var(--text-muted)', fontSize: 'var(--text-caption)' }}>
          <span aria-hidden="true" style={{ height: 1, flex: 1, background: 'var(--border-subtle)' }} /><span>or</span><span aria-hidden="true" style={{ height: 1, flex: 1, background: 'var(--border-subtle)' }} />
        </div>
        <Button type="button" variant="secondary" size="lg" loading={isGoogleLoading} disabled={isSubmitting} onClick={onGoogleLogin} style={{ width: '100%' }}>
          <span aria-hidden="true" style={{ fontWeight: 700, fontSize: 18, marginRight: 10, color: '#4285F4' }}>G</span>Continue with Google
        </Button>
      </> : null}
      {portalInfo.methods.includes('passkey') ? <Button type="button" variant="ghost" size="lg" loading={isPasskeyLoading} disabled={!emailValue || isSubmitting || isGoogleLoading} onClick={onDriverPasskeyLogin} style={{ width: '100%', marginTop: 8 }}>
        <Fingerprint size={18} aria-hidden="true" /> Use face, fingerprint, or phone PIN
      </Button> : null}
      <p className="auth-form-subtitle" style={{ marginTop: 10, fontSize: 'var(--text-caption)' }}>
        {portal === 'driver' ? 'Can’t sign in? Ask the school transport office for your driver login.' : portal === 'admin' ? 'Only approved school staff can open the school controls.' : 'Use the email linked to your child. Ask the school if you need help.'}
      </p>

      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 14, fontSize: 'var(--text-label)' }}>
        <Link to={`/forgot-password?portal=${portal}`} className="inline-action-link">Forgot password?</Link>
        {portal === 'parent' ? <Link to="/register" className="inline-action-link">Create parent account</Link> : null}
      </div>

      <nav aria-label="Choose another sign-in" style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 14px', borderTop: '1px solid var(--border-subtle)', marginTop: 18, paddingTop: 14, fontSize: 'var(--text-caption)' }}>
        {Object.entries(PORTAL_LOGIN).filter(([key]) => key !== portal).map(([key, info]) => <Link key={key} className="inline-action-link" to={`/login/${key}`}>{info.name} sign-in</Link>)}
      </nav>

    </MinimalAuthShell>
  );
}

export function RegisterPage() {
  const { register: registerAccount, loginWithGoogle, getAuthErrorMessage } = useAuth();
  const navigate = useNavigate();
  const [serverError, setServerError] = useState('');
  const [googleNotice, setGoogleNotice] = useState('');
  const [googleLoading, setGoogleLoading] = useState(false);
  const [googleAccount, setGoogleAccount] = useState(() => Boolean(firebaseAuth?.currentUser?.providerData.some((item) => item.providerId === 'google.com')));

  const {
    register,
    handleSubmit,
    setError,
    setValue,
    formState: { errors, isSubmitting }
  } = useForm({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      applicantType: 'school_parent',
      relationshipToStudent: '',
      studentCode: '',
      phone: '',
      consent: false,
      authProvider: 'google',
      email: firebaseAuth?.currentUser?.email || '',
      name: firebaseAuth?.currentUser?.displayName || '',
    }
  });

  async function onSubmit(values) {
    setServerError('');
    setGoogleNotice('');
    try {
      const user = await registerAccount(values);
      navigate(getHomeRouteForRole(user.role, user.approvalStatus), { replace: true });
    } catch (err) {
      applyApiErrorsToForm(err, setError);
      setServerError(err?.response?.data?.error?.code === 'STUDENT_RECORD_MISMATCH'
        ? 'The school cannot find a student record matching both details. Check the student ID and the mobile number you gave the school. This request has not been sent for approval yet. If either detail is new, ask the school office to update its records first.'
        : getAuthErrorMessage(err));
    }
  }

  async function onGoogleContinue() {
    setServerError('');
    setGoogleNotice('');
    setGoogleLoading(true);
    try {
      const user = await loginWithGoogle();
      navigate(getHomeRouteForRole(user.role, user.approvalStatus), { replace: true });
    } catch (err) {
      if (err?.response?.status === 404 && firebaseAuth?.currentUser) {
        const firebaseUser = firebaseAuth.currentUser;
        setGoogleAccount(true);
        setValue('authProvider', 'google');
        setValue('email', firebaseUser.email || '');
        setValue('name', firebaseUser.displayName || '');
        setGoogleNotice('Google is connected. Confirm your relationship and consent, then send your account request.');
      } else {
        setServerError(getAuthErrorMessage(err));
      }
    } finally {
      setGoogleLoading(false);
    }
  }

  return (
    <MinimalAuthShell title="Create a parent account" subtitle="Continue with Google, then enter the student ID and mobile number saved by the school. Staff must approve your request.">
      {serverError ? (
        <div style={{ marginBottom: 14 }}>
          <ErrorState title="Could not create account" message={serverError} />
        </div>
      ) : null}
      {googleNotice ? <SuccessBanner message={googleNotice} /> : null}

      {!googleAccount ? (
        <div>
          <Button type="button" variant="secondary" size="lg" loading={googleLoading} onClick={onGoogleContinue} style={{ width: '100%', marginBottom: 12 }}>
            <span aria-hidden="true" style={{ fontWeight: 700, fontSize: 18, marginRight: 10, color: '#4285F4' }}>G</span>
            Continue with Google
          </Button>
          <p className="auth-form-subtitle" style={{ fontSize: 'var(--text-caption)' }}>After Google sign-in, enter the student ID and mobile number saved by the school.</p>
        </div>
      ) : <form onSubmit={handleSubmit(onSubmit)} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <Input label="Your full name" error={errors.name?.message} {...register('name')} />
        <Input label="Parent login email (Google)" type="email" readOnly error={errors.email?.message} {...register('email')} />
        <p style={{ margin: '-6px 0 0', color: 'var(--text-muted)', fontSize: 'var(--text-caption)' }}>
          This is the parent's sign-in email. Any student email is separate and optional; you do not need the school to add this email first.
        </p>
        <input type="hidden" {...register('applicantType')} value="school_parent" />
        <Input label="School student ID or roll number" placeholder="Enter the ID given by your school" autoCapitalize="characters" error={errors.studentCode?.message} {...register('studentCode')} />
        <p style={{ margin: '-6px 0 0', color: 'var(--text-muted)', fontSize: 'var(--text-caption)' }}>Use the student ID already given by the school. The parent cannot create a new student ID here.</p>
        <Input label="Relationship to student" placeholder="Parent, guardian, etc." error={errors.relationshipToStudent?.message} {...register('relationshipToStudent')} />
        <Input label="Mobile number saved by the school" type="tel" inputMode="tel" placeholder="98765 43210" error={errors.phone?.message} {...register('phone')} />
        <p style={{ margin: '-6px 0 0', color: 'var(--text-muted)', fontSize: 'var(--text-caption)' }}>Enter the same 10-digit mobile number you gave the school (+91).</p>
        <input type="hidden" {...register('authProvider')} />
        <div>
          <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, color: 'var(--text-secondary)', fontSize: 'var(--text-label)', lineHeight: 1.45 }}>
            <input type="checkbox" style={{ marginTop: 3 }} aria-describedby={errors.consent ? 'consent-error' : undefined} {...register('consent')} />
            <span>I am this student’s parent or guardian. I agree that the school can check the student ID and link this account to the bus record.</span>
          </label>
          {errors.consent ? <span id="consent-error" className="field-error" role="alert">{errors.consent.message}</span> : null}
        </div>
        <Button type="submit" size="lg" loading={isSubmitting} style={{ width: '100%' }}>
          Send request
        </Button>
        <div style={{ textAlign: 'center', fontSize: 'var(--text-label)' }}>
          <Link to="/login" className="inline-action-link">Back to sign in</Link>
        </div>
      </form>}
    </MinimalAuthShell>
  );
}

export function ForgotPasswordPage() {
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
        url: `${window.location.origin}/login`,
        handleCodeInApp: false
      });
      setMessage('If an account uses this email, Firebase has sent a password reset link. Check your inbox and spam folder.');
    } catch (err) {
      if (err?.code === 'auth/user-not-found') {
        setMessage('If an account uses this email, Firebase has sent a password reset link. Check your inbox and spam folder.');
      } else {
        setErrorMsg(getFirebaseAuthMessage(err));
      }
    }
  }

  return (
    <MinimalAuthShell title="Reset password" subtitle="Enter your email and we will send you a secure reset link.">
      <SuccessBanner message={message} />
      {errorMsg ? (
        <div style={{ marginBottom: 14 }}>
          <ErrorState title="Could not send reset link" message={errorMsg} />
        </div>
      ) : null}
      <form onSubmit={handleSubmit(onSubmit)} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <Input label="Email" type="email" error={errors.email?.message} {...register('email')} />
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
          <Link to="/login" className="inline-action-link">Back to sign in</Link>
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
