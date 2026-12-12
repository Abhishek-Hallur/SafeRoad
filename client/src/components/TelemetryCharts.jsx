import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';

function TelemetryTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const item = payload[0].payload;
  return (
    <div
      style={{
        backgroundColor: 'var(--bg-solid)',
        border: 'var(--border-hairline)',
        borderRadius: 10,
        padding: '8px 12px',
        boxShadow: 'var(--shadow-md)',
        fontSize: '0.76rem'
      }}
    >
      <div className="mono" style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
        {item.label} &middot; {item.routeCode}
      </div>
      <div style={{ color: 'var(--primary)', fontWeight: 600, marginTop: 2 }}>
        {item.speed !== undefined ? `${item.speed} km/h` : `${item.eta} min ETA`}
      </div>
      {item.progress !== undefined ? (
        <div style={{ color: 'var(--text-secondary)', marginTop: 1 }}>Progress {item.progress}%</div>
      ) : null}
    </div>
  );
}

export function CorridorAreaChart({
  buses = [],
  trips = [],
  selectedBusId = null,
  onSelectBusId,
  darkSurface = false
}) {
  const data = buses.map((bus) => {
    const trip = trips.find((t) => String(t.busId?._id || t.busId) === String(bus._id));
    const speed = Math.round(trip?.currentLocation?.speedKmh ?? bus.currentLocation?.speedKmh ?? 0);
    const totalStops = trip?.routeId?.stops?.length || bus.assignedRouteId?.stops?.length || 1;
    const currentStop = trip?.currentStopOrder || 0;
    const progress = Math.min(100, Math.round((currentStop / totalStops) * 100));

    return {
      id: String(bus._id),
      label: bus.busNumber,
      routeCode: trip?.routeId?.code || bus.assignedRouteId?.code || 'Depot',
      speed,
      progress
    };
  });

  if (data.length === 0) {
    return (
      <div
        style={{
          fontSize: '0.8125rem',
          color: darkSurface ? 'var(--telemetry-muted)' : 'var(--text-muted)',
          padding: '24px 12px',
          textAlign: 'center',
          borderRadius: 'var(--radius-control)',
          border: darkSurface ? '1px dashed rgba(255,255,255,0.14)' : '1px dashed var(--outline-variant)'
        }}
      >
        No active corridor vehicles reporting speed yet.
      </div>
    );
  }

  const chartData =
    data.length === 1
      ? [
          { id: data[0].id, label: 'Start', routeCode: data[0].routeCode, speed: Math.max(0, data[0].speed - 6), progress: 0 },
          data[0],
          { id: data[0].id, label: 'Next stop', routeCode: data[0].routeCode, speed: data[0].speed, progress: 100 }
        ]
      : data;

  const strokeHex = darkSurface ? '#4cc38a' : 'var(--primary)';
  const tickHex = darkSurface ? '#a1a1a6' : 'var(--text-muted)';
  const gridHex = darkSurface ? 'rgba(237, 237, 237, 0.08)' : 'var(--outline-variant)';

  return (
    <div style={{ width: '100%', height: 148, minWidth: 0 }}>
      <ResponsiveContainer width="100%" height={148} minWidth={0}>
        <AreaChart
          data={chartData}
          margin={{ top: 8, right: 8, left: -24, bottom: 0 }}
          onClick={(state) => {
            const clicked = state?.activePayload?.[0]?.payload;
            if (clicked?.id && onSelectBusId) {
              onSelectBusId(clicked.id === String(selectedBusId) ? null : clicked.id);
            }
          }}
        >
          <defs>
            <linearGradient id={darkSurface ? 'srChartDark' : 'srChartLight'} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={darkSurface ? '#4cc38a' : 'var(--primary)'} stopOpacity={0.22} />
              <stop offset="100%" stopColor={darkSurface ? '#4cc38a' : 'var(--primary)'} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridHex} />
          <XAxis
            dataKey="label"
            axisLine={false}
            tickLine={false}
            tick={{ fill: tickHex, fontSize: 10, fontFamily: 'JetBrains Mono' }}
          />
          <YAxis
            axisLine={false}
            tickLine={false}
            tick={{ fill: tickHex, fontSize: 10, fontFamily: 'JetBrains Mono' }}
          />
          <Tooltip content={<TelemetryTooltip />} />
          <Area
            type="monotone"
            dataKey="speed"
            stroke={strokeHex}
            strokeWidth={2.2}
            fill={`url(#${darkSurface ? 'srChartDark' : 'srChartLight'})`}
            activeDot={{ r: 4, fill: strokeHex, stroke: darkSurface ? 'var(--telemetry-bg)' : 'var(--bg-solid)', strokeWidth: 2 }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function StopEtaTelemetryChart({ stopEtas = [] }) {
  if (!stopEtas.length) return null;

  const data = stopEtas.map((stop) => ({
    label: `#${stop.order}`,
    routeCode: stop.name,
    eta: stop.status === 'passed' ? 0 : Number(stop.etaMinutes || 0)
  }));

  return (
    <div style={{ width: '100%', height: 160, minWidth: 0 }}>
      <ResponsiveContainer width="100%" height={160} minWidth={0}>
        <AreaChart data={data} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
          <defs>
            <linearGradient id="saferoadEtaFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--primary)" stopOpacity={0.22} />
              <stop offset="100%" stopColor="var(--primary)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--outline-variant)" />
          <XAxis
            dataKey="label"
            axisLine={false}
            tickLine={false}
            tick={{ fill: 'var(--text-muted)', fontSize: 11, fontFamily: 'JetBrains Mono' }}
          />
          <YAxis
            axisLine={false}
            tickLine={false}
            tick={{ fill: 'var(--text-muted)', fontSize: 11, fontFamily: 'JetBrains Mono' }}
          />
          <Tooltip content={<TelemetryTooltip />} />
          <Area
            type="monotone"
            dataKey="eta"
            stroke="var(--primary)"
            strokeWidth={2}
            fill="url(#saferoadEtaFill)"
            activeDot={{ r: 4, fill: 'var(--primary)', stroke: 'var(--bg-solid)', strokeWidth: 2 }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
