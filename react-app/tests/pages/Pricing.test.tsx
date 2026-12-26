/**
 * /membership (src/pages/Pricing.tsx), Ladder-style since 26 Dec 2026:
 * three cards (14 days free, Premium monthly, Premium yearly), one shared
 * Premium perk list, no Free plan card, no Elite, no Free giveaway entries.
 */
/// <reference types="@testing-library/jest-dom" />
import * as React from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Pricing from '../../src/pages/Pricing';

void React;

function renderPage() {
  return render(
    <MemoryRouter>
      <Pricing />
    </MemoryRouter>,
  );
}

describe('/membership', () => {
  it('shows three plan cards and no Free plan card', () => {
    const { container } = renderPage();
    const cards = container.querySelectorAll('.pr-cards > article');
    expect(cards).toHaveLength(3);
    expect(container.querySelector('.pr-card--starter')).toBeInTheDocument();
    expect(container.querySelector('.pr-card--monthly')).toHaveTextContent('€17.99');
    expect(container.querySelector('.pr-card--yearly')).toHaveTextContent('€89.99');
    expect(container.querySelector('.pr-card--yearly')).toHaveTextContent('Best value');
    expect(container.querySelector('.pr-card--free')).toBeNull();
  });

  it('lists the shared Premium perks once, with the former Elite perks', () => {
    const { container } = renderPage();
    const perks = container.querySelector('.pr-perks');
    expect(perks).toHaveTextContent('10 messages a day');
    expect(perks).toHaveTextContent('€15 and €50 cash challenges');
    expect(perks).toHaveTextContent('Early access to new features');
    expect(perks).toHaveTextContent('3 entries in every giveaway');
    expect(screen.getByText('After 14 days without Premium: 1 workout a week, free.')).toBeInTheDocument();
  });

  it('never sells Elite, never says "Premium for free", never claims Free entries', () => {
    const { container } = renderPage();
    const text = container.querySelector('.pr-choose')?.textContent ?? '';
    expect(text).not.toMatch(/Elite/);
    expect(container.textContent).not.toMatch(/premium for free/i);
    expect(container.textContent).not.toMatch(/\b1 entry\b|0 entries/);
  });
});
