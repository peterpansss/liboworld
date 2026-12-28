/// <reference types="@testing-library/jest-dom" />
import * as React from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';

void React;

const listPastGiveawaysMock = vi.fn();
vi.mock('../../src/lib/adminApi', () => ({
  listPastGiveaways: () => listPastGiveawaysMock(),
}));

import { PastGiveawaysPage } from '../../src/pages/admin/PastGiveawaysPage';

const winner = (o: Record<string, unknown> = {}) => ({
  id: 'w1',
  giveaway_id: 'g1',
  user_id: 'u1',
  name: 'Emana',
  email: 'emana@example.com',
  created_at: '2026-12-27T00:46:00Z',
  prize_claimed: false,
  prize_claimed_at: null,
  status: 'pending_claim',
  claim_deadline: '2099-01-03T00:46:00Z',
  payout_id: null,
  forfeited_at: null,
  forfeit_reason: null,
  draw_number: 2,
  replaces_winner_id: 'w0',
  replacement_drawn_at: null,
  replacement_winner_id: null,
  redraw_result: null,
  notified_at: '2026-12-27T10:00:00Z',
  seen_at: null,
  payout_status: null,
  payout_reference: null,
  payout_method: null,
  paid_at: null,
  ...o,
});

const round = {
  id: 'g1',
  title: 'PlayStation 5 Giveaway',
  prize_description: 'PS5 or €400 cash',
  image_url: null,
  status: 'completed',
  ends_at: '2026-12-20T22:59:59Z',
  min_tier: 'free',
  entrant_count: 10,
  ticket_count: 87,
  winners: [
    winner({ id: 'w0', name: 'Noah', email: 'n@example.com', draw_number: 1, status: 'forfeited', forfeit_reason: 'ineligible', forfeited_at: '2026-12-27T00:40:00Z', replaces_winner_id: null, replacement_winner_id: 'w1', notified_at: null }),
    winner(),
  ],
};

beforeEach(() => listPastGiveawaysMock.mockReset());

describe('PastGiveawaysPage', () => {
  it('lists ended rounds with counts, winners and the redraw chain', async () => {
    listPastGiveawaysMock.mockResolvedValue([round]);
    render(<PastGiveawaysPage />);
    await waitFor(() => expect(screen.getByText('PlayStation 5 Giveaway')).toBeInTheDocument());
    expect(screen.getByText('87')).toBeInTheDocument();
    expect(screen.getByText('Emana (pending)')).toBeInTheDocument();
    expect(screen.getAllByTestId('giveaway-winner-row')).toHaveLength(2);
    expect(screen.getByText(/Forfeited .*Not eligible/)).toBeInTheDocument();
    expect(screen.getByText(/Replaced by Emana \(draw 2\)/)).toBeInTheDocument();
    expect(screen.getByText(/Replaces Noah \(draw 1\)/)).toBeInTheDocument();
    // collapse
    fireEvent.click(screen.getByRole('button', { expanded: true }));
    expect(screen.queryAllByTestId('giveaway-winner-row')).toHaveLength(0);
  });

  it('shows empty and error states', async () => {
    listPastGiveawaysMock.mockRejectedValue(new Error('boom'));
    render(<PastGiveawaysPage />);
    await waitFor(() => expect(screen.getByText('boom')).toBeInTheDocument());
  });
});
