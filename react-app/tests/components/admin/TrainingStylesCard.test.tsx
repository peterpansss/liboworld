/**
 * Training styles: formatting helpers (src/lib/trainingStyles.ts) and the
 * Dashboard card (src/components/admin/TrainingStylesCard.tsx).
 */
/// <reference types="@testing-library/jest-dom" />
import * as React from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import {
  formatCombo,
  formatTrainingStyles,
  locationRows,
  parseTrainingStylesSummary,
  percentOf,
  styleBars,
} from '../../../src/lib/trainingStyles';

void React;

const fetchSummaryMock = vi.fn();
vi.mock('../../../src/lib/adminApi', () => ({
  fetchTrainingStylesSummary: (days: number | null) => fetchSummaryMock(days),
}));

import { TrainingStylesCard } from '../../../src/components/admin/TrainingStylesCard';

const raw = {
  days: 30,
  new_members: 12,
  answered: 10,
  show_everything: 2,
  by_style: { core: 5, strength: 3, glutes_legs: 5, new_style: 1 },
  by_location: { gym_only: 4, home_only: 3, both: 2, other: 0, unknown: 1 },
  top_combos: [
    { styles: ['core', 'glutes_legs'], count: 3 },
    { styles: ['strength'], count: 2 },
  ],
};

describe('training styles helpers', () => {
  it('formats one member', () => {
    expect(formatTrainingStyles(null)).toBe('Not asked yet');
    expect(formatTrainingStyles([])).toBe('Show me everything');
    expect(formatTrainingStyles(['core', 'upper_body'])).toBe('Core and abs, Upper body');
    expect(formatCombo(['hiit_cardio', 'mobility'])).toBe('HIIT and cardio + Mobility and stretching');
  });

  it('percent is safe with zero', () => {
    expect(percentOf(3, 0)).toBe(0);
    expect(percentOf(1, 3)).toBe(33);
  });

  it('parses missing keys as zero', () => {
    const s = parseTrainingStylesSummary({ answered: '4' });
    expect(s.answered).toBe(4);
    expect(s.show_everything).toBe(0);
    expect(s.by_location.both).toBe(0);
    expect(s.top_combos).toEqual([]);
    expect(s.days).toBeNull();
  });

  it('lists all known styles, most picked first, ties in fixed order, unknown ids kept', () => {
    const bars = styleBars(parseTrainingStylesSummary(raw));
    expect(bars.map((b) => b.id)).toEqual([
      'core', 'glutes_legs', 'strength', 'new_style', 'bodyweight', 'hiit_cardio', 'upper_body', 'mobility',
    ]);
    expect(bars[0]).toEqual({ id: 'core', label: 'Core and abs', count: 5, percent: 50 });
    expect(bars.find((b) => b.id === 'mobility')?.count).toBe(0);
  });

  it('location rows hide empty other/unknown', () => {
    const rows = locationRows(parseTrainingStylesSummary(raw));
    expect(rows.map((r) => r.key)).toEqual(['gym_only', 'home_only', 'both', 'unknown']);
    expect(rows[0].percent).toBe(40);
  });
});

describe('TrainingStylesCard', () => {
  beforeEach(() => fetchSummaryMock.mockReset());

  it('renders the summary for 30 days by default', async () => {
    fetchSummaryMock.mockResolvedValue(parseTrainingStylesSummary(raw));
    render(<TrainingStylesCard />);
    await waitFor(() => expect(screen.getByTestId('training-styles-headline')).toBeInTheDocument());
    expect(fetchSummaryMock).toHaveBeenCalledWith(30);
    expect(screen.getByTestId('training-styles-headline').textContent).toBe(
      '10 answered (of 12 new members), 2 chose Show me everything',
    );
    expect(screen.getByText('Core and abs + Glutes and legs')).toBeInTheDocument();
    expect(screen.getByText('Gym and home')).toBeInTheDocument();
    expect(screen.getAllByText('5 · 50%')).toHaveLength(2);
  });

  it('switches period', async () => {
    fetchSummaryMock.mockResolvedValue(parseTrainingStylesSummary(raw));
    render(<TrainingStylesCard />);
    await waitFor(() => expect(fetchSummaryMock).toHaveBeenCalledWith(30));
    fireEvent.click(screen.getByRole('button', { name: 'All time' }));
    await waitFor(() => expect(fetchSummaryMock).toHaveBeenCalledWith(null));
    fireEvent.click(screen.getByRole('button', { name: '7 days' }));
    await waitFor(() => expect(fetchSummaryMock).toHaveBeenCalledWith(7));
  });

  it('says Not available yet when the RPC is missing', async () => {
    fetchSummaryMock.mockResolvedValue('unavailable');
    render(<TrainingStylesCard />);
    await waitFor(() => expect(screen.getByText(/Not available yet/)).toBeInTheDocument());
  });
});
