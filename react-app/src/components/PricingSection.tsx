/**
 * Pricing section (legacy landing component; not mounted by any route today,
 * /membership is pages/Pricing.tsx). Ladder-style since 26 Dec 2026 (Noah,
 * modelled on joinladder.com/pricing), the same model as /membership:
 *   - no Free plan card;
 *   - three cards: the first 7 days (every Premium feature, no card, from the
 *     sign-up on), Premium monthly (€17.99) and Premium yearly (€89.99,
 *     about €7.50/mo, 58% off, "Best value");
 *   - one shared Premium perk list (PREMIUM_PERKS in data/tiers.ts);
 *   - one muted line for what Free keeps after the 7 days.
 * Elite and Training are no longer sold (21 Dec 2026). Giveaways are
 * paid-only, so no Free entries are claimed. Never write "Premium for free";
 * the 7 days are not a store trial (nothing renews or is charged), so the
 * word "trial" is never used either.
 *
 * Cards stack to one column on narrow screens (auto-fit grid, 375px safe).
 */
import { Link } from 'react-router-dom';
import { colors, webExtras } from '../theme';
import {
  MONTHLY_PRICE,
  YEARLY_PRICE,
  YEARLY_DISCOUNT,
  PREMIUM_PERKS,
  STARTER_PREMIUM_DAYS,
  FREE_WORKOUTS_PER_WEEK,
} from '../data/tiers';

const eur = (n: number) => `€${n.toFixed(2)}`;

type PlanCard = {
  id: 'starter' | 'monthly' | 'yearly';
  name: string;
  tagline: string;
  price: string;
  per: string;
  note: string;
  fine?: string;
  badge?: string;
  cta: string;
  href: string;
  highlight: boolean;
};

const PLAN_CARDS: PlanCard[] = [
  {
    id: 'starter',
    name: `${STARTER_PREMIUM_DAYS} days free`,
    tagline: `Every Premium feature for your first ${STARTER_PREMIUM_DAYS} days.`,
    price: '€0',
    per: `for ${STARTER_PREMIUM_DAYS} days`,
    note: 'No card needed. Starts when you sign up and confirm your email.',
    fine: 'The €15 and €50 cash challenges need paid Premium.',
    cta: 'Get the app',
    href: '/get-app?ct=pricing_section&medium=web',
    highlight: false,
  },
  {
    id: 'monthly',
    name: 'Premium monthly',
    tagline: 'Month to month. Cancel any time.',
    price: eur(MONTHLY_PRICE.premium),
    per: '/month',
    note: 'Billed monthly.',
    cta: 'Get Premium',
    href: '/get-app?ct=pricing_section&medium=web&cycle=monthly',
    highlight: false,
  },
  {
    id: 'yearly',
    name: 'Premium yearly',
    tagline: 'A whole year of Premium for less.',
    price: eur(YEARLY_PRICE.premium),
    per: '/year',
    note: `About ${eur(YEARLY_PRICE.premium / 12)}/mo · save ${YEARLY_DISCOUNT.premium}%`,
    badge: 'Best value',
    cta: 'Get Premium',
    href: '/get-app?ct=pricing_section&medium=web&cycle=yearly',
    highlight: true,
  },
];

const sectionStyle: React.CSSProperties = {
  padding: '96px 20px',
  borderTop: '1px solid ' + colors.border,
  background: webExtras.bgDeep,
};

export default function PricingSection() {
  return (
    <section id="pricing" style={sectionStyle} aria-labelledby="pricing-heading">
      <div style={{ maxWidth: 1100, margin: '0 auto' }}>
        <header style={{ textAlign: 'center', marginBottom: 40 }}>
          <span style={{ fontSize: 11, fontWeight: 600, letterSpacing: 2, textTransform: 'uppercase', color: colors.accent, marginBottom: 16, display: 'block' }}>
            Pricing
          </span>
          <h2 id="pricing-heading" className="display display-md font-display" style={{ margin: 0 }}>
            Simple pricing. Real rewards.
          </h2>
          <p style={{ marginTop: 20, fontSize: 16, lineHeight: 1.6, color: colors.muted, maxWidth: 560, marginLeft: 'auto', marginRight: 'auto' }}>
            Your first {STARTER_PREMIUM_DAYS} days come with every Premium feature, no card needed. Then stay on
            Premium monthly or yearly.
          </p>
        </header>

        <div
          className="pricing-grid"
          style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))', gap: 20 }}
        >
          {PLAN_CARDS.map((c) => (
            <article
              key={c.id}
              className="pricing-card"
              style={{
                position: 'relative',
                borderRadius: 16,
                padding: '36px 24px 28px',
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
                background: colors.bg2,
                border: '1px solid ' + (c.highlight ? colors.accent : colors.border),
              }}
            >
              {c.badge && (
                <span
                  style={{
                    position: 'absolute', top: -14, left: '50%', transform: 'translateX(-50%)',
                    fontSize: 11, fontWeight: 700, letterSpacing: 1.5, textTransform: 'uppercase',
                    padding: '6px 14px', borderRadius: 8, background: colors.accent, color: webExtras.accentText, whiteSpace: 'nowrap',
                  }}
                >
                  {c.badge}
                </span>
              )}
              <div className="font-display" style={{ fontSize: 22, letterSpacing: 1, textTransform: 'uppercase', color: colors.text }}>
                {c.name}
              </div>
              <div style={{ fontSize: 13, color: colors.muted }}>{c.tagline}</div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, flexWrap: 'wrap' }}>
                <span className="font-display" style={{ fontSize: 52, lineHeight: 1, color: c.highlight ? colors.accent : colors.text }}>
                  {c.price}
                </span>
                <span style={{ fontSize: 14, color: colors.muted }}>{c.per}</span>
              </div>
              <div style={{ fontSize: 13, color: colors.muted }}>{c.note}</div>
              {c.fine && <div style={{ fontSize: 12, color: colors.muted, opacity: 0.8 }}>{c.fine}</div>}
              <Link
                to={c.href}
                className="pricing-cta"
                style={{
                  marginTop: 'auto', display: 'block', textAlign: 'center', padding: '14px 20px', borderRadius: 14,
                  fontSize: 14, fontWeight: 600, textDecoration: 'none',
                  background: c.highlight ? colors.accent : 'transparent',
                  color: c.highlight ? webExtras.accentText : colors.text,
                  border: c.highlight ? 'none' : '1px solid ' + colors.border,
                }}
              >
                {c.cta}
              </Link>
            </article>
          ))}
        </div>

        <div style={{ marginTop: 28, padding: '28px 24px', borderRadius: 16, border: '1px solid ' + colors.border, background: colors.bg2 }}>
          <div className="font-display" style={{ fontSize: 22, textTransform: 'uppercase', marginBottom: 12, color: colors.text }}>
            Every Premium plan includes
          </div>
          <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', gap: '10px 32px' }}>
            {PREMIUM_PERKS.map((perk) => (
              <li key={perk} style={{ display: 'flex', gap: 10, fontSize: 14, lineHeight: 1.5, color: colors.text }}>
                <span aria-hidden="true" style={{ color: colors.accent, fontWeight: 700 }}>{'✓'}</span>
                <span>{perk}</span>
              </li>
            ))}
          </ul>
          <p style={{ margin: '16px 0 0', fontSize: 13, color: colors.muted }}>
            After {STARTER_PREMIUM_DAYS} days without Premium: {FREE_WORKOUTS_PER_WEEK} workout a week, free.
          </p>
        </div>

        <p style={{ marginTop: 28, textAlign: 'center', fontSize: 13, color: colors.muted }}>
          Cancel anytime. No ad videos, ever. Giveaways: no purchase necessary, free entry by post.{' '}
          <Link to="/giveaway-rules" style={{ color: colors.muted, textDecoration: 'underline' }}>
            Official rules
          </Link>
        </p>
      </div>
    </section>
  );
}
