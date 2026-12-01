import { describe, it, expect } from 'vitest';
import { snapPoints, maxPointsFor, shippingCents, centsToPoints, type ShopShipping } from '../../src/lib/shop';

const SHIP: ShopShipping = { de_cents: 495, eu_cents: 995, gb_cents: 1495, free_over_cents: 7500, card_checkout_open: false };

describe('shop points maths (1,000 pts = EUR 1)', () => {
  it('converts cents to points', () => {
    expect(centsToPoints(2300)).toBe(23000);
  });

  it('caps points at the order total and the balance, whole cents only', () => {
    expect(maxPointsFor(2795, 1_000_000)).toBe(27950);
    expect(maxPointsFor(2795, 9505)).toBe(9500);
    expect(maxPointsFor(2795, 0)).toBe(0);
  });

  it('never leaves a card part between 1 and 49 cents', () => {
    // Enough points: snap up to the full total.
    expect(snapPoints(27700, 2795, 100_000)).toBe(27950);
    // Not enough to cover it all: leave exactly 50 cents on the card.
    expect(snapPoints(27700, 2795, 27800)).toBe(27450);
    // Normal choices stay as they are.
    expect(snapPoints(10000, 2795, 100_000)).toBe(10000);
    expect(snapPoints(0, 2795, 100_000)).toBe(0);
  });

  it('rounds odd point amounts down to whole cents', () => {
    expect(snapPoints(10009, 2795, 100_000)).toBe(10000);
  });
});

describe('shipping preview (mirrors _shop_shipping_cents)', () => {
  it('charges by country below the free threshold', () => {
    expect(shippingCents(SHIP, 'DE', 2300)).toBe(495);
    expect(shippingCents(SHIP, 'FR', 2300)).toBe(995);
    expect(shippingCents(SHIP, 'GB', 2300)).toBe(1495);
  });
  it('is free from the threshold', () => {
    expect(shippingCents(SHIP, 'DE', 7500)).toBe(0);
    expect(shippingCents(SHIP, 'FR', 12500)).toBe(0);
  });
});
