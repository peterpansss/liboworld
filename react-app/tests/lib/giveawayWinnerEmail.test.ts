/**
 * Tests for sendGiveawayWinnerEmail_unsafe (src/lib/adminApi.ts): request body
 * shape for the giveaway_winner_email edge function and how non-2xx bodies
 * (read from error.context, a Response) map to error codes.
 */
import { describe, expect, it, vi, beforeEach } from 'vitest';

const invokeMock = vi.fn();

vi.mock('../../src/lib/supabase', () => ({
  supabase: {
    functions: { invoke: (...a: unknown[]) => invokeMock(...a) },
  },
}));

import { sendGiveawayWinnerEmail_unsafe, GiveawayWinnerEmailError } from '../../src/lib/adminApi';

const httpError = (status: number, body: unknown) => ({
  data: null,
  error: Object.assign(new Error(`Edge Function returned a non-2xx status code`), {
    context: new Response(JSON.stringify(body), { status }),
  }),
});

beforeEach(() => invokeMock.mockReset());

describe('sendGiveawayWinnerEmail_unsafe', () => {
  it('sends winner_id only, returns notified_at + claim_deadline', async () => {
    invokeMock.mockResolvedValue({ data: { ok: true, notified_at: 'n', claim_deadline: 'd' }, error: null });
    await expect(sendGiveawayWinnerEmail_unsafe('w1')).resolves.toEqual({ notified_at: 'n', claim_deadline: 'd' });
    expect(invokeMock).toHaveBeenCalledWith('giveaway_winner_email', { body: { winner_id: 'w1' } });
  });

  it('passes resend: true', async () => {
    invokeMock.mockResolvedValue({ data: { ok: true, notified_at: 'n', claim_deadline: 'd' }, error: null });
    await sendGiveawayWinnerEmail_unsafe('w1', true);
    expect(invokeMock).toHaveBeenCalledWith('giveaway_winner_email', { body: { winner_id: 'w1', resend: true } });
  });

  it.each([
    [403, 'not_admin'],
    [409, 'not_pending'],
    [502, 'send_failed'],
  ])('maps %i %s from error.context', async (status, code) => {
    invokeMock.mockResolvedValue(httpError(status, { ok: false, error: code }));
    const err = await sendGiveawayWinnerEmail_unsafe('w1').catch((e) => e);
    expect(err).toBeInstanceOf(GiveawayWinnerEmailError);
    expect(err.code).toBe(code);
  });

  it('keeps notified_at for already_sent', async () => {
    invokeMock.mockResolvedValue(httpError(409, { ok: false, error: 'already_sent', notified_at: '2026-12-30T10:00:00Z' }));
    const err = await sendGiveawayWinnerEmail_unsafe('w1').catch((e) => e);
    expect(err.code).toBe('already_sent');
    expect(err.notifiedAt).toBe('2026-12-30T10:00:00Z');
  });

  it('unreadable body falls back to unknown', async () => {
    invokeMock.mockResolvedValue({ data: null, error: new Error('Failed to send a request to the Edge Function') });
    const err = await sendGiveawayWinnerEmail_unsafe('w1').catch((e) => e);
    expect(err.code).toBe('unknown');
  });
});
