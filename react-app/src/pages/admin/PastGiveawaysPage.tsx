import { useEffect, useMemo, useState } from 'react';
import { colors } from '../../theme';
import { Button } from '../../components/admin/FormField';
import { GiveawayWinnersList } from '../../components/admin/GiveawayWinnersList';
import { listPastGiveaways, type PastGiveawayRow } from '../../lib/adminApi';
import { winnerDisplayStatus } from '../../lib/giveawayWinnerStatus';
import { safeUrl } from '../../utils/safeUrl';

/**
 * Past giveaways (admin only): every round that is completed or past its end
 * date, newest first, with its winners, claim and payout state and the redraw
 * chain. Members never see other members' wins (decision 10 Nov 2026); this
 * page is the admin's own record. Claim details stay on the Payouts page.
 */

const h1Style: React.CSSProperties = {
  margin: 0,
  fontFamily: 'Barlow Condensed, sans-serif',
  fontSize: 30,
  fontWeight: 800,
  color: colors.text,
  textTransform: 'uppercase',
  letterSpacing: 0.4,
};

function fmtDate(iso: string | null | undefined): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '-';
  return d.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/** The winner who currently holds the prize: not forfeited, latest draw. */
function currentWinnerLabel(r: PastGiveawayRow, now: Date): string {
  const live = r.winners.filter((w) => w.status !== 'forfeited');
  if (r.winners.length === 0) return 'No winner recorded';
  if (live.length === 0) return 'All winners forfeited';
  return live
    .map((w) => `${w.name || w.email || w.user_id.slice(0, 8)} (${winnerDisplayStatus(w, now)})`)
    .join(', ');
}

export function PastGiveawaysPage() {
  const [rows, setRows] = useState<PastGiveawayRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const now = useMemo(() => new Date(), [rows]);

  const load = async () => {
    setError(null);
    try {
      const list = await listPastGiveaways();
      setRows(list);
      // Newest round open by default.
      if (list[0]) setOpen(new Set([list[0].id]));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setRows([]);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const toggle = (id: string) =>
    setOpen((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <div style={{ padding: 28, maxWidth: 1400, margin: '0 auto' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
        <h1 style={h1Style}>Past giveaways</h1>
        <Button variant="secondary" onClick={() => void load()}>
          Refresh
        </Button>
      </div>
      <p style={{ color: colors.muted, fontSize: 13, marginTop: 0, marginBottom: 20, lineHeight: 1.5 }}>
        Every round that ended, newest first, with its winners. Admin only: members never see other members' wins.
        Bank and ID details stay on the Payouts page.
      </p>

      {error && (
        <div
          style={{
            padding: 12,
            marginBottom: 16,
            background: colors.errorDim,
            color: colors.error,
            borderRadius: 10,
            border: `1px solid ${colors.error}`,
            fontSize: 13,
          }}
        >
          {error}
        </div>
      )}

      {rows === null && <div style={{ color: colors.muted }}>Loading…</div>}
      {rows && rows.length === 0 && !error && <div style={{ color: colors.muted }}>No round has ended yet.</div>}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {(rows ?? []).map((r) => {
          const img = safeUrl(r.image_url);
          const isOpen = open.has(r.id);
          return (
            <div
              key={r.id}
              data-testid="past-giveaway"
              style={{ background: colors.bg2, border: `1px solid ${colors.border}`, borderRadius: 16, overflow: 'hidden' }}
            >
              <button
                type="button"
                onClick={() => toggle(r.id)}
                aria-expanded={isOpen}
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 14,
                  padding: 14,
                  background: 'transparent',
                  border: 'none',
                  color: colors.text,
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
              >
                {img ? (
                  <img src={img} alt="" style={{ width: 48, height: 48, borderRadius: 10, objectFit: 'cover', background: colors.bg3 }} />
                ) : (
                  <div style={{ width: 48, height: 48, borderRadius: 10, background: colors.bg3, flexShrink: 0 }} />
                )}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: 15 }}>{r.title}</div>
                  <div style={{ fontSize: 12, color: colors.muted }}>{r.prize_description}</div>
                  <div style={{ fontSize: 12, color: colors.muted, marginTop: 4 }}>
                    Ended {fmtDate(r.ends_at)} · {r.status}
                    {r.min_tier === 'premium' ? ' · Premium draw' : ''}
                  </div>
                </div>
                <div style={{ textAlign: 'right', fontSize: 12, color: colors.muted, minWidth: 160 }}>
                  <div>
                    <span style={{ color: colors.text, fontWeight: 700 }}>{r.entrant_count}</span> entrants ·{' '}
                    <span style={{ color: colors.text, fontWeight: 700 }}>{r.ticket_count}</span> entries
                  </div>
                  <div style={{ marginTop: 4, color: colors.text }}>{currentWinnerLabel(r, now)}</div>
                </div>
                <span aria-hidden style={{ color: colors.muted, fontSize: 12, marginLeft: 6 }}>
                  {isOpen ? '▲' : '▼'}
                </span>
              </button>
              {isOpen && (
                <div style={{ padding: '0 14px 14px' }}>
                  <div
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      color: colors.muted,
                      textTransform: 'uppercase',
                      letterSpacing: 0.5,
                      marginBottom: 6,
                    }}
                  >
                    Winners and redraws ({r.winners.length})
                  </div>
                  <GiveawayWinnersList winners={r.winners} now={now} />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
