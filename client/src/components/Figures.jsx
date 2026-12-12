import { Bus, CheckCircle2, Clock } from 'lucide-react';

export function RadialGauge({
  percent = 0,
  valueLabel,
  label,
  sublabel,
  tone = 'green',
  size = 76
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  const strokeColor =
    tone === 'amber'
      ? 'var(--amber)'
      : tone === 'danger'
        ? 'var(--danger)'
        : 'var(--emerald)';

  const strokeWidth = 6;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - clamped / 100);

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
      <div style={{ position: 'relative', width: size, height: size, flexShrink: 0 }}>
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          role="img"
          aria-label={`${label}: ${valueLabel ?? `${clamped}%`}`}
          style={{ transform: 'rotate(-90deg)', display: 'block' }}
        >
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="var(--bg-raised)"
            strokeWidth={strokeWidth}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={strokeColor}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            style={{ transition: 'stroke-dashoffset 400ms var(--ease)' }}
          />
        </svg>
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'grid',
            placeItems: 'center',
            textAlign: 'center'
          }}
        >
          <span
            className="tabular-nums"
            style={{
              fontSize: '0.95rem',
              fontWeight: 600,
              color: 'var(--text-primary)',
              lineHeight: 1
            }}
          >
            {valueLabel ?? `${clamped}%`}
          </span>
        </div>
      </div>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: '0.9375rem', fontWeight: 600, color: 'var(--text-primary)' }}>
          {label}
        </div>
        {sublabel ? (
          <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: 2 }}>
            {sublabel}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function RouteProgressFigure({
  routeName,
  routeCode,
  busNumber,
  speedKmh = 0,
  stopEtas = [],
  highlightStopIds = []
}) {
  if (!stopEtas.length) return null;

  const total = stopEtas.length;
  const passedCount = stopEtas.filter((s) => s.status === 'passed').length;
  const approachingIndex = stopEtas.findIndex((s) => s.status === 'approaching');
  const activeStep = approachingIndex >= 0 ? approachingIndex + 0.5 : passedCount;
  const progressPct = total > 1 ? Math.min(100, Math.max(4, (activeStep / (total - 1)) * 100)) : 50;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <h2 className="font-display" style={{ margin: 0, fontWeight: 500, fontSize: '1.0625rem', color: 'var(--text-primary)' }}>
            {routeName || 'Assigned route progress'}
          </h2>
          {routeCode ? <span className="badge badge-primary">{routeCode}</span> : null}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.78rem' }}>
          <span className="mono" style={{ color: 'var(--text-secondary)' }}>
            {passedCount}/{total} stops cleared
          </span>
          <span className="badge badge-tint">
            <Clock aria-hidden="true" size={16} strokeWidth={1.5} />
            {Math.round(speedKmh)} km/h
          </span>
        </div>
      </div>

      <div style={{ overflowX: 'auto', paddingBottom: 4 }}>
        <div style={{ minWidth: total > 3 ? total * 96 : '100%' }}>
          <div style={{ position: 'relative', paddingTop: 28, paddingBottom: 4 }}>
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                left: `${Math.min(Math.max(progressPct, 6), 94)}%`,
                top: 0,
                transform: 'translateX(-50%)',
                zIndex: 3
              }}
            >
              <span className="badge badge-primary" style={{ padding: '4px 8px', fontSize: '0.75rem' }}>
                <Bus size={16} strokeWidth={1.5} />
                {busNumber || 'Bus'}
              </span>
            </div>

            <div
              style={{
                position: 'relative',
                height: 6,
                borderRadius: 6,
                backgroundColor: 'var(--bg-raised)',
                overflow: 'hidden'
              }}
            >
              <div
                style={{
                  width: '100%',
                  height: '100%',
                  backgroundColor: 'var(--primary)',
                  borderRadius: 6,
                  transform: `scaleX(${progressPct / 100})`,
                  transformOrigin: 'left center',
                  transition: 'transform 400ms var(--ease)'
                }}
              />
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: `repeat(${total}, minmax(0, 1fr))`,
                gap: 6,
                marginTop: 10
              }}
            >
              {stopEtas.map((stop) => {
                const isHighlighted = highlightStopIds.includes(String(stop.stopId));
                const isPassed = stop.status === 'passed';
                const isApproaching = stop.status === 'approaching';
                return (
                  <div key={stop.stopId} style={{ textAlign: 'center', minWidth: 0 }}>
                    <div
                      style={{
                        width: 24,
                        height: 24,
                        margin: '0 auto 5px auto',
                        borderRadius: '50%',
                        display: 'grid',
                        placeItems: 'center',
                        fontSize: '0.68rem',
                        fontWeight: 600,
                        fontFamily: 'var(--font-mono)',
                        backgroundColor: isPassed
                          ? 'var(--emerald-surface)'
                          : isApproaching
                            ? 'var(--amber-surface)'
                            : 'var(--bg-solid)',
                        color: isPassed
                          ? 'var(--emerald-ink)'
                          : isApproaching
                            ? 'var(--amber-ink)'
                            : 'var(--text-secondary)',
                        border: isHighlighted
                          ? '2px solid var(--primary)'
                          : isPassed
                            ? '1.5px solid var(--emerald)'
                            : isApproaching
                              ? '1.5px solid var(--amber)'
                              : '1px solid var(--outline-variant)'
                      }}
                    >
                      {isPassed ? <CheckCircle2 size={13} strokeWidth={2.2} /> : stop.order}
                    </div>
                    <div
                      style={{
                        fontSize: '0.73rem',
                        fontWeight: isHighlighted ? 600 : 400,
                        color: isHighlighted ? 'var(--primary)' : 'var(--text-secondary)',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis'
                      }}
                      title={stop.name}
                    >
                      {isHighlighted ? `${stop.name} (Yours)` : stop.name}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
