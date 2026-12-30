/**
 * Tier data — single source of truth shared by the homepage Pricing CTA, the
 * dedicated /pricing page, and the (legacy) PricingSection component on the
 * landing build.
 *
 * Mirrors libo-app-v2/src/constants/tierFeatures.ts. The landing repo builds
 * in isolation so we duplicate the values here. If tier numbers change in the
 * mobile app, update this file too.
 *
 * Tier-by-feature policy (see Brand-Management/Project-Structure/PARTNERSHIP-FINANCE-MODEL.md, Y1):
 *   - Cash challenges run on ALL tiers. A tier does NOT scale the reward — it
 *     raises the CEILING of which challenges you can enter. Canon
 *     REWARDS-ECONOMY-RULES.md §7.4: "a challenge may have a minimum tier,
 *     never a maximum" — Premium sees every challenge a Free user sees, plus
 *     the gated ones. Free reaches €5 (30 reps/day), paid Premium €15
 *     (50 reps/day) and the €50 / 100-rep flagship. The flagship was Elite only
 *     from 22 Nov to 21 Dec 2026; Elite is no longer sold since then and the
 *     flagship moved to Premium (Noah, 21 Dec 2026).
 *   - Points: multiplier Free 1× / Premium 2× / Elite 3×. Since 21 Dec 2026 points expire
 *     the same way on every plan, after 6 months with no workout
 *     (data/rewardsCatalog.ts POINTS_INACTIVITY_EXPIRY_MONTHS). Gift cards
 *     and cash cards: without paid Premium one €5 card per 90 days after 20 training days; with PAID Premium
 *     (or Elite) €5, €10, and €20 once a year after 3 paid months in a row (Noah, 30 Dec 2026).
 *   - Physical reward items (Noah, 22 Nov 2026): Premium up to the Premium cap,
 *     Elite any value (cap from ITEM_TIER_VALUE_CAP_EUR in data/rewardsCatalog.ts).
 *     Since 21 Dec 2026 Premium has no cap (the iPhone reward moved to Premium).
 *     The paid-months condition is NOT on cards; it lives in /rewards-rules only. No Free item exists, so the Free card shows none.
 *     Never name a product or brand on a plan card.
 *   - Challenge numbers (payout · reps/day) are duplicated from
 *     src/data/challengeTiers.ts — that file is the source of truth for
 *     /cash-challenges and the funnels. Change them THERE first, then mirror.
 *   - Freeze tokens: the per-tier number is the GRANT, not the ceiling. Every
 *     tier can earn +1 more by training 60 of the last 90 days (canon §5.2).
 *     Premium's grant was cut 2 → 1 on 2026-08-10 (migration deployed to
 *     staging + production). User-facing framing across all five locales is
 *     "1 freeze token per challenge, +1 you can earn" — match it here.
 *   - Giveaway entries are a BONUS on top of the service (Free 1 / Premium 3 /
 *     Elite 9 per round, the same again per loyalty month — data/giveawayRounds.ts).
 *     Never sell a tier on entries: Elite leads with the coach, Elite-only
 *     challenges and VIP events.
 */
import { ITEM_TIER_VALUE_CAP_EUR, POINTS_INACTIVITY_EXPIRY_MONTHS } from './rewardsCatalog';

// YEARLY_PRICE is the annual TOTAL (per-month equivalent = /12). Premium is
// €17.99/mo or €89.99/yr (shown as €7.50/mo billed annually, 58% off), decided
// 21 Dec 2026 (Noah). Was €19.99/mo · €119.99/yr from 12 Nov 2026 (Phase 2).
// Elite (€29.99/mo · €179.99/yr) is no longer sold since 21 Dec 2026; its
// prices stay here only for the admin and anyone who still holds it.
// Elite went on sale 19 Nov 2026 (Noah): €29.99/mo or €179.99/yr. Billing is
// monthly or yearly only — the Premium 3-month plan was withdrawn the same
// day and must not appear anywhere on the site.
// Training decided 8 Dec 2026 (Noah): €5.99/mo or €39.99/yr. Canon:
// Brand-Management/Project-Structure/canon/REWARDS-ECONOMY-RULES.md §3.
export const MONTHLY_PRICE = { training: 5.99, premium: 17.99, elite: 29.99 } as const;
export const YEARLY_PRICE = { training: 39.99, premium: 89.99, elite: 179.99 } as const;
// Training: 39.99 vs 5.99x12 = 44.37% off, shown as 44. Premium: 89.99 vs
// 17.99x12 = 58.31% off, shown as 58. Elite: 179.99 vs 29.99x12 = 49.99% off, 50.
export const YEARLY_DISCOUNT = { training: 44, premium: 58, elite: 50 } as const;

/**
 * Training is WITHDRAWN from sale (Noah, 21 Dec 2026, pricing proposal "The
 * €5.99 Training plan"): Premium and Elite are the only paid plans. It is out
 * of VISIBLE_TIER_IDS, so no card, comparison column or FAQ line shows it,
 * and this flag stays false so nothing links to `?tier=training`. The tier id,
 * its prices and REWARDS_LEVEL stay so the admin and the rules pages still
 * handle anyone who ever held it.
 */
export const TRAINING_AVAILABLE = false;

/**
 * Elite is WITHDRAWN from sale (Noah, 21 Dec 2026): Premium is the only paid
 * plan. Elite is out of VISIBLE_TIER_IDS, so no card, comparison column or FAQ
 * line shows it, and nothing links to `?tier=elite`. What Elite had on top of
 * Premium that members cared about moved to Premium: the €50 cash challenge
 * (100 reps a day for 30 days) and the iPhone reward. The tier id, prices and
 * REWARDS_LEVEL stay so the admin and the rules pages still handle members
 * who hold Elite until their subscription ends.
 */
export const ELITE_AVAILABLE = false;

/**
 * Which rewards level a membership gets. Training is a training-only plan:
 * points, giveaway entries, cash challenges, gift cards and the AI coach all
 * stay at the Free level (canon §3, 8 Dec 2026). Use this to read any
 * rewards table (GIVEAWAY_ENTRIES, POINTS_MULTIPLIER, ...) for a tier.
 */
export type RewardsLevel = 'free' | 'premium' | 'elite';
export const REWARDS_LEVEL: Record<TierId, RewardsLevel> = {
  free: 'free',
  training: 'free',
  premium: 'premium',
  elite: 'elite',
};
// NOTE: there is deliberately no TRIAL_DAYS export. App Store Connect carries
// no introductory offer on either subscription product
// (com.liboworld.app.premium.monthly / .yearly), and the mobile app has shipped
// TIER_TRIAL_DAYS = {free: 0, pro: 0, elite: 0} since 2026-08-22 — a user who
// subscribes is charged immediately. The free tier is the try-before-you-buy
// story; nothing on this site may promise a trial period. If a real
// introductory offer is ever configured in ASC, add the constant back then.

// Physical-item card lines, derived from the rewardsCatalog constants.
const PREMIUM_ITEM_CAP = ITEM_TIER_VALUE_CAP_EUR.premium;
const PREMIUM_ITEM_LINE =
  PREMIUM_ITEM_CAP == null ? 'Physical rewards of any value' : `Physical rewards up to €${PREMIUM_ITEM_CAP}`;
const ELITE_ITEM_LINE = `Physical rewards of any value`;

export type TierId = 'free' | 'training' | 'premium' | 'elite';
export type BillingCycle = 'monthly' | 'yearly';

/**
 * Tiers shown to users, cheapest first. Training (8 Dec 2026) and Elite
 * (19 Nov 2026) were both withdrawn on 21 Dec 2026 and are not listed. Render
 * sites map over VISIBLE_TIERS and VISIBLE_COMPARISON_TIERS, never the raw
 * arrays, so a tier can still be hidden by removing it here.
 */
export const VISIBLE_TIER_IDS: readonly TierId[] = ['free', 'premium'] as const;
export const isTierVisible = (id: TierId): boolean => VISIBLE_TIER_IDS.includes(id);

export type Tier = {
  id: TierId;
  name: string;
  tagline: string;
  monthlyLabel: string;
  yearlyLabel: string;
  monthlySubline: string;
  yearlySubline: string;
  badge?: string;
  features: string[];
  cta: string;
  href: string;
  highlight: 'none' | 'accent' | 'warning';
};

export const TIERS: Tier[] = [
  {
    id: 'free',
    name: 'Free',
    tagline: 'Start tracking. No card required.',
    monthlyLabel: '€0',
    yearlyLabel: '€0',
    monthlySubline: 'forever',
    yearlySubline: 'forever',
    features: [
      '20 curated workouts',
      'Reps & kg tracking',
      'Basic progress charts',
      'Rewards program (1× Libo)',
      'AI coach: 1 message a day',
      // No giveaway line: since 21 Dec 2026 the draw is for paying members
      // only (Free entries = 0); the free postal route is in /giveaway-rules.
      // Starter challenge — src/data/challengeTiers.ts ('starter': €5, 30 reps,
      // requiresPremium: false). Source of truth for these numbers.
      'Cash challenges (€5 reward · 30 reps/day)',
    ],
    cta: 'Get started',
    href: '/onboarding',
    highlight: 'none',
  },
  {
    // Training (Noah, 8 Dec 2026): every training feature Premium has, with
    // rewards and the AI coach at the Free level. Never sell it on earning.
    id: 'training',
    name: 'Training',
    tagline: 'The full training app, without the extra rewards.',
    monthlyLabel: `€${MONTHLY_PRICE.training.toFixed(2)}`,
    yearlyLabel: `€${(YEARLY_PRICE.training / 12).toFixed(2)}`,
    monthlySubline: '/month',
    yearlySubline: '/mo billed annually',
    features: [
      'Everything in Free',
      'Full 140-workout library',
      'Custom workout builder',
      'Workout generator',
      'Advanced analytics',
      'AI coach: 1 message a day',
      'Points, giveaways and cash challenges as on Free',
    ],
    cta: TRAINING_AVAILABLE ? 'Get Training' : 'Coming soon',
    href: '/onboarding?tier=training',
    highlight: 'none',
  },
  {
    id: 'premium',
    name: 'Premium',
    tagline: 'Everything you need to train harder.',
    monthlyLabel: `€${MONTHLY_PRICE.premium.toFixed(2)}`,
    yearlyLabel: `€${(YEARLY_PRICE.premium / 12).toFixed(2)}`,
    monthlySubline: '/month',
    yearlySubline: '/mo billed annually',
    badge: 'Most popular',
    features: [
      'Everything in Free',
      'Full 140-workout library',
      'Custom workout builder',
      'Workout generator',
      'Advanced analytics',
      '2× Libo',
      // Weekly boost, live in the app since 26 Nov 2026.
      '+15% weekly boost: train your days, next week earns more',
      // 10 a day since 26 Dec 2026 (Noah): former Elite perk, was 3.
      'AI coach: 10 messages a day + voice notes',
      'Community events',
      // Former Elite perk, on Premium since 26 Dec 2026 (Noah).
      'Early access to new features',
      // GRANT, not ceiling. Canon §5.2: Premium is granted 1 and can earn a
      // second (train 60 of the last 90 days). Cut 2 → 1 on 2026-08-10.
      '1 freeze token per challenge, +1 you can earn',
      'Every giveaway: 3 entries, +3 every month you train',
      // Premium reaches 'committed' (€15 · 50 reps) and, since 21 Dec 2026,
      // the 'flagship' (€50 · 100 reps) in src/data/challengeTiers.ts.
      'Cash challenges: €15 (50 reps/day) and €50 (100 reps/day), 30 days each',
      PREMIUM_ITEM_LINE,
    ],
    cta: 'Get Premium',
    href: '/onboarding?tier=premium',
    highlight: 'accent',
  },
  {
    id: 'elite',
    name: 'Elite',
    // Leads with the service (coach, Elite-only challenges, VIP events), not
    // with entries — entries are a bonus, never the pitch (Noah, 19 Nov 2026).
    tagline: 'More coaching. Elite-only challenges. VIP events.',
    monthlyLabel: `€${MONTHLY_PRICE.elite.toFixed(2)}`,
    yearlyLabel: `€${(YEARLY_PRICE.elite / 12).toFixed(2)}`,
    monthlySubline: '/month',
    yearlySubline: '/mo billed annually',
    badge: 'Full access',
    features: [
      'Everything in Premium',
      'AI coach: 10 messages a day + voice notes',
      '€50 cash challenge (100 reps/day) + Elite-only creator challenges',
      'VIP events',
      'Early access to new features',
      '3× Libo',
      '+20% weekly boost: train your days, next week earns more',
      'Every giveaway: 9 entries, +9 every month you train',
      ELITE_ITEM_LINE,
    ],
    cta: ELITE_AVAILABLE ? 'Get Elite' : 'No longer available',
    href: '/onboarding?tier=elite',
    highlight: 'warning',
  },
];

/**
 * Ladder-style pricing (Noah, 26 Dec 2026): no Free plan card. The pricing
 * surfaces show the first 7 days, Premium monthly and Premium yearly, with
 * ONE shared Premium perk list. Free keeps FREE_WORKOUTS_PER_WEEK after the
 * 7 days (supabase-migration-workout-credits-limit-1.sql); the 7 days come
 * from sign-up, email confirmed (27 Dec 2026). The perk list never names a
 * product or brand.
 */
export const STARTER_PREMIUM_DAYS = 7;
export const FREE_WORKOUTS_PER_WEEK = 1;
export const PREMIUM_PERKS: readonly string[] = [
  'AI coach: 10 messages a day, plus voice notes',
  '2× points for one workout a day',
  'The €15 and €50 cash challenges: 50 or 100 reps a day for 30 days',
  'Every giveaway: 3 entries, +3 every month you train',
  'Physical rewards of any value, up to our biggest reward',
  'All 140 guided workouts, unlimited workouts and plans',
  '1 freeze token per challenge, +1 you can earn',
  'Early access to new features',
];

/** Tier cards currently shown to users (Free, Premium). */
export const VISIBLE_TIERS: Tier[] = TIERS.filter((t) => isTierVisible(t.id));

export function buildHref(base: string, id: TierId, cycle: BillingCycle): string {
  if (id === 'free') return base;
  const sep = base.includes('?') ? '&' : '?';
  return `${base}${sep}cycle=${cycle}`;
}

// Comparison-table rows for the dedicated /pricing page. Each row maps a
// human label to per-tier values. Kept here (not in TIERS) because the table
// view groups features by capability — orthogonal to the bullet list.
export type ComparisonRow = {
  label: string;
  free: string | boolean;
  training: string | boolean;
  premium: string | boolean;
  elite: string | boolean;
  group?: string;
};

/** Read a row's value for a given tier column. */
export const comparisonValue = (row: ComparisonRow, id: TierId): string | boolean =>
  row[id];

/**
 * Comparison-table columns currently rendered, with their display headers.
 * A column drops out when its tier is removed from VISIBLE_TIER_IDS.
 */
export const VISIBLE_COMPARISON_TIERS: Array<{ id: TierId; label: string }> = [
  { id: 'free', label: 'Free' },
  ...(isTierVisible('training') ? [{ id: 'training' as TierId, label: 'Training' }] : []),
  { id: 'premium', label: 'Premium' },
  ...(isTierVisible('elite') ? [{ id: 'elite' as TierId, label: 'Elite' }] : []),
];

/**
 * Rows worth showing for the visible columns. A row whose only "yes" is in a
 * hidden tier (e.g. an Elite-only perk) would render as all-empty across the
 * visible columns, so we drop it.
 */
export function visibleComparisonRows(rows: ComparisonRow[]): ComparisonRow[] {
  return rows.filter((row) =>
    VISIBLE_COMPARISON_TIERS.some(({ id }) => comparisonValue(row, id) !== false)
  );
}

export const COMPARISON_GROUPS: Array<{ title: string; rows: ComparisonRow[] }> = [
  {
    title: 'Library & training',
    rows: [
      { label: 'Curated workouts', free: '20', training: '140+', premium: '140+', elite: '140+' },
      { label: 'Exercise library (600+)', free: true, training: true, premium: true, elite: true },
      { label: 'Custom workout builder', free: false, training: true, premium: true, elite: true },
      { label: 'Workout generator', free: false, training: true, premium: true, elite: true },
    ],
  },
  {
    title: 'Tracking & analytics',
    rows: [
      { label: 'Reps & kg tracking', free: true, training: true, premium: true, elite: true },
      { label: 'Basic progress charts', free: true, training: true, premium: true, elite: true },
      { label: 'Advanced analytics', free: false, training: true, premium: true, elite: true },
    ],
  },
  // Training (8 Dec 2026) matches Premium on the two training groups above and
  // Free on everything below: rewards and the AI coach stay at the Free level.
  {
    title: 'Rewards & challenges',
    rows: [
      { label: 'Rewards Libo', free: '1×', training: '1×', premium: '2×', elite: '3×' },
      { label: 'Weekly boost (train your days)', free: false, training: false, premium: '+15%', elite: '+20%' },
      {
        // Same on every plan since 21 Dec 2026: the balance expires only after
        // this many months with no workout.
        label: 'Points expire after',
        free: `${POINTS_INACTIVITY_EXPIRY_MONTHS} months without a workout`,
        training: `${POINTS_INACTIVITY_EXPIRY_MONTHS} months without a workout`,
        premium: `${POINTS_INACTIVITY_EXPIRY_MONTHS} months without a workout`,
        elite: `${POINTS_INACTIVITY_EXPIRY_MONTHS} months without a workout`,
      },
      { label: 'Gift cards', free: '€5 (after 20 training days)', training: '€5 (after 20 training days)', premium: '€5 · €10 · €20 once a year', elite: '€5 · €10 · €20 once a year' },
      {
        label: 'Physical rewards',
        free: false,
        training: false,
        premium: PREMIUM_ITEM_CAP == null ? 'any value' : `up to €${PREMIUM_ITEM_CAP}`,
        elite: `any value`,
      },
      // Reward + reps mirror src/data/challengeTiers.ts (starter €5/30,
      // committed €15/60, flagship €50/100) — that file is the source of truth.
      // A paid tier raises the CEILING, it does not scale a single reward:
      // canon §7.4 gives challenges a minimum tier and never a maximum. Since
      // 21 Dec 2026 the €50 / 100-rep flagship is on Premium again (Elite is
      // no longer sold), so Premium reaches €50 / 100 reps.
      { label: 'Cash-challenge reward', free: '€5', training: '€5', premium: 'up to €50', elite: 'up to €50' },
      { label: 'Reps per day', free: '30', training: '30', premium: 'up to 100', elite: 'up to 100' },
      // Granted, then the universal earn path (canon §5.2) — same shape in all
      // three columns. Premium's grant is 1, not 2; 2 is its max per challenge.
      {
        label: 'Freeze tokens per cycle',
        free: '0 (earn 1 · train 60 of 90 days)',
        training: '0 (earn 1 · train 60 of 90 days)',
        premium: '1 (earn 1 · train 60 of 90 days)',
        elite: '3 (earn 1 · train 60 of 90 days)',
      },
      // Giveaway rows removed — Phase 2 (canon REWARDS-ECONOMY-RULES.md §8).
      // They were truthy on Free/Premium, so visibleComparisonRows() kept them:
      // that filter only drops rows whose sole "yes" is the hidden Elite column.
      { label: 'Elite-only challenges (incl. creator challenges)', free: false, training: false, premium: false, elite: true },
    ],
  },
  {
    title: 'Other',
    rows: [
      { label: 'AI coach messages per day', free: '1', training: '1', premium: '10 + voice', elite: '10 + voice' },
      { label: 'Community events', free: false, training: false, premium: true, elite: true },
      { label: 'VIP events', free: false, training: false, premium: false, elite: true },
      { label: 'Early access to features', free: false, training: false, premium: true, elite: true },
    ],
  },
];
