/**
 * Plain-language status for a giveaway winner row, for the admin.
 *
 * Server statuses (supabase-migration-giveaway-claims.sql):
 *   pending_claim -> 'pending' (or 'expired' once claim_deadline has passed;
 *                    since 27 Dec 2026 nothing auto-forfeits, so a lapsed
 *                    claim stays pending_claim until Noah acts)
 *   verifying     -> 'claimed' (claim details sent, ID check / payment open)
 *   paid          -> 'paid'
 *   forfeited     -> 'forfeited'
 * NULL = a legacy points-mode win: 'claimed' if prize_claimed, else 'pending'.
 */
export type WinnerDisplayStatus = 'pending' | 'claimed' | 'paid' | 'forfeited' | 'expired';

export type WinnerStatusInput = {
  status: string | null;
  claim_deadline: string | null;
  prize_claimed: boolean | null;
  payout_status?: string | null;
};

export function winnerDisplayStatus(w: WinnerStatusInput, now: Date = new Date()): WinnerDisplayStatus {
  if (w.status === 'paid' || w.payout_status === 'paid') return 'paid';
  if (w.status === 'forfeited') return 'forfeited';
  if (w.status === 'verifying') return 'claimed';
  if (w.status === 'pending_claim') {
    const d = w.claim_deadline ? new Date(w.claim_deadline) : null;
    return d && !isNaN(d.getTime()) && d.getTime() < now.getTime() ? 'expired' : 'pending';
  }
  return w.prize_claimed ? 'claimed' : 'pending';
}

export const FORFEIT_REASON_LABEL: Record<string, string> = {
  unclaimed: 'Not claimed in time',
  failed_verification: 'Failed ID / age check',
  ineligible: 'Not eligible',
  declined: 'Declined the prize',
};

/** True when the winner has sent claim details (without exposing them). */
export function claimSubmitted(w: { status: string | null; prize_claimed: boolean | null; prize_claimed_at: string | null; payout_id: string | null }): boolean {
  return !!(w.prize_claimed || w.prize_claimed_at || w.payout_id || w.status === 'verifying' || w.status === 'paid');
}
