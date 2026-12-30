import { useState } from 'react';
import { colors } from '../../theme';
import { Button } from './FormField';
import type { GiveawayWinnerRow, GiveawayWinnerEmailResult } from '../../lib/adminApi';
import {
  winnerDisplayStatus,
  claimSubmitted,
  FORFEIT_REASON_LABEL,
  type WinnerDisplayStatus,
} from '../../lib/giveawayWinnerStatus';

/**
 * Readable winner rows for one round: who, which draw, claim and payout
 * state, and the redraw chain. Admin only. Claim details (bank / ID) are
 * never shown here: only whether they were submitted, with a link to the
 * Payouts page, which is where the admin already handles them.
 */

function fmt(iso: string | null | undefined): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '-';
  return d.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function chip(status: WinnerDisplayStatus): React.CSSProperties {
  let bg: string = colors.bg3;
  let fg: string = colors.muted;
  if (status === 'paid') {
    bg = colors.successDim;
    fg = colors.success;
  } else if (status === 'claimed') {
    bg = colors.accentDim;
    fg = colors.accent;
  } else if (status === 'pending') {
    bg = colors.warningDim;
    fg = colors.warning;
  } else if (status === 'expired' || status === 'forfeited') {
    bg = colors.errorDim;
    fg = colors.error;
  }
  return {
    display: 'inline-block',
    padding: '2px 8px',
    borderRadius: 8,
    background: bg,
    color: fg,
    fontSize: 10,
    fontWeight: 700,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  };
}

function Item({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <div style={{ fontSize: 10, color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.4, marginBottom: 2 }}>{label}</div>
      <div style={{ fontSize: 12, color: colors.text }}>{value}</div>
    </div>
  );
}

/** Inline message for a failed Send winner email call, by the edge function's error code. */
function winnerEmailErrorMessage(err: unknown): string {
  const e = err as { code?: string; notifiedAt?: string | null; message?: string } | null;
  switch (e?.code) {
    case 'not_admin':
      return 'Sign in again with 2-step login.';
    case 'not_pending':
      return 'This winner is no longer waiting to claim, so no email was sent.';
    case 'already_sent':
      return `The email was already sent${e.notifiedAt ? ` on ${fmt(e.notifiedAt)}` : ''}. Use Resend email to send it again.`;
    case 'send_failed':
      return 'Email failed. Nothing changed, try again.';
    default:
      return `Could not send the email${e?.message ? ` (${e.message})` : ''}. Try again.`;
  }
}

type SendEmail = (winner: GiveawayWinnerRow, resend: boolean) => Promise<GiveawayWinnerEmailResult>;

/**
 * Call number + winner email step for one membership-round winner. Noah phones
 * the winner first, then presses Send winner email, which emails them and
 * starts their 7-day claim window. Until then the win is hidden in the app.
 */
function WinnerEmailPanel({ w, onSendEmail }: { w: GiveawayWinnerRow; onSendEmail: SendEmail }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<GiveawayWinnerEmailResult | null>(null);
  const pending = w.status === 'pending_claim';
  const who = [w.name, w.email].filter(Boolean).join(', ') || 'this winner';

  const send = async (resend: boolean) => {
    const ok = window.confirm(
      resend
        ? `Resend the winner email to ${who} now? Their 7 days to claim restart now.`
        : `Send the winner email to ${who} now? Their 7 days to claim start now.`,
    );
    if (!ok) return;
    setBusy(true);
    setError(null);
    setSent(null);
    try {
      setSent(await onSendEmail(w, resend));
    } catch (err) {
      setError(winnerEmailErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      data-testid="winner-email-panel"
      style={{ marginTop: 8, paddingTop: 8, borderTop: `1px solid ${colors.border}`, display: 'flex', flexDirection: 'column', gap: 8 }}
    >
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 10 }}>
        <Item
          label="Call number"
          value={
            w.call_phone ? (
              <a href={`tel:${w.call_phone}`} style={{ color: colors.accent, fontWeight: 700 }}>
                {w.call_phone}
              </a>
            ) : (
              <span style={{ color: colors.muted }}>No number left</span>
            )
          }
        />
        <Item
          label="Winner email"
          value={
            w.notified_at ? (
              <span>
                Email sent {fmt(w.notified_at)}
                <br />
                Claim by {fmt(w.claim_deadline)}
              </span>
            ) : (
              <span style={{ color: colors.warning }}>Email not sent yet</span>
            )
          }
        />
      </div>
      {pending && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          {w.notified_at ? (
            <Button
              type="button"
              variant="ghost"
              disabled={busy}
              onClick={() => void send(true)}
              style={{ padding: '6px 12px', fontSize: 12 }}
            >
              {busy ? 'Sending…' : 'Resend email'}
            </Button>
          ) : (
            <Button type="button" disabled={busy} onClick={() => void send(false)}>
              {busy ? 'Sending…' : 'Send winner email'}
            </Button>
          )}
          {!w.notified_at && !busy && (
            <span style={{ fontSize: 11, color: colors.muted }}>Call the winner first. The win stays hidden in the app until the email goes out.</span>
          )}
        </div>
      )}
      {sent && (
        <div role="status" style={{ padding: 8, borderRadius: 8, background: colors.successDim, color: colors.success, fontSize: 12 }}>
          Email sent. Claim by {fmt(sent.claim_deadline)}.
        </div>
      )}
      {error && (
        <div role="alert" style={{ padding: 8, borderRadius: 8, background: colors.errorDim, color: colors.error, fontSize: 12 }}>
          {error}
        </div>
      )}
    </div>
  );
}

export function GiveawayWinnersList({
  winners,
  now = new Date(),
  onSendEmail,
}: {
  winners: GiveawayWinnerRow[];
  now?: Date;
  /** Membership rounds only: shows the call number and the Send winner email step per winner. */
  onSendEmail?: SendEmail;
}) {
  if (winners.length === 0) {
    return <div style={{ fontSize: 12, color: colors.muted }}>No winner recorded.</div>;
  }
  const byId = new Map(winners.map((w) => [w.id, w]));
  const label = (id: string | null) => {
    if (!id) return null;
    const w = byId.get(id);
    return w ? `${w.name || w.email || w.user_id.slice(0, 8)} (draw ${w.draw_number ?? 1})` : id.slice(0, 8);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {winners.map((w) => {
        const status = winnerDisplayStatus(w, now);
        const submitted = claimSubmitted(w);
        const replaces = label(w.replaces_winner_id);
        const replacement = label(w.replacement_winner_id);
        return (
          <div
            key={w.id}
            data-testid="giveaway-winner-row"
            style={{ padding: 10, borderRadius: 10, border: `1px solid ${colors.border}`, background: colors.bg2 }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 8 }}>
              <span style={{ fontWeight: 700, color: colors.text, fontSize: 13 }}>{w.name || 'No name'}</span>
              <span style={{ color: colors.muted, fontSize: 12 }}>{w.email ?? w.user_id}</span>
              <span style={{ fontSize: 11, color: colors.muted }}>Draw {w.draw_number ?? 1}</span>
              <span style={chip(status)}>{status}</span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 10 }}>
              <Item label="Drawn" value={fmt(w.created_at)} />
              <Item label="Claim deadline" value={fmt(w.claim_deadline)} />
              <Item label="Claimed at" value={fmt(w.prize_claimed_at)} />
              <Item
                label="Claim details"
                value={
                  submitted ? (
                    <span>
                      Submitted{' '}
                      {w.payout_id && (
                        <a href="/admin/payouts" style={{ color: colors.accent }}>
                          (open in Payouts)
                        </a>
                      )}
                    </span>
                  ) : (
                    'Not yet'
                  )
                }
              />
              <Item label="Notified" value={fmt(w.notified_at)} />
              <Item label="Seen in app" value={fmt(w.seen_at)} />
              <Item label="Payout" value={w.payout_status ?? (w.payout_id ? 'linked' : '-')} />
              <Item label="Paid" value={w.paid_at ? `${fmt(w.paid_at)}${w.payout_method ? ` · ${w.payout_method}` : ''}` : '-'} />
              <Item label="Payout reference" value={w.payout_reference || '-'} />
            </div>
            {(w.forfeited_at || replaces || replacement || w.redraw_result) && (
              <div style={{ marginTop: 8, paddingTop: 8, borderTop: `1px solid ${colors.border}`, fontSize: 12, color: colors.muted, lineHeight: 1.6 }}>
                {replaces && <div>Replaces {replaces}</div>}
                {w.forfeited_at && (
                  <div>
                    Forfeited {fmt(w.forfeited_at)}
                    {w.forfeit_reason ? `: ${FORFEIT_REASON_LABEL[w.forfeit_reason] ?? w.forfeit_reason}` : ''}
                  </div>
                )}
                {replacement && (
                  <div>
                    Replaced by {replacement}
                    {w.replacement_drawn_at ? ` on ${fmt(w.replacement_drawn_at)}` : ''}
                  </div>
                )}
                {w.redraw_result === 'no_entrants_left' && <div>Redraw found no entrants left.</div>}
              </div>
            )}
            {onSendEmail && <WinnerEmailPanel w={w} onSendEmail={onSendEmail} />}
          </div>
        );
      })}
    </div>
  );
}
