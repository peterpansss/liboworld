/**
 * Rewards catalogue as published on the public Rewards Rules page
 * (/rewards-rules). Members swap training points for a gift code or cash
 * (PayPal / Revolut / Wise / bank, Noah 14 Nov 2026) of a fixed value; each
 * value exists once as a gift card and once as cash. No chance is involved.
 *
 * Economy: 1,000 points per €1 for every member since 25 Nov 2026 (was 500 on 13 Nov,
 * 800 on 14 Nov), no Premium discount. Free members (everyone without PAID Premium)
 * can redeem one €5 card, gift or cash, per 90 days after 20 different training days (Noah, 30 Dec 2026; mirrors
 * supabase-migration-free-cards.sql with app_settings free_card_budget_eur above 0). €10, €20 and the items need PAID
 * Premium; €20 is once a year and needs 3 paid months. Monthly stock amounts and the Free budget are internal: never
 * publish them, say "limited each month".
 *
 * The live catalogue (stock, brands, active flag) is edited at /admin/rewards
 * and served by get_reward_catalog(). This file is the published price list:
 * if the admin catalogue's prices or tiers change, change this file and the
 * page's "Last updated" date in the same commit, or the rules go stale.
 */

import { POINTS_MULTIPLIER } from './pointsTable';

/** Lowest plan that can redeem a reward. 'elite' is used by items only (Noah, 22 Nov 2026). */
export type RewardTier = 'free' | 'premium' | 'elite';

export type PublishedReward = {
  /** Card value in euros. */
  valueEur: number;
  /** Price in points. */
  points: number;
  /** Lowest plan that can redeem it. */
  minTier: RewardTier;
};

// Repriced 25 Nov 2026 (Noah): 4,000/8,000/15,000 -> 1,000 points per EUR 1, priced from net revenue per member
// (model: Brand-Management/Project-Structure/rewards-economy/points_model.py). Mirrors reward_catalog.
export const REWARDS_CATALOG: PublishedReward[] = [
  { valueEur: 5, points: 5000, minTier: 'free' },
  { valueEur: 10, points: 10000, minTier: 'premium' },
  { valueEur: 20, points: 20000, minTier: 'premium' },
];

/**
 * Most EUR of gift + cash cards a member may redeem per rolling 90 days, by plan (Noah, 25 Nov 2026). Each is at
 * most what that plan's cheapest option nets us over 90 days. Mirrors _reward_card_eur_ceiling_90d.
 */
export const CARD_EUR_PER_90_DAYS: Record<RewardTier, number> = { free: 5, premium: 15, elite: 25 };

/**
 * Physical items (Noah, 15 Nov 2026; tiered 22 Nov 2026). Value = the item's listed value; the cash alternative
 * is itemCashEur(value). Mirrors reward_catalog kind 'item' (min_tier + min_paid_months).
 */
export type PublishedItem = {
  title: string;
  valueEur: number;
  points: number;
  minTier: RewardTier;
  /** Paid months in a row (on minTier or higher; on Elite for Elite items) needed to redeem it. */
  minPaidMonths: number;
};

/**
 * Item tiers (Noah, 22 Nov 2026). Each plan can redeem items up to a value cap; higher plans can redeem lower-plan
 * items. Mirrors the admin catalog RPC check ('item_value_over_tier_cap'). null = no cap.
 */
// Premium has no cap since 21 Dec 2026 (Noah): Elite is no longer sold and the iPhone reward moved to Premium.
// Was premium: 750. The admin RPC's 'item_value_over_tier_cap' check must allow the same.
export const ITEM_TIER_VALUE_CAP_EUR: Record<RewardTier, number | null> = { free: 250, premium: null, elite: null };
/**
 * Paid months in a row a member needs before redeeming an item of each tier (Noah, 22 Nov 2026): Premium items need
 * 6 on Premium or higher, Elite items 12 on Elite. Trials, offer-code free periods and memberships given by Libo do
 * not count. The admin RPC rejects less ('paid_months_below_tier_minimum'); NULL there means this default.
 */
export const ITEM_TIER_MIN_PAID_MONTHS: Record<RewardTier, number> = { free: 0, premium: 6, elite: 12 };
/** One physical item per member per this many days (Noah, 22 Nov 2026), on top of REWARDS_COOLDOWN_DAYS. */
export const ONE_ITEM_PER_DAYS = 365;
/** Most base points a member can earn in a day, before the plan multiplier (canon REWARDS-ECONOMY-RULES §6). */
export const POINTS_DAILY_BASE_CAP = 500;

export const REWARDS_ITEMS: PublishedItem[] = [
  // Premium, 12 paid months, 90,000 points since 21 Dec 2026 (Noah: Elite no longer sold). Was Elite, 135,000
  // points (22 Nov to 21 Dec 2026), and Premium, 29,000 points, before that. 90,000 = ITEM_POINTS_BY_TIER.premium.
  { title: 'iPhone Duo 512 GB', valueEur: 2600, points: 90000, minTier: 'premium', minPaidMonths: 12 },
];
/** Cash instead of an item: 20% under its value, as a rule (Noah, 15 Nov 2026; _reward_item_cash_eur). */
export const itemCashEur = (valueEur: number): number => Math.floor(valueEur * 0.8);
/** Item prizes ship to these places (redeem_reward ship_country); anywhere else takes the cash. */
export const ITEM_SHIP_AREA = 'the EU and the UK';

/**
 * The day the reward rules of 30 Dec 2026 go live: the Free EUR 5 card, the EUR 20 card once a year, one rewarded
 * workout a day and the lower step points. The ONLY place with this date: /rewards-rules and /terms read it.
 */
export const REWARD_RULES_FROM = '30 December 2026';
/** Account must be at least this many days old. */
export const REWARDS_MIN_ACCOUNT_DAYS = 14;
/** Different training days (lifetime total) a member without paid Premium needs before a card (Noah, 30 Dec 2026). */
export const FREE_CARD_MIN_TRAINING_DAYS = 20;
/** The limit window for cards, in days. */
export const CARD_WINDOW_DAYS = 90;
/** The once-a-year card (paid Premium), in euros. After it, no other card for CARD_WINDOW_DAYS. */
export const YEARLY_CARD_EUR = 20;
/** Paid months of Premium needed before the once-a-year card (Noah, 30 Dec 2026). */
export const YEARLY_CARD_MIN_PAID_MONTHS = 3;
/** Completed workouts needed before the first redemption. */
export const REWARDS_MIN_WORKOUTS = 3;
/** One reward per member per this many days. */
export const REWARDS_COOLDOWN_DAYS = 30;
/** Rewards are delivered within this many days. */
export const REWARDS_DELIVERY_DAYS = 7;
/**
 * Points expiry (Noah, 21 Dec 2026): points no longer expire a fixed time after they are earned. A member's whole
 * balance expires only after this many months with no counted workout; one workout resets the clock. Same for every
 * plan. Warning email 2 weeks before (opted-in members); the app shows the date in the last 2 weeks. Points that had
 * already expired before 21 Dec 2026 stay expired. Was 30 days (Free) / 90 days (Premium, Elite) after earning.
 */
export const POINTS_INACTIVITY_EXPIRY_MONTHS = 6;
/** The expiry warning is sent this many weeks before the balance expires. */
export const POINTS_EXPIRY_WARNING_WEEKS = 2;

/**
 * Item price by tier (Noah, 22 Nov 2026): the daily base cap x plan multiplier x the old points shelf life in days
 * (30 Free, 90 Premium and Elite, before the 21 Dec 2026 expiry change). Free 500x1x30 = 15,000;
 * Premium 500x2x90 = 90,000; Elite 500x3x90 = 135,000. Prices are unchanged by the expiry change.
 */
const ITEM_PRICE_DAYS: Record<RewardTier, number> = { free: 30, premium: 90, elite: 90 };
export const ITEM_POINTS_BY_TIER: Record<RewardTier, number> = {
  free: POINTS_DAILY_BASE_CAP * POINTS_MULTIPLIER.free * ITEM_PRICE_DAYS.free,
  premium: POINTS_DAILY_BASE_CAP * POINTS_MULTIPLIER.premium * ITEM_PRICE_DAYS.premium,
  elite: POINTS_DAILY_BASE_CAP * POINTS_MULTIPLIER.elite * ITEM_PRICE_DAYS.elite,
};

/** Plan names, for copy generated from the tiers (rules page). */
export const TIER_LABEL: Record<RewardTier, string> = { free: 'Free', premium: 'Premium', elite: 'Elite' };

/** "4,000" with a comma separator regardless of the reader's locale. */
export function formatPoints(n: number): string {
  return n.toLocaleString('en-GB');
}
