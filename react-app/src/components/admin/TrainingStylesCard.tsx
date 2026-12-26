import { useEffect, useState } from 'react';
import { colors } from '../../theme';
import { Button } from './FormField';
import { fetchTrainingStylesSummary } from '../../lib/adminApi';
import {
  formatCombo,
  locationRows,
  styleBars,
  type TrainingStylesSummary,
} from '../../lib/trainingStyles';

const PERIODS: { key: string; label: string; days: number | null }[] = [
  { key: '7', label: '7 days', days: 7 },
  { key: '30', label: '30 days', days: 30 },
  { key: 'all', label: 'All time', days: null },
];

const numberFmt = new Intl.NumberFormat();

const cardStyle: React.CSSProperties = {
  background: colors.bg2,
  border: `1px solid ${colors.border}`,
  borderRadius: 14,
  padding: 20,
  marginTop: 24,
};

const labelStyle: React.CSSProperties = {
  fontSize: 11,
  fontWeight: 700,
  color: colors.muted,
  textTransform: 'uppercase',
  letterSpacing: 0.6,
};

function Bar({ label, count, percent }: { label: string; count: number; percent: number }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '170px 1fr 90px', alignItems: 'center', gap: 12 }}>
      <span style={{ fontSize: 13, color: colors.text }}>{label}</span>
      <div style={{ height: 8, background: colors.bg4, borderRadius: 100, overflow: 'hidden' }}>
        <div
          style={{ width: `${Math.min(percent, 100)}%`, height: '100%', background: colors.accent, borderRadius: 100 }}
        />
      </div>
      <span style={{ fontSize: 13, color: colors.muted, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
        {numberFmt.format(count)} · {percent}%
      </span>
    </div>
  );
}

/**
 * Dashboard card: what new members picked on the app's "What do you like to
 * train?" step, and whether they train at the gym or at home.
 */
export function TrainingStylesCard() {
  const [period, setPeriod] = useState('30');
  const [state, setState] = useState<'loading' | 'unavailable' | { error: string } | TrainingStylesSummary>('loading');

  useEffect(() => {
    let cancelled = false;
    setState('loading');
    const days = PERIODS.find((p) => p.key === period)?.days ?? null;
    fetchTrainingStylesSummary(days)
      .then((s) => { if (!cancelled) setState(s); })
      .catch((e: unknown) => {
        if (!cancelled) setState({ error: e instanceof Error ? e.message : String(e) });
      });
    return () => { cancelled = true; };
  }, [period]);

  let body: React.ReactNode;
  if (state === 'loading') {
    body = <div style={{ fontSize: 13, color: colors.muted }}>Counting answers...</div>;
  } else if (state === 'unavailable') {
    body = <div style={{ fontSize: 13, color: colors.dim }}>Not available yet on this database.</div>;
  } else if ('error' in state) {
    body = <div style={{ fontSize: 13, color: colors.error }}>{state.error}</div>;
  } else if (state.answered === 0) {
    body = <div style={{ fontSize: 13, color: colors.muted }}>Nobody has answered in this period yet.</div>;
  } else {
    const s = state;
    body = (
      <div style={{ display: 'grid', gap: 20 }}>
        <div style={{ fontSize: 14, color: colors.text }} data-testid="training-styles-headline">
          <strong>{numberFmt.format(s.answered)}</strong> answered
          {s.new_members > 0 && <span style={{ color: colors.muted }}> (of {numberFmt.format(s.new_members)} new members)</span>}
          , <strong>{numberFmt.format(s.show_everything)}</strong> chose Show me everything
        </div>

        <div style={{ display: 'grid', gap: 8 }}>
          <div style={labelStyle}>Styles (share of members who answered, up to 3 each)</div>
          {styleBars(s).map((b) => (
            <Bar key={b.id} label={b.label} count={b.count} percent={b.percent} />
          ))}
        </div>

        <div style={{ display: 'grid', gap: 8 }}>
          <div style={labelStyle}>Gym or home</div>
          {locationRows(s).map((r) => (
            <Bar key={r.key} label={r.label} count={r.count} percent={r.percent} />
          ))}
        </div>

        <div style={{ display: 'grid', gap: 6 }}>
          <div style={labelStyle}>Top combinations</div>
          {s.top_combos.length === 0 ? (
            <div style={{ fontSize: 13, color: colors.muted }}>None yet</div>
          ) : (
            <ol style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 4 }}>
              {s.top_combos.map((c) => (
                <li key={c.styles.join(',')} style={{ fontSize: 13, color: colors.text }}>
                  {formatCombo(c.styles)}{' '}
                  <span style={{ color: colors.muted }}>({numberFmt.format(c.count)})</span>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
    );
  }

  return (
    <section style={cardStyle} data-testid="training-styles-card">
      <div
        style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}
      >
        <div>
          <div style={labelStyle}>Training styles</div>
          <div style={{ fontSize: 12, color: colors.dim, marginTop: 4 }}>
            What new members picked on "What do you like to train?", by sign-up date
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6 }} role="group" aria-label="Period">
          {PERIODS.map((p) => (
            <Button
              key={p.key}
              variant={period === p.key ? 'primary' : 'secondary'}
              aria-pressed={period === p.key}
              onClick={() => setPeriod(p.key)}
            >
              {p.label}
            </Button>
          ))}
        </div>
      </div>
      {body}
    </section>
  );
}
