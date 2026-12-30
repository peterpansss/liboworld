/**
 * Tests for src/pages/admin/GiveawaysPage.tsx.
 *
 * Verifies:
 *   - loads list on mount and renders rows + featured badge
 *   - error state surfaces
 *   - clicking a row opens edit modal; create modal opens via "+ New giveaway"
 *   - validation: missing title / prize / dates
 *   - successful create calls createGiveaway with normalized input
 *   - successful edit calls updateGiveaway
 *   - delete button confirms and calls deleteGiveaway
 *   - draw winners confirms and calls drawGiveawayWinners + reloads winners
 *   - upload image flow calls uploadGiveawayImage and updates form.image_url
 */
/// <reference types="@testing-library/jest-dom" />
import * as React from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import type { Giveaway } from '../../src/lib/adminApi';

void React;

const listGiveawaysMock = vi.fn();
const createGiveawayMock = vi.fn();
const updateGiveawayMock = vi.fn();
const deleteGiveawayMock = vi.fn();
const drawGiveawayWinnersMock = vi.fn();
const uploadGiveawayImageMock = vi.fn();
const listGiveawayWinnersMock = vi.fn();
const translateTextsMock = vi.fn();
const sendWinnerEmailMock = vi.fn();

vi.mock('../../src/lib/adminApi', () => ({
  listGiveaways: () => listGiveawaysMock(),
  createGiveaway: (...a: unknown[]) => createGiveawayMock(...a),
  updateGiveaway: (...a: unknown[]) => updateGiveawayMock(...a),
  // The page imports the *WithReauth wrappers under the original names;
  // tests assert that the wrapper is invoked. We don't need to exercise
  // the re-auth modal here — it's covered separately in adminApi tests.
  deleteGiveawayWithReauth: (...a: unknown[]) => deleteGiveawayMock(...a),
  drawGiveawayWinnersWithReauth: (...a: unknown[]) => drawGiveawayWinnersMock(...a),
  sendGiveawayWinnerEmailWithReauth: (...a: unknown[]) => sendWinnerEmailMock(...a),
  uploadGiveawayImage: (...a: unknown[]) => uploadGiveawayImageMock(...a),
  listGiveawayWinners: (...a: unknown[]) => listGiveawayWinnersMock(...a),
  translateTexts: (...a: unknown[]) => translateTextsMock(...a),
  APP_LANGS: ['en', 'de', 'es', 'fr', 'pt', 'zh', 'ru', 'it', 'nl', 'pl', 'tr', 'id', 'ja', 'ko', 'hi', 'ar'],
  APP_LANG_LABEL: { de: 'German', es: 'Spanish', fr: 'French', pt: 'Portuguese', zh: 'Chinese', ru: 'Russian', it: 'Italian', nl: 'Dutch', pl: 'Polish', tr: 'Turkish', id: 'Indonesian', ja: 'Japanese', ko: 'Korean', hi: 'Hindi', ar: 'Arabic' },
}));

import { GiveawaysPage } from '../../src/pages/admin/GiveawaysPage';

const sample = (o: Partial<Giveaway> = {}) => ({
  id: 'gw-1',
  title: 'April Whey Drop',
  description: 'Win whey',
  prize_description: '1kg Whey',
  image_url: null,
  type: 'common',
  category: 'win',
  status: 'upcoming',
  tickets_per_entry: 1,
  max_entries_per_user: null,
  winner_count: 1,
  starts_at: '2025-04-01T00:00:00Z',
  ends_at: '2025-04-30T00:00:00Z',
  drawn_at: null,
  featured: false,
  created_at: '2025-01-01T00:00:00Z',
  entry_count: 0,
  ...o,
});

beforeEach(() => {
  listGiveawaysMock.mockReset();
  createGiveawayMock.mockReset();
  updateGiveawayMock.mockReset();
  deleteGiveawayMock.mockReset();
  drawGiveawayWinnersMock.mockReset();
  uploadGiveawayImageMock.mockReset();
  listGiveawayWinnersMock.mockReset();
  sendWinnerEmailMock.mockReset();
});

const pendingWinner = (o: Record<string, unknown> = {}) => ({
  id: 'w1', giveaway_id: 'gw-1', user_id: 'u1', name: 'Ada', email: 'ada@example.com', status: 'pending_claim',
  draw_number: 1, prize_claimed: false, prize_claimed_at: null, claim_deadline: null, payout_id: null,
  notified_at: null, seen_at: null, call_phone: '+4915112345678', created_at: '2025-05-01T00:00:00Z', ...o,
});

describe('GiveawaysPage winner email', () => {
  const openMembershipRound = async () => {
    listGiveawaysMock.mockResolvedValue([sample({ status: 'completed', entry_mode: 'membership' } as Partial<Giveaway>)]);
    render(<GiveawaysPage />);
    await waitFor(() => expect(screen.getByText('April Whey Drop')).toBeInTheDocument());
    fireEvent.click(screen.getByText('April Whey Drop'));
    await waitFor(() => expect(screen.getByText(/Winners \(1\)/)).toBeInTheDocument());
  };

  it('shows the tap-to-call number and "Email not sent yet"', async () => {
    listGiveawayWinnersMock.mockResolvedValue([pendingWinner()]);
    await openMembershipRound();
    const link = screen.getByRole('link', { name: '+4915112345678' });
    expect(link).toHaveAttribute('href', 'tel:+4915112345678');
    expect(screen.getByText('Email not sent yet')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send winner email' })).toBeInTheDocument();
  });

  it('shows "No number left" when the winner left no number', async () => {
    listGiveawayWinnersMock.mockResolvedValue([pendingWinner({ call_phone: null })]);
    await openMembershipRound();
    expect(screen.getByText('No number left')).toBeInTheDocument();
  });

  it('confirms, sends, reloads winners and shows the deadline', async () => {
    listGiveawayWinnersMock
      .mockResolvedValueOnce([pendingWinner()])
      .mockResolvedValue([pendingWinner({ notified_at: '2026-12-30T10:00:00Z', claim_deadline: '2027-01-06T10:00:00Z' })]);
    sendWinnerEmailMock.mockResolvedValue({ notified_at: '2026-12-30T10:00:00Z', claim_deadline: '2027-01-06T10:00:00Z' });
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    await openMembershipRound();
    fireEvent.click(screen.getByRole('button', { name: 'Send winner email' }));
    expect(confirmSpy.mock.calls[0][0]).toMatch(/Ada, ada@example.com.*7 days to claim start now/);
    await waitFor(() => expect(sendWinnerEmailMock).toHaveBeenCalledWith('w1', false));
    await waitFor(() => expect(listGiveawayWinnersMock).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/Email sent\. Claim by/));
    expect(screen.getByText(/Email sent 30 Dec 2026/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Resend email' })).toBeInTheDocument();
    confirmSpy.mockRestore();
  });

  it('does nothing when the confirm is cancelled', async () => {
    listGiveawayWinnersMock.mockResolvedValue([pendingWinner()]);
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    await openMembershipRound();
    fireEvent.click(screen.getByRole('button', { name: 'Send winner email' }));
    expect(sendWinnerEmailMock).not.toHaveBeenCalled();
    confirmSpy.mockRestore();
  });

  it('resend passes resend: true and warns the 7 days restart', async () => {
    listGiveawayWinnersMock.mockResolvedValue([pendingWinner({ notified_at: '2026-12-30T10:00:00Z', claim_deadline: '2027-01-06T10:00:00Z' })]);
    sendWinnerEmailMock.mockResolvedValue({ notified_at: '2026-12-31T10:00:00Z', claim_deadline: '2027-01-07T10:00:00Z' });
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    await openMembershipRound();
    fireEvent.click(screen.getByRole('button', { name: 'Resend email' }));
    expect(confirmSpy.mock.calls[0][0]).toMatch(/restart now/);
    await waitFor(() => expect(sendWinnerEmailMock).toHaveBeenCalledWith('w1', true));
    confirmSpy.mockRestore();
  });

  it.each([
    ['not_admin', 'Sign in again with 2-step login.'],
    ['send_failed', 'Email failed. Nothing changed, try again.'],
    ['not_pending', 'This winner is no longer waiting to claim, so no email was sent.'],
  ])('shows the inline message for %s', async (code, message) => {
    listGiveawayWinnersMock.mockResolvedValue([pendingWinner()]);
    sendWinnerEmailMock.mockRejectedValue(Object.assign(new Error(code), { code }));
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    await openMembershipRound();
    fireEvent.click(screen.getByRole('button', { name: 'Send winner email' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(message));
    confirmSpy.mockRestore();
  });

  it('no email step on a non-membership round', async () => {
    listGiveawaysMock.mockResolvedValue([sample({ status: 'completed' })]);
    listGiveawayWinnersMock.mockResolvedValue([pendingWinner()]);
    render(<GiveawaysPage />);
    await waitFor(() => expect(screen.getByText('April Whey Drop')).toBeInTheDocument());
    fireEvent.click(screen.getByText('April Whey Drop'));
    await waitFor(() => expect(screen.getByText(/Winners \(1\)/)).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: 'Send winner email' })).not.toBeInTheDocument();
  });
});

describe('GiveawaysPage', () => {
  it('loads and renders rows; featured badge appears', async () => {
    listGiveawaysMock.mockResolvedValue([
      sample({ featured: true }),
      sample({ id: 'gw-2', title: 'May Drop', featured: false }),
    ]);
    render(<GiveawaysPage />);
    await waitFor(() => expect(screen.getByText('April Whey Drop')).toBeInTheDocument());
    expect(screen.getByText('May Drop')).toBeInTheDocument();
    expect(screen.getByText(/Featured/i)).toBeInTheDocument();
  });

  it('shows list error banner', async () => {
    listGiveawaysMock.mockRejectedValue(new Error('list_failed'));
    render(<GiveawaysPage />);
    await waitFor(() => expect(screen.getByText('list_failed')).toBeInTheDocument());
  });

  it('"+ New giveaway" opens the create modal', async () => {
    listGiveawaysMock.mockResolvedValue([]);
    render(<GiveawaysPage />);
    await waitFor(() => expect(listGiveawaysMock).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('button', { name: /New giveaway/i }));
    await waitFor(() => expect(screen.getByText('New giveaway')).toBeInTheDocument());
  });

  it('clicking a row opens the edit modal with row data', async () => {
    listGiveawaysMock.mockResolvedValue([sample()]);
    render(<GiveawaysPage />);
    await waitFor(() => expect(screen.getByText('April Whey Drop')).toBeInTheDocument());
    fireEvent.click(screen.getByText('April Whey Drop'));
    await waitFor(() => expect(screen.getByText('Edit giveaway')).toBeInTheDocument());
    // form populated
    expect((document.querySelector('input[placeholder="e.g. April Protein Powder Drop"]') as HTMLInputElement).value).toBe('April Whey Drop');
  });

  it('completed giveaway loads winners list when opened', async () => {
    listGiveawaysMock.mockResolvedValue([sample({ status: 'completed' })]);
    listGiveawayWinnersMock.mockResolvedValue([
      { id: 'w1', giveaway_id: 'gw-1', user_id: 'u1', name: 'Ada', email: 'ada@example.com', status: 'paid', draw_number: 1, prize_claimed: true, prize_claimed_at: null, claim_deadline: null, payout_id: 'p1', payout_status: 'paid', payout_reference: 'PP-123', created_at: '2025-05-01T00:00:00Z' },
    ]);
    render(<GiveawaysPage />);
    await waitFor(() => expect(screen.getByText('April Whey Drop')).toBeInTheDocument());
    fireEvent.click(screen.getByText('April Whey Drop'));
    await waitFor(() => expect(listGiveawayWinnersMock).toHaveBeenCalledWith('gw-1'));
    await waitFor(() => expect(screen.getByText(/Winners \(1\)/)).toBeInTheDocument());
    // Readable row, not raw JSON
    expect(screen.getByText('Ada')).toBeInTheDocument();
    expect(screen.getByText('PP-123')).toBeInTheDocument();
    expect(screen.queryByText(/"user_id"/)).not.toBeInTheDocument();
  });

  it('validation: title missing → form error', async () => {
    listGiveawaysMock.mockResolvedValue([]);
    render(<GiveawaysPage />);
    await waitFor(() => expect(listGiveawaysMock).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('button', { name: /New giveaway/i }));
    await waitFor(() => expect(screen.getByText('New giveaway')).toBeInTheDocument());
    // Bypass HTML5 required
    document.querySelectorAll('input[required], textarea[required]').forEach((el) => el.removeAttribute('required'));
    fireEvent.click(screen.getByRole('button', { name: /Create giveaway/i }));
    await waitFor(() => expect(screen.getByText('Title is required.')).toBeInTheDocument());
  });

  it('validation: prize description missing → form error', async () => {
    listGiveawaysMock.mockResolvedValue([]);
    render(<GiveawaysPage />);
    await waitFor(() => expect(listGiveawaysMock).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('button', { name: /New giveaway/i }));
    await waitFor(() => expect(screen.getByText('New giveaway')).toBeInTheDocument());
    document.querySelectorAll('input[required], textarea[required]').forEach((el) => el.removeAttribute('required'));
    const titleInput = document.querySelector('input[placeholder="e.g. April Protein Powder Drop"]') as HTMLInputElement;
    fireEvent.change(titleInput, { target: { value: 'My Giveaway' } });
    fireEvent.click(screen.getByRole('button', { name: /Create giveaway/i }));
    await waitFor(() => expect(screen.getByText('Prize description is required.')).toBeInTheDocument());
  });

  it('validation: missing dates → form error', async () => {
    listGiveawaysMock.mockResolvedValue([]);
    render(<GiveawaysPage />);
    await waitFor(() => expect(listGiveawaysMock).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('button', { name: /New giveaway/i }));
    await waitFor(() => expect(screen.getByText('New giveaway')).toBeInTheDocument());
    document.querySelectorAll('input[required], textarea[required]').forEach((el) => el.removeAttribute('required'));
    fireEvent.change(document.querySelector('input[placeholder="e.g. April Protein Powder Drop"]') as HTMLInputElement, { target: { value: 'X' } });
    fireEvent.change(document.querySelector('input[placeholder="e.g. 1kg tub of Whey Protein"]') as HTMLInputElement, { target: { value: 'X' } });
    fireEvent.click(screen.getByRole('button', { name: /Create giveaway/i }));
    await waitFor(() => expect(screen.getByText('Start and end dates are required.')).toBeInTheDocument());
  });

  it('successful create calls createGiveaway with normalized input', async () => {
    listGiveawaysMock.mockResolvedValue([]);
    createGiveawayMock.mockResolvedValue({ id: 'new' });
    render(<GiveawaysPage />);
    await waitFor(() => expect(listGiveawaysMock).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('button', { name: /New giveaway/i }));
    await waitFor(() => expect(screen.getByText('New giveaway')).toBeInTheDocument());

    fireEvent.change(document.querySelector('input[placeholder="e.g. April Protein Powder Drop"]') as HTMLInputElement, { target: { value: '  My Giveaway  ' } });
    fireEvent.change(document.querySelector('input[placeholder="e.g. 1kg tub of Whey Protein"]') as HTMLInputElement, { target: { value: 'Big Prize' } });
    const dts = document.querySelectorAll('input[type="datetime-local"]');
    fireEvent.change(dts[0], { target: { value: '2025-04-01T08:00' } });
    fireEvent.change(dts[1], { target: { value: '2025-04-30T20:00' } });

    fireEvent.click(screen.getByRole('button', { name: /Create giveaway/i }));

    await waitFor(() => expect(createGiveawayMock).toHaveBeenCalledTimes(1));
    const input = createGiveawayMock.mock.calls[0][0];
    expect(input.title).toBe('My Giveaway');
    expect(input.prize_description).toBe('Big Prize');
    expect(input.tickets_per_entry).toBe(1);
    expect(input.winner_count).toBe(1);
    expect(input.max_entries_per_user).toBeNull();
    expect(input.starts_at).not.toBe('');
    expect(input.featured).toBe(false);
    // refresh after create
    expect(listGiveawaysMock).toHaveBeenCalledTimes(2);
  });

  it('translate fills every language with the English as _source, and the save sends it', async () => {
    listGiveawaysMock.mockResolvedValue([]);
    createGiveawayMock.mockResolvedValue({ id: 'new' });
    translateTextsMock.mockResolvedValue({ de: { title: 'Mein Gewinnspiel', prize_description: 'Großer Preis' } });
    render(<GiveawaysPage />);
    await waitFor(() => expect(listGiveawaysMock).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('button', { name: /New giveaway/i }));
    await waitFor(() => expect(screen.getByText('New giveaway')).toBeInTheDocument());
    expect(screen.getByText(/Not translated yet/)).toBeInTheDocument();

    fireEvent.change(document.querySelector('input[placeholder="e.g. April Protein Powder Drop"]') as HTMLInputElement, { target: { value: ' My Giveaway ' } });
    fireEvent.change(document.querySelector('input[placeholder="e.g. 1kg tub of Whey Protein"]') as HTMLInputElement, { target: { value: 'Big Prize' } });
    fireEvent.click(screen.getByRole('button', { name: /Translate all languages/i }));
    await waitFor(() => expect(screen.getByText('Translated into all 15 languages.')).toBeInTheDocument());
    // Only the filled English fields are sent, trimmed.
    expect(translateTextsMock).toHaveBeenCalledWith({ title: 'My Giveaway', prize_description: 'Big Prize' });

    // Editing the English afterwards marks the translations as outdated.
    fireEvent.change(document.querySelector('input[placeholder="e.g. 1kg tub of Whey Protein"]') as HTMLInputElement, { target: { value: 'Bigger Prize' } });
    expect(screen.getByText(/The English changed since the last translation/)).toBeInTheDocument();

    const dts = document.querySelectorAll('input[type="datetime-local"]');
    fireEvent.change(dts[0], { target: { value: '2025-04-01T08:00' } });
    fireEvent.change(dts[1], { target: { value: '2025-04-30T20:00' } });
    fireEvent.click(screen.getByRole('button', { name: /Create giveaway/i }));
    await waitFor(() => expect(createGiveawayMock).toHaveBeenCalledTimes(1));
    expect(createGiveawayMock.mock.calls[0][0].translations).toEqual({
      _source: { title: 'My Giveaway', prize_description: 'Big Prize' },
      de: { title: 'Mein Gewinnspiel', prize_description: 'Großer Preis' },
    });
  });

  it('successful edit calls updateGiveaway with id + patch', async () => {
    listGiveawaysMock.mockResolvedValue([sample()]);
    updateGiveawayMock.mockResolvedValue({ id: 'gw-1' });
    render(<GiveawaysPage />);
    await waitFor(() => expect(screen.getByText('April Whey Drop')).toBeInTheDocument());
    fireEvent.click(screen.getByText('April Whey Drop'));
    await waitFor(() => expect(screen.getByText('Edit giveaway')).toBeInTheDocument());

    const titleInput = document.querySelector('input[placeholder="e.g. April Protein Powder Drop"]') as HTMLInputElement;
    fireEvent.change(titleInput, { target: { value: 'April Whey Drop V2' } });
    fireEvent.click(screen.getByRole('button', { name: /Save changes/i }));

    await waitFor(() => expect(updateGiveawayMock).toHaveBeenCalledWith('gw-1', expect.objectContaining({
      title: 'April Whey Drop V2',
    })));
  });

  it('delete button confirms and calls deleteGiveaway', async () => {
    listGiveawaysMock.mockResolvedValue([sample()]);
    deleteGiveawayMock.mockResolvedValue(undefined);
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    render(<GiveawaysPage />);
    await waitFor(() => expect(screen.getByText('April Whey Drop')).toBeInTheDocument());
    fireEvent.click(screen.getByLabelText(/Delete April Whey Drop/));
    await waitFor(() => expect(deleteGiveawayMock).toHaveBeenCalledWith('gw-1'));
    confirmSpy.mockRestore();
  });

  it('delete is a no-op when user cancels confirm', async () => {
    listGiveawaysMock.mockResolvedValue([sample()]);
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    render(<GiveawaysPage />);
    await waitFor(() => expect(screen.getByText('April Whey Drop')).toBeInTheDocument());
    fireEvent.click(screen.getByLabelText(/Delete April Whey Drop/));
    expect(deleteGiveawayMock).not.toHaveBeenCalled();
    confirmSpy.mockRestore();
  });

  it('draw winners confirms and calls drawGiveawayWinners then reloads winners', async () => {
    listGiveawaysMock.mockResolvedValue([sample({ status: 'active' })]);
    drawGiveawayWinnersMock.mockResolvedValue(3);
    listGiveawayWinnersMock.mockResolvedValue([{ id: 'a', user_id: 'a' }, { id: 'b', user_id: 'b' }, { id: 'c', user_id: 'c' }]);
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    render(<GiveawaysPage />);
    await waitFor(() => expect(screen.getByText('April Whey Drop')).toBeInTheDocument());
    fireEvent.click(screen.getByText('April Whey Drop'));
    await waitFor(() => expect(screen.getByText('Edit giveaway')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: /Draw winners/i }));
    await waitFor(() => expect(drawGiveawayWinnersMock).toHaveBeenCalledWith('gw-1'));
    await waitFor(() => expect(screen.getByText(/Drew 3 winners/)).toBeInTheDocument());
    confirmSpy.mockRestore();
  });

  it('upload image: handleUpload sets image_url from uploadGiveawayImage', async () => {
    listGiveawaysMock.mockResolvedValue([]);
    uploadGiveawayImageMock.mockResolvedValue('https://cdn.libo/img.jpg');
    render(<GiveawaysPage />);
    await waitFor(() => expect(listGiveawaysMock).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('button', { name: /New giveaway/i }));
    await waitFor(() => expect(screen.getByText('New giveaway')).toBeInTheDocument());

    const file = new File(['xx'], 'img.png', { type: 'image/png' });
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    Object.defineProperty(fileInput, 'files', { value: [file] });
    fireEvent.change(fileInput);

    await waitFor(() => expect(uploadGiveawayImageMock).toHaveBeenCalledWith(file));
    await waitFor(() => {
      const url = (document.querySelector('input[placeholder="https://…"]') as HTMLInputElement).value;
      expect(url).toBe('https://cdn.libo/img.jpg');
    });
  });

  it('upload image error surfaces in form error banner', async () => {
    listGiveawaysMock.mockResolvedValue([]);
    uploadGiveawayImageMock.mockRejectedValue(new Error('too_big'));
    render(<GiveawaysPage />);
    await waitFor(() => expect(listGiveawaysMock).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('button', { name: /New giveaway/i }));
    await waitFor(() => expect(screen.getByText('New giveaway')).toBeInTheDocument());

    const file = new File(['xx'], 'img.png', { type: 'image/png' });
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    Object.defineProperty(fileInput, 'files', { value: [file] });
    fireEvent.change(fileInput);

    await waitFor(() => expect(screen.getByText('too_big')).toBeInTheDocument());
  });

  it('save error surfaces in form error banner', async () => {
    listGiveawaysMock.mockResolvedValue([sample()]);
    updateGiveawayMock.mockRejectedValue(new Error('save_failed'));
    render(<GiveawaysPage />);
    await waitFor(() => expect(screen.getByText('April Whey Drop')).toBeInTheDocument());
    fireEvent.click(screen.getByText('April Whey Drop'));
    await waitFor(() => expect(screen.getByText('Edit giveaway')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /Save changes/i }));
    await waitFor(() => expect(screen.getByText('save_failed')).toBeInTheDocument());
  });
});
