import { useEffect, useMemo, useState } from 'react';
import { colors } from '../../theme';
import { Button } from './FormField';
import { listGiveawayMembers, type GiveawayMemberRow, type Giveaway } from '../../lib/adminApi';

/**
 * Who is in a membership round, and who already qualifies (a points-earning
 * workout inside the round, the draw's own rule). Since 9 Dec 2026 one such
 * workout also joins the member automatically. Rendered inside the giveaway
 * edit form, so controls are type="button" and never submit the outer form.
 */
type Filter = 'all' | 'qualified' | 'not_qualified';

function fmt(iso: string | null): string {
  if (!iso) return '-';
  const d = new Date(iso);
  return d.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export function GiveawayMembersPanel({ giveaway }: { giveaway: Pick<Giveaway, 'id' | 'starts_at' | 'ends_at'> }) {
  const [rows, setRows] = useState<GiveawayMemberRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [open, setOpen] = useState(true);

  const load = async () => {
    setError(null);
    try {
      setRows(await listGiveawayMembers(giveaway));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [giveaway.id]);

  const qualifiedCount = rows?.filter((r) => r.qualified).length ?? 0;
  const shown = useMemo(() => {
    const list = rows ?? [];
    if (filter === 'qualified') return list.filter((r) => r.qualified);
    if (filter === 'not_qualified') return list.filter((r) => !r.qualified);
    return list;
  }, [rows, filter]);

  const chip = (value: Filter, label: string) => (
    <button
      type="button"
      onClick={() => setFilter(value)}
      style={{
        fontSize: 12,
        padding: '4px 10px',
        borderRadius: 12,
        border: `1px solid ${filter === value ? colors.accent : colors.border}`,
        background: filter === value ? colors.accentDim : 'transparent',
        color: colors.text,
        cursor: 'pointer',
      }}
    >
      {label}
    </button>
  );

  return (
    <div
      style={{
        marginTop: 8,
        marginBottom: 16,
        padding: 12,
        background: colors.bg3,
        border: `1px solid ${colors.border}`,
        borderRadius: 10,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          style={{
            all: 'unset',
            cursor: 'pointer',
            fontSize: 11,
            fontWeight: 700,
            color: colors.muted,
            textTransform: 'uppercase',
            letterSpacing: 0.5,
          }}
        >
          {open ? '▾' : '▸'} Members in this round ({rows ? `${rows.length} joined, ${qualifiedCount} qualified` : 'loading'})
        </button>
        <Button type="button" variant="ghost" onClick={() => void load()}>Refresh</Button>
      </div>

      {open && (
        <>
          <div style={{ fontSize: 12, color: colors.muted, margin: '6px 0 10px' }}>
            Joined = in the round (one workout that earns points joins automatically, or they opened the giveaway screen).
            Qualified = at least one workout that earned points between {fmt(giveaway.starts_at)} and {fmt(giveaway.ends_at)}.
            Only qualified members get entries at the draw.
          </div>

          <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
            {chip('all', `All (${rows?.length ?? 0})`)}
            {chip('qualified', `Qualified (${qualifiedCount})`)}
            {chip('not_qualified', `Not yet (${(rows?.length ?? 0) - qualifiedCount})`)}
          </div>

          {error && <div style={{ fontSize: 12, color: colors.error }}>Could not load members: {error}</div>}

          {rows && shown.length === 0 && !error && (
            <div style={{ fontSize: 12, color: colors.muted }}>Nobody here yet.</div>
          )}

          {shown.length > 0 && (
            <div style={{ maxHeight: 320, overflowY: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                <thead>
                  <tr style={{ color: colors.muted, textAlign: 'left' }}>
                    <th style={{ padding: '4px 6px' }}>Member</th>
                    <th style={{ padding: '4px 6px' }}>Joined</th>
                    <th style={{ padding: '4px 6px' }}>Country</th>
                    <th style={{ padding: '4px 6px', textAlign: 'right' }}>Workouts in round</th>
                    <th style={{ padding: '4px 6px' }}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((r) => (
                    <tr key={r.user_id} style={{ borderTop: `1px solid ${colors.border}` }}>
                      <td style={{ padding: '6px', color: colors.text }}>
                        {r.name || '(no name)'}
                        {r.email && <div style={{ color: colors.muted, fontSize: 11 }}>{r.email}</div>}
                      </td>
                      <td style={{ padding: '6px', color: colors.muted }}>{fmt(r.joined_at)}</td>
                      <td style={{ padding: '6px', color: colors.muted }}>{r.country ?? '-'}</td>
                      <td style={{ padding: '6px', textAlign: 'right', color: colors.text }}>{r.workouts_in_round}</td>
                      <td style={{ padding: '6px', color: r.qualified ? colors.success : colors.muted }}>
                        {r.qualified ? 'Qualified' : 'Needs a workout'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
