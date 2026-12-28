// Admin member page: the member's training plans (plans / plan_sessions /
// plan_session_items). Loads its own data so a failure here never blanks the
// rest of the member modal (same pattern as UserCodes / TrainingStylesPicks).

import { useEffect, useMemo, useState } from 'react';
import { colors } from '../../theme';
import { fetchUserPlans, listExercises, type AdminPlan, type AdminPlanSession } from '../../lib/adminApi';
import {
  buildExerciseNameLookup,
  formatPlanDose,
  humanize,
  PHASE_LABEL,
  planOrigin,
  PLAN_ORIGIN_HINT,
  PLAN_ORIGIN_LABEL,
  prettifyExerciseKey,
} from '../../lib/memberPlans';

function formatDate(iso: string | null | undefined): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

const STATUS_STYLE: Record<string, React.CSSProperties> = {
  active: { background: colors.accentDim, color: colors.accent, border: `1px solid ${colors.accent}` },
  draft: { background: colors.warningDim, color: colors.warning, border: `1px solid ${colors.warning}` },
  archived: { background: colors.bg3, color: colors.muted, border: `1px solid ${colors.border}` },
};

const badge: React.CSSProperties = {
  padding: '3px 10px',
  borderRadius: 8,
  fontSize: 11,
  fontWeight: 700,
  letterSpacing: 0.5,
  textTransform: 'uppercase',
  whiteSpace: 'nowrap',
};

const label: React.CSSProperties = {
  fontSize: 11,
  fontWeight: 700,
  color: colors.muted,
  textTransform: 'uppercase',
  letterSpacing: 0.5,
  marginBottom: 4,
};

function Item({ title, value }: { title: string; value: string | null | undefined }) {
  return (
    <div>
      <div style={label}>{title}</div>
      <div style={{ fontSize: 13, color: value ? colors.text : colors.dim }}>{value || 'Not set'}</div>
    </div>
  );
}

export function MemberPlans({ userId }: { userId: string }) {
  const [plans, setPlans] = useState<AdminPlan[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [names, setNames] = useState<((key: string) => string) | null>(null);
  const [open, setOpen] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let cancelled = false;
    setPlans(null);
    setErr(null);
    setOpen({});
    fetchUserPlans(userId)
      .then((p) => { if (!cancelled) setPlans(p); })
      .catch((e: unknown) => { if (!cancelled) setErr(e instanceof Error ? e.message : 'Could not load plans'); });
    return () => { cancelled = true; };
  }, [userId]);

  // Exercise names only when there is something to name. Failing this is
  // harmless: names fall back to the prettified slug.
  const hasItems = useMemo(() => (plans ?? []).some((p) => p.sessions.some((s) => s.items.length > 0)), [plans]);
  useEffect(() => {
    if (!hasItems || names) return;
    let cancelled = false;
    listExercises()
      .then((rows) => { if (!cancelled) setNames(() => buildExerciseNameLookup(rows)); })
      .catch(() => { /* keep slug fallback */ });
    return () => { cancelled = true; };
  }, [hasItems, names]);

  const nameOf = names ?? prettifyExerciseKey;

  if (err) return <div style={{ fontSize: 13, color: colors.error, padding: '8px 0' }}>Could not load plans: {err}</div>;
  if (plans === null) return <div style={{ fontSize: 13, color: colors.muted, padding: '8px 0' }}>Loading...</div>;
  if (plans.length === 0) {
    return (
      <div style={{ fontSize: 13, color: colors.muted, padding: '8px 0' }} data-testid="member-plans-empty">
        No training plans yet.
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }} data-testid="member-plans">
      {plans.map((p) => {
        const origin = planOrigin(p.source);
        const status = (p.status ?? 'draft').toLowerCase();
        const isOpen = !!open[p.id];
        const schedule =
          p.duration_weeks || p.frequency
            ? `${p.duration_weeks ?? '?'} weeks x ${p.frequency ?? '?'} days/week`
            : null;
        return (
          <div
            key={p.id}
            style={{ background: colors.bg3, border: `1px solid ${colors.border}`, borderRadius: 12, padding: 14 }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
              <span style={{ fontSize: 14, fontWeight: 700, color: colors.text, flex: '1 1 auto' }}>
                {p.name || 'Untitled plan'}
              </span>
              <span style={{ ...badge, ...(STATUS_STYLE[status] ?? STATUS_STYLE.archived) }}>{status}</span>
              <span
                title={PLAN_ORIGIN_HINT[origin]}
                style={{
                  ...badge,
                  background: colors.bg2,
                  color: origin === 'unknown' ? colors.dim : colors.text,
                  border: `1px solid ${colors.border}`,
                }}
              >
                {PLAN_ORIGIN_LABEL[origin]}
              </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 12 }}>
              <Item title="Made" value={formatDate(p.created_at)} />
              <Item title="Started" value={p.activated_at ? formatDate(p.activated_at) : null} />
              <Item title="Archived" value={p.archived_at ? formatDate(p.archived_at) : null} />
              <Item title="Schedule" value={schedule} />
              <Item title="Split" value={humanize(p.split_type)} />
              <Item title="Sessions done" value={String(p.completed_session_count ?? 0)} />
              <Item title="Goal" value={humanize(p.goal)} />
              <Item title="Experience" value={humanize(p.experience)} />
              <Item title="Equipment" value={humanize(p.equipment)} />
              {(p.focus_muscles?.length ?? 0) > 0 && <Item title="Focus" value={p.focus_muscles!.map((m) => humanize(m)).join(', ')} />}
              {(p.neglect_muscles?.length ?? 0) > 0 && <Item title="Less of" value={p.neglect_muscles!.map((m) => humanize(m)).join(', ')} />}
              <Item title="Origin" value={PLAN_ORIGIN_HINT[origin]} />
            </div>

            <button
              type="button"
              onClick={() => setOpen((o) => ({ ...o, [p.id]: !o[p.id] }))}
              style={{
                marginTop: 12,
                background: 'transparent',
                border: 'none',
                padding: 0,
                color: colors.accent,
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {isOpen ? 'Hide sessions' : `Show sessions (${p.sessions.length})`}
            </button>

            {isOpen && (
              <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 10 }}>
                {p.sessions.length === 0 ? (
                  <div style={{ fontSize: 13, color: colors.muted }}>No sessions in this plan.</div>
                ) : (
                  p.sessions.map((s, i) => <SessionBlock key={s.id} session={s} index={i} nameOf={nameOf} />)
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function SessionBlock({
  session,
  index,
  nameOf,
}: {
  session: AdminPlanSession;
  index: number;
  nameOf: (key: string) => string;
}) {
  const title = session.label || `Session ${(session.session_index ?? index) + 1}`;
  const focus = (session.focus_muscles ?? []).map((m) => humanize(m)).filter(Boolean).join(', ');
  return (
    <div style={{ border: `1px solid ${colors.border}`, borderRadius: 12, padding: 10 }}>
      <div style={{ fontSize: 13, fontWeight: 700, color: colors.text, marginBottom: 6 }}>
        {title}
        {focus && <span style={{ fontWeight: 400, color: colors.muted }}> · {focus}</span>}
      </div>
      {session.items.length === 0 ? (
        <div style={{ fontSize: 12, color: colors.muted }}>No exercises.</div>
      ) : (
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
          <tbody>
            {session.items.map((it) => (
              <tr key={it.id} style={{ borderTop: `1px solid ${colors.border}` }}>
                <td style={{ padding: '5px 4px', color: colors.muted, width: 80, whiteSpace: 'nowrap' }}>
                  {it.phase ? PHASE_LABEL[it.phase] ?? humanize(it.phase) : 'Main'}
                </td>
                <td style={{ padding: '5px 4px', color: colors.text }} title={it.exercise_id}>
                  {nameOf(it.exercise_id)}
                  {it.notes && <span style={{ color: colors.dim }}> · {it.notes}</span>}
                </td>
                <td style={{ padding: '5px 4px', color: colors.muted, textAlign: 'right', whiteSpace: 'nowrap' }}>
                  {formatPlanDose(it)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
