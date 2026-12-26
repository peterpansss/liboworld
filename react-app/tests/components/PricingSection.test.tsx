/**
 * Tests for src/components/PricingSection.tsx.
 *
 * Ladder-style since 26 Dec 2026 (Noah): no Free plan card; three cards (the
 * first 14 days, Premium monthly €17.99, Premium yearly €89.99 "Best value")
 * and one shared Premium perk list. Training and Elite are not sold
 * (21 Dec 2026). Giveaways are paid-only, so no Free entries are claimed.
 */
/// <reference types="@testing-library/jest-dom" />
import * as React from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import PricingSection from '../../src/components/PricingSection';
import {
  MONTHLY_PRICE, YEARLY_PRICE, YEARLY_DISCOUNT, ELITE_AVAILABLE, TRAINING_AVAILABLE, VISIBLE_TIER_IDS, PREMIUM_PERKS,
} from '../../src/data/tiers';

void React;
const eur = (n: number) => `€${n.toFixed(2)}`;

function renderSection() {
  return render(
    <MemoryRouter>
      <PricingSection />
    </MemoryRouter>,
  );
}

describe('PricingSection', () => {
  it('prices Premium at €17.99 a month or €89.99 a year, 58% off (21 Dec 2026)', () => {
    expect(MONTHLY_PRICE.premium).toBe(17.99);
    expect(YEARLY_PRICE.premium).toBe(89.99);
    expect(YEARLY_DISCOUNT.premium).toBe(Math.round((1 - 89.99 / (17.99 * 12)) * 100));
    expect(YEARLY_DISCOUNT.premium).toBe(58);
  });

  it('renders three cards: 14 days free, Premium monthly, Premium yearly', () => {
    const { container } = renderSection();
    expect(screen.getByRole('heading', { name: /Simple pricing\. Real rewards\./i })).toBeInTheDocument();
    expect(container.querySelectorAll('article.pricing-card')).toHaveLength(3);
    expect(screen.getByText('14 days free')).toBeInTheDocument();
    expect(screen.getByText('Premium monthly')).toBeInTheDocument();
    expect(screen.getByText('Premium yearly')).toBeInTheDocument();
    expect(screen.getByText(eur(MONTHLY_PRICE.premium))).toBeInTheDocument();
    expect(screen.getByText(eur(YEARLY_PRICE.premium))).toBeInTheDocument();
    expect(screen.getByText(`About ${eur(YEARLY_PRICE.premium / 12)}/mo · save 58%`)).toBeInTheDocument();
    expect(screen.getAllByText('Best value')).toHaveLength(1);
  });

  it('has no Free plan card, and says what Free keeps after the 14 days', () => {
    renderSection();
    expect(screen.queryByText('Free')).not.toBeInTheDocument();
    expect(screen.getByText(/After 14 days without Premium: 1 workout a week, free\./)).toBeInTheDocument();
  });

  it('shows one shared Premium perk list, including the former Elite perks', () => {
    renderSection();
    for (const perk of PREMIUM_PERKS) expect(screen.getByText(perk)).toBeInTheDocument();
    expect(screen.getAllByText(/10 messages a day/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/€15 and €50 cash challenges/).length).toBeGreaterThan(0);
    expect(screen.getByText('Early access to new features')).toBeInTheDocument();
  });

  it('is honest about the 14 days: no card, cash challenges need paid Premium', () => {
    renderSection();
    expect(screen.getByText(/No card needed\. Starts with your first 5 reps/)).toBeInTheDocument();
    expect(screen.getByText('The €15 and €50 cash challenges need paid Premium.')).toBeInTheDocument();
  });

  it('never says "Premium for free", "trial", Elite or Training', () => {
    expect(ELITE_AVAILABLE).toBe(false);
    expect(TRAINING_AVAILABLE).toBe(false);
    expect(VISIBLE_TIER_IDS).not.toContain('elite');
    const { container } = renderSection();
    const text = container.textContent ?? '';
    expect(text).not.toMatch(/premium for free/i);
    expect(text).not.toMatch(/trial/i);
    expect(text).not.toMatch(/Elite|Training/);
    expect(text).not.toMatch(/1 entry/);
  });

  it('links every card to the app', () => {
    const { container } = renderSection();
    const hrefs = Array.from(container.querySelectorAll<HTMLAnchorElement>('a.pricing-cta')).map((a) => a.getAttribute('href'));
    expect(hrefs).toHaveLength(3);
    for (const h of hrefs) expect(h).toMatch(/^\/get-app\?/);
  });
});
