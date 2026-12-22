import { motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  Bus,
  Check,
  CheckCircle2,
  Clock,
  Layers,
  MapPin,
  Navigation,
  School,
  ShieldCheck,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { ThemeToggle } from '../components/ThemeToggle.jsx';

const SOLUTION_HIGHLIGHTS = [
  {
    icon: Bell,
    tone: 'coral',
    title: 'Live bus updates',
    description:
      'See when the bus starts, reaches each stop, and arrives at school.'
  },
  {
    icon: Layers,
    tone: 'teal',
    title: 'Pickup and drop-off alerts',
    description:
      'The school sends you an alert when your child gets on or off the bus.'
  },
  {
    icon: MapPin,
    tone: 'amber',
    title: 'School-managed routes',
    description:
      'See your child’s bus, route, next stop, and expected arrival time.'
  },
  {
    icon: AlertTriangle,
    tone: 'violet',
    title: 'Help when plans change',
    description:
      'Get delay and safety updates. Contact the school transport office for help.'
  }
];

const PROCESS_STEPS = [
  {
    step: '1',
    bg: '#6d28d9',
    color: '#ffffff',
    title: 'Know the bus route',
    points: [
      'School-assigned bus and route',
      'Pickup and drop-off stops in your account'
    ]
  },
  {
    step: '2',
    bg: '#ff7272',
    color: '#000000',
    title: 'Follow the bus',
    points: [
      'Live bus location and stop arrival time',
      'Morning and afternoon journey updates'
    ]
  },
  {
    step: '3',
    bg: '#b45309',
    color: '#ffffff',
    title: 'Get pickup updates',
    points: [
      'Know when your child boards or gets off',
      'Receive updates from the school'
    ]
  },
  {
    step: '4',
    bg: '#0d7d7b',
    color: '#ffffff',
    title: 'Stay updated',
    points: [
      'Get delay and route change alerts',
      'Contact the school transport office'
    ]
  }
];

const JOURNEY_STEPS = [
  { phase: 'Morning', icon: Bell, label: 'Bus leaves the school' },
  { phase: 'Morning', icon: Navigation, label: 'Bus is near your stop' },
  { phase: 'Morning', icon: Bus, label: 'Bus reaches your stop' },
  { phase: 'Arrival', icon: School, label: 'Child reaches school' },
  { phase: 'Afternoon', icon: Clock, label: 'Bus starts the return trip' },
  { phase: 'Afternoon', icon: CheckCircle2, label: 'Child gets off at the stop' }
];

const STAKEHOLDER_BENEFITS = [
  {
    title: 'For our school',
    headerBg: 'var(--niagara)',
    headerText: '#ffffff',
    checkColor: 'var(--niagara)',
    items: [
      'Manage buses, routes, and stops',
      'Record pickup and drop-off',
      'Share delay and route updates',
      'Answer family transport questions'
    ]
  },
  {
    title: 'For families',
    headerBg: 'var(--coral)',
    headerText: '#000000',
    checkColor: 'var(--coral-ink)',
    items: [
      'See your child’s bus and live route',
      'Get pickup and drop-off alerts',
      'Receive updates from the school',
      'Contact the transport office'
    ]
  },
  {
    title: 'For the transport team',
    headerBg: 'var(--niagara)',
    headerText: '#ffffff',
    checkColor: 'var(--niagara)',
    items: [
      'See assigned routes and student lists',
      'Mark pickup and drop-off',
      'Report a delay or bus problem',
      'Keep families up to date'
    ]
  }
];

const PARENT_PREVIEW_FEATURES = [
  'See the bus location and next stop',
  'Know when your child boards and arrives',
  'Get delay updates from the school'
];

const fadeUp = {
  hidden: { opacity: 0, y: 14 },
  visible: { opacity: 1, y: 0 }
};

export function LandingPage() {
  return (
    <div className="landing-page">
      <a href="#landing-main" className="skip-link">
        Skip to content
      </a>

      {/* Header */}
      <header className="landing-nav landing-nav--hero">
        <div
          className="landing-container"
          style={{
            minHeight: 68,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 16
          }}
        >
          <Link to="/" className="role-brand" aria-label="SafeRoad Home">
            <span className="role-brand-mark" aria-hidden="true">
              <Bus size={18} strokeWidth={1.85} />
            </span>
            <span className="font-display" style={{ fontWeight: 700, fontSize: '1.25rem' }}>
              SafeRoad
            </span>
          </Link>

          <nav
            aria-label="Landing sections"
            className="hidden lg:flex items-center gap-7"
            style={{ fontSize: 'var(--text-label)', fontWeight: 500, color: 'var(--text-secondary)' }}
          >
            <a href="#highlights">Bus service</a>
            <a href="#solution">How it works</a>
            <a href="#journey">Bus updates</a>
            <a href="#benefits">Who it helps</a>
            <a href="#why-saferoad">About SafeRoad</a>
          </nav>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <ThemeToggle showLabel className="theme-toggle--hero" />
            <Link to="/login/parent" className="btn btn-primary btn-sm btn-pill">
              Parent sign in
            </Link>
            <Link to="/login/driver" className="btn btn-secondary btn-sm btn-pill">
              Driver sign in
            </Link>
          </div>
        </div>
      </header>

      <main id="landing-main" style={{ flex: 1 }}>
        {/* Hero Area */}
        <section className="school-hero">
          <div className="landing-container school-hero__content">
            <motion.div
              className="school-hero__copy"
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            >
              <span className="tracko-eyebrow">
                <ShieldCheck size={16} strokeWidth={2} aria-hidden="true" />
                School bus updates for your family
              </span>

              <h1 className="font-display school-hero__title">
                A safe school bus trip, <span className="tracko-hero-highlight">from pickup to drop-off.</span>
              </h1>

              <p className="school-hero__description">
                See where the bus is and get updates when your child gets on, reaches school, or gets off at the stop.
              </p>

              <div className="school-hero__actions">
                <Link to="/login/parent" className="btn btn-coral btn-lg btn-pill">
                  <span>Parent sign in</span>
                  <ArrowRight size={17} aria-hidden="true" />
                </Link>
                <Link to="/login/driver" className="btn btn-secondary btn-lg btn-pill">
                  <span>Driver sign in</span>
                  <ArrowRight size={17} aria-hidden="true" />
                </Link>
                <Link to="/register" className="btn btn-primary btn-lg btn-pill">
                  <span>Create an account</span>
                </Link>
              </div>

              <p style={{ margin: '12px 0 0', color: 'var(--text-secondary)', fontSize: 'var(--text-label)' }}>
                School staff? <Link to="/login/admin" className="inline-action-link">Sign in here</Link>
              </p>

              <div className="tracko-hero-proof" aria-label="School transport service features">
                <span><MapPin size={15} aria-hidden="true" /> Bus route</span>
                <span><CheckCircle2 size={15} aria-hidden="true" /> Pickup alerts</span>
                <span><Bell size={15} aria-hidden="true" /> School news</span>
              </div>
            </motion.div>
          </div>
        </section>

        {/* Solution Highlights */}
        <section id="highlights" className="tracko-section-band">
          <div className="landing-container">
            <div style={{ textAlign: 'center', maxWidth: 760, margin: '0 auto 40px' }}>
              <div style={{ fontSize: '0.95rem', fontWeight: 600, color: 'var(--coral-ink)', marginBottom: 8 }}>
                Our transport service
              </div>
              <h2 className="font-display" style={{ margin: 0, fontSize: 'clamp(1.65rem, 3vw, 2.25rem)', fontWeight: 700, lineHeight: 1.3 }}>
                Our school bus service keeps your family updated.
              </h2>
            </div>

            <div className="tracko-highlights-grid">
              {SOLUTION_HIGHLIGHTS.map((item, idx) => {
                const Icon = item.icon;
                return (
                  <motion.div
                    key={item.title}
                    variants={fadeUp}
                    initial="hidden"
                    whileInView="visible"
                    viewport={{ once: true, amount: 0.15 }}
                    transition={{ duration: 0.28, delay: idx * 0.05 }}
                    className={`tracko-service-card tone-${item.tone}`}
                  >
                    <div className="tracko-service-icon" aria-hidden="true">
                      <Icon size={24} strokeWidth={1.75} />
                    </div>
                    <h3 style={{ margin: '0 0 10px', fontSize: '1.125rem', fontWeight: 600 }}>
                      {item.title}
                    </h3>
                    <p style={{ margin: '0 auto', fontSize: 'var(--text-label)', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                      {item.description}
                    </p>
                  </motion.div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Our Solution (4 Numbered Steps) */}
        <section id="solution" className="tracko-section">
          <div className="landing-container">
            <div style={{ textAlign: 'center', maxWidth: 740, margin: '0 auto 44px' }}>
              <div style={{ fontSize: '0.95rem', fontWeight: 600, color: 'var(--coral-ink)', marginBottom: 8 }}>
                How the service works
              </div>
              <h2
                className="font-display"
                style={{
                  margin: 0,
                  fontSize: 'clamp(1.65rem, 3vw, 2.2rem)',
                  fontWeight: 700
                }}
              >
                From morning pickup to the ride home, our school keeps you updated.
              </h2>
            </div>

            <div className="tracko-steps-grid">
              {PROCESS_STEPS.map((st, idx) => (
                <motion.div
                  key={st.step}
                  variants={fadeUp}
                  initial="hidden"
                  whileInView="visible"
                  viewport={{ once: true, amount: 0.15 }}
                  transition={{ duration: 0.28, delay: idx * 0.05 }}
                  className="card"
                  style={{ textAlign: 'center', padding: 24 }}
                >
                  <div
                    className="tracko-step-num"
                    style={{ backgroundColor: st.bg, color: st.color }}
                    aria-hidden="true"
                  >
                    {st.step}
                  </div>
                  <h3 style={{ margin: '0 0 14px', fontSize: '1.1rem', fontWeight: 600 }}>{st.title}</h3>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 'var(--text-label)', color: 'var(--text-secondary)' }}>
                    {st.points.map((pt) => (
                      <span key={pt}>{pt}</span>
                    ))}
                  </div>
                </motion.div>
              ))}
            </div>
          </div>
        </section>

        {/* Journey Alerts Timeline */}
        <section id="journey" className="tracko-section-band">
          <div className="landing-container">
            <div className="grid-2" style={{ alignItems: 'center', gap: 28, marginBottom: 36 }}>
              <div className="journey-photo-blend">
                <img
                  src="/images/pexels-schoolgirls-bus-5896482.jpeg"
                  alt="Two students reading together beside a yellow school bus"
                  loading="lazy"
                  decoding="async"
                  className="journey-photo-blend__image"
                />
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ fontSize: '0.95rem', fontWeight: 600, color: 'var(--coral-ink)' }}>
                  Updates throughout the school day
                </div>
                <h2 className="font-display" style={{ margin: 0, fontSize: 'clamp(1.6rem, 2.8vw, 2.15rem)', fontWeight: 700 }}>
                  From morning pickup to the ride home
                </h2>
                <p style={{ margin: 0, fontSize: '1rem', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                  The school shares updates from morning pickup to afternoon drop-off. See the bus and get a message as it travels.
                </p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, paddingTop: 4 }}>
                  <span className="badge badge-primary">Morning pickup</span>
                  <span className="badge badge-green">Bus boarding</span>
                  <span className="badge badge-amber">Delay alerts</span>
                </div>
              </div>
            </div>

            <div className="tracko-journey-grid">
              {JOURNEY_STEPS.map((step) => {
                const Icon = step.icon;
                return (
                  <div
                    key={step.label}
                    className="card"
                    style={{ textAlign: 'center', padding: 18, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}
                  >
                    <span className="badge badge-primary">{step.phase}</span>
                    <div
                      aria-hidden="true"
                      style={{
                        width: 48,
                        height: 48,
                        borderRadius: 12,
                        backgroundColor: 'var(--coral-surface)',
                        color: 'var(--coral-ink)',
                        display: 'grid',
                        placeItems: 'center'
                      }}
                    >
                      <Icon size={22} strokeWidth={1.75} />
                    </div>
                    <div style={{ fontWeight: 600, fontSize: 'var(--text-label)', lineHeight: 1.4 }}>
                      {step.label}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Stakeholder Benefits */}
        <section id="benefits" className="tracko-section">
          <div className="landing-container">
            <div style={{ textAlign: 'center', maxWidth: 740, margin: '0 auto 44px' }}>
                <div style={{ fontSize: '0.95rem', fontWeight: 600, color: 'var(--coral-ink)', marginBottom: 8 }}>
                A service for our school community
              </div>
              <h2 className="font-display" style={{ margin: 0, fontSize: 'clamp(1.65rem, 3vw, 2.2rem)', fontWeight: 700 }}>
                Clear bus updates for students, families, and staff.
              </h2>
            </div>

            <div className="tracko-benefits-grid">
              {STAKEHOLDER_BENEFITS.map((col) => (
                <div key={col.title} className="tracko-benefit-card">
                  <div
                    className="tracko-benefit-head"
                    style={{ backgroundColor: col.headerBg, color: col.headerText }}
                  >
                    {col.title}
                  </div>
                  <ul
                    style={{
                      listStyle: 'none',
                      margin: 0,
                      padding: 22,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 12
                    }}
                  >
                    {col.items.map((item) => (
                      <li key={item} style={{ display: 'flex', alignItems: 'flex-start', gap: 10, fontSize: 'var(--text-label)' }}>
                        <Check size={16} strokeWidth={2.5} style={{ color: col.checkColor, marginTop: 3, flexShrink: 0 }} aria-hidden="true" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Parent portal preview */}
        <section id="why-saferoad" className="tracko-section-band">
          <div className="landing-container">
            <div className="parent-preview">
              <div className="parent-preview__copy">
                <div className="parent-preview__eyebrow">A clear view for parents</div>
                <h2 className="font-display">Your child’s bus trip, at a glance.</h2>
                <p>Open your family account to see the route, the next stop, and updates shared by the school.</p>
                <ul>
                  {PARENT_PREVIEW_FEATURES.map((feature) => (
                    <li key={feature}><CheckCircle2 size={19} aria-hidden="true" />{feature}</li>
                  ))}
                </ul>
                <Link to="/login/parent" className="btn btn-primary btn-lg btn-pill">
                  Open parent account <ArrowRight size={17} aria-hidden="true" />
                </Link>
              </div>
              <div className="parent-preview__art">
                <img
                  src="/images/safe-app-preview.svg"
                  alt="SafeRoad parent app showing a bus route, next stop, and student boarding update"
                  loading="lazy"
                  decoding="async"
                />
              </div>
            </div>
          </div>
        </section>

        {/* Bottom CTA */}
        <section className="tracko-section">
          <div className="landing-container" style={{ textAlign: 'center', maxWidth: 680 }}>
            <h2 className="font-display" style={{ margin: '0 0 12px', fontSize: 'clamp(1.65rem, 3vw, 2.25rem)', fontWeight: 700 }}>
              Need help with your child's bus?
            </h2>
            <p style={{ margin: '0 auto 24px', color: 'var(--text-secondary)', fontSize: '1rem' }}>
              Sign in to see the bus route and latest updates. Contact the school transport office if you need help.
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 12 }}>
              <Link to="/login/parent" className="btn btn-coral btn-lg btn-pill">
                <span>Parent sign in</span>
                <ArrowRight size={17} aria-hidden="true" />
              </Link>
              <Link to="/register" className="btn btn-primary btn-lg btn-pill">
                <span>Create an account</span>
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer
        style={{
          borderTop: 'var(--border-hairline)',
          padding: '28px 0',
          backgroundColor: 'var(--bg-band)'
        }}
      >
        <div
          className="landing-container"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 16
          }}
        >
          <div className="role-brand">
            <span className="role-brand-mark" aria-hidden="true">
              <Bus size={16} strokeWidth={1.85} />
            </span>
            <span className="font-display" style={{ fontWeight: 700, fontSize: '1.05rem' }}>
              SafeRoad
            </span>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20, fontSize: 'var(--text-label)', color: 'var(--text-secondary)' }}>
            <a href="#highlights">Transport service</a>
            <a href="#solution">How it works</a>
            <a href="#benefits">For families</a>
            <Link to="/login/parent">Parent sign-in</Link>
            <Link to="/login/driver">Driver sign-in</Link>
            <Link to="/login/admin">School staff sign-in</Link>
          </div>

          <p style={{ margin: 0, fontSize: 'var(--text-caption)', color: 'var(--text-muted)' }}>
            &copy; 2026 SafeRoad &middot; School transport updates for our community
          </p>
        </div>
      </footer>
    </div>
  );
}
