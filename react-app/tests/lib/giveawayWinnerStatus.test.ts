import { describe, expect, it } from 'vitest';
import { winnerDisplayStatus, claimSubmitted } from '../../src/lib/giveawayWinnerStatus';

const now = new Date('2026-12-28T12:00:00Z');
const base = { status: null, claim_deadline: null, prize_claimed: null, payout_status: null };

describe('winnerDisplayStatus', () => {
  it('pending_claim before the deadline is pending, after it expired', () => {
    expect(winnerDisplayStatus({ ...base, status: 'pending_claim', claim_deadline: '2027-01-03T00:46:00Z' }, now)).toBe('pending');
    expect(winnerDisplayStatus({ ...base, status: 'pending_claim', claim_deadline: '2026-12-27T00:00:00Z' }, now)).toBe('expired');
  });
  it('maps verifying, paid, forfeited', () => {
    expect(winnerDisplayStatus({ ...base, status: 'verifying' }, now)).toBe('claimed');
    expect(winnerDisplayStatus({ ...base, status: 'paid' }, now)).toBe('paid');
    expect(winnerDisplayStatus({ ...base, status: 'forfeited' }, now)).toBe('forfeited');
  });
  it('a paid payout row wins over the winner status', () => {
    expect(winnerDisplayStatus({ ...base, status: 'verifying', payout_status: 'paid' }, now)).toBe('paid');
  });
  it('legacy rows (NULL status) use prize_claimed', () => {
    expect(winnerDisplayStatus({ ...base, prize_claimed: true }, now)).toBe('claimed');
    expect(winnerDisplayStatus(base, now)).toBe('pending');
  });
});

describe('claimSubmitted', () => {
  it('is true once any claim signal exists', () => {
    const none = { status: 'pending_claim', prize_claimed: false, prize_claimed_at: null, payout_id: null };
    expect(claimSubmitted(none)).toBe(false);
    expect(claimSubmitted({ ...none, payout_id: 'p1' })).toBe(true);
    expect(claimSubmitted({ ...none, status: 'verifying' })).toBe(true);
  });
});
