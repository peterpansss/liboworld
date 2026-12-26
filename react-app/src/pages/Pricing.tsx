import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import SiteNav from '../components/SiteNav';
import SiteFooter from '../components/SiteFooter';
import { SeoHead } from '../components/SeoHead';
import { PRICING_FAQ } from '../data/faq';
import StoreBadges from '../components/StoreBadges';
import { storeUrlWithSource } from '../utils/storeRedirect';
import { MONTHLY_PRICE, YEARLY_PRICE, YEARLY_DISCOUNT } from '../data/tiers';
import { GIVEAWAY_ENTRIES, LOYALTY_PER_MONTH, LOYALTY_MAX_MONTHS, LOYALTY_MIN_WORKOUT_MINUTES } from '../data/giveawayRounds';
import './Pricing.css';

// /membership (route /pricing redirects here) — the Membership page.
//
// Structure follows LMCT+'s membership page (hero → plan cards with a billing
// toggle → full inclusions → loyalty ladder → "more than a membership" →
// FAQ → CTA); the look is Libo's own. Decisions (Noah, 19 Nov 2026):
//   • Two tiers since 21 Dec 2026: Free and Premium (€17.99/mo · €89.99/yr).
//     Elite (€29.99/mo · €179.99/yr, 19 Nov 2026) is no longer sold; its
//     €50 challenge and iPhone reward moved to Premium. Prices come from
//     data/tiers.ts, never typed here.
//   • Billing is monthly or yearly only. The 3-month plan is withdrawn.
//   • Purchases happen in the app (App Store / Google Play): CTAs go to
//     /get-app or the store badges, never to a web checkout.
//   • Giveaway entries are a BONUS on top of the service. Elite leads with the
//     coach, Elite-only challenges and VIP events — never "pay for entries".
//     Entry numbers come from data/giveawayRounds.ts, and the free postal
//     route (Elite parity) is always linked next to them.
//   • Cash is always amount + condition + a link to /rules. No luck or casino
//     language, no winners feed, no trial (subscribing bills immediately),
//     the exercise claim is "820+", and points never "never expire".
//   • The Founding pre-sale is closed and has no card here any more.
//   • Physical reward items (Noah, 22 Nov 2026): Premium up to the Premium cap,
//     Elite any value. The paid-months condition is NOT on cards (Noah,
//     22 Nov 2026): it lives in /rewards-rules only. Cap comes from
//     data/rewardsCatalog.ts. The Free card
//     advertises no item (none is in the catalog), and no card names a
//     product or brand.
//   • Training (Noah, 8 Dec 2026): €5.99/mo · €39.99/yr, the cheapest paid
//     plan, shown between Free and Premium. Every training feature Premium
//     has; rewards and the AI coach stay at the Free level (REWARDS_LEVEL in
//     data/tiers.ts). It is never sold on earning, so it is left out of the
//     loyalty ladder. WITHDRAWN 21 Dec 2026 (Noah): it is no longer in
//     VISIBLE_TIER_IDS, so this page shows Free, Premium and Elite only.
//     The Training branches below stay inert for the admin-era tier id.

// LADDER-STYLE (Noah, 26 Dec 2026, modelled on joinladder.com/pricing): no
// Free plan card. Three cards in a row: the first 14 days (Premium, no card,
// from the first 5 reps), Premium monthly and Premium yearly ("Best value").
// One shared Premium perk list under them, and one muted line for what Free
// keeps after the 14 days (1 workout a week). Giveaways are paid-only since
// 21 Dec 2026, so Free shows no entries anywhere. Never write "Premium for
// free": the 14 days are named as "14 days free" / "your first 14 days".

const GET_APP = '/get-app?ct=membership&medium=web';
const LADDER_MONTHS = [1, 2, 3, 4, 5, 6];
/** Free workouts a week after the 14 days (supabase-migration-workout-credits-limit-1.sql). */
const FREE_WORKOUTS_PER_WEEK = 1;
/** The first 14 days (supabase-migration-starter-premium-14d.sql). */
const STARTER_DAYS = 14;

type IconName = 'dumbbell' | 'coach' | 'cash' | 'points' | 'ticket' | 'star' | 'events' | 'check' | 'gift';

/** The one Premium perk list: icon + i18n key under membershipV2.ladder.perks. */
const PREMIUM_PERKS: Array<{ icon: IconName; key: string }> = [
  { icon: 'coach', key: 'p1' },
  { icon: 'points', key: 'p2' },
  { icon: 'cash', key: 'p3' },
  { icon: 'ticket', key: 'p4' },
  { icon: 'gift', key: 'p5' },
  { icon: 'dumbbell', key: 'p6' },
  { icon: 'check', key: 'p7' },
  { icon: 'star', key: 'p8' },
];

const eur = (n: number) => `€${n.toFixed(2)}`;
const PREMIUM_SAVE_PCT = YEARLY_DISCOUNT.premium;

function Icon({ name }: { name: IconName }) {
  const paths: Record<IconName, string> = {
    dumbbell: 'M6 7v10M3 9v6M18 7v10M21 9v6M6 12h12',
    coach: 'M4 5h16v11H9l-5 4V5zM8 10h8M8 13h5',
    cash: 'M3 7h18v10H3zM12 9.5a2.5 2.5 0 100 5 2.5 2.5 0 000-5zM6 10v4M18 10v4',
    points: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 7v10M9 9.5h4.5a1.75 1.75 0 010 3.5H10.5a1.75 1.75 0 000 3.5H15',
    ticket: 'M3 8a2 2 0 002-2h14a2 2 0 002 2v2a2 2 0 000 4v2a2 2 0 00-2 2H5a2 2 0 00-2-2v-2a2 2 0 000-4V8zM14 6v12',
    star: 'M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6L3.3 9.3l6.1-.7L12 3z',
    events: 'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5',
    check: 'M5 12.5l4.5 4.5L19 7.5',
    gift: 'M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7c-1.5-3-5-3.5-5-1.25S10 7 12 7zM12 7c1.5-3 5-3.5 5-1.25S14 7 12 7z',
  };
  return (
    <svg className="pr-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d={paths[name]} />
    </svg>
  );
}

export default function Pricing() {
  const { t } = useTranslation();
  const [openFaq, setOpenFaq] = useState<number | null>(null);

  const premiumVars = {
    count: GIVEAWAY_ENTRIES.premium,
    loyalty: LOYALTY_PER_MONTH.premium,
  };

  // The FAQ structure is shared (src/data/faq.ts). Some shared answers carry
  // copy this page must not show, so /membership overrides those locally.
  const faqOverride: Record<string, { q: string; a: string }> = {
    free: { q: t('membershipV2.faq.free.q'), a: t('membershipV2.faq.free.a') },
    challenges: { q: t('membershipV2.faq.challenges.q'), a: t('membershipV2.faq.challenges.a') },
    // Training and Elite were withdrawn on 21 Dec 2026, so the answer names
    // Premium only.
    monthlyPrice: {
      q: t('membershipV2.faq.monthlyPrice.q'),
      a: t('membershipV2.faq.monthlyPrice.a'),
    },
  };
  // The refundable question was about the closed Founding pre-sale.
  const faqItems = PRICING_FAQ.filter((item) => item.id !== 'refundable');

  const ladderBase = GIVEAWAY_ENTRIES.premium;
  const ladderMax = ladderBase + LOYALTY_PER_MONTH.premium * (LADDER_MONTHS.length - 1);

  const cards: Array<{
    id: 'starter' | 'monthly' | 'yearly';
    name: string;
    tagline: string;
    price: string;
    per: string;
    badge?: string;
    note: React.ReactNode;
    fine?: string;
    cta: string;
    ghost: boolean;
  }> = [
    {
      id: 'starter',
      name: t('membershipV2.ladder.starter.name', { days: STARTER_DAYS }),
      tagline: t('membershipV2.ladder.starter.tagline', { days: STARTER_DAYS }),
      price: '€0',
      per: t('membershipV2.ladder.starter.per', { days: STARTER_DAYS }),
      note: t('membershipV2.ladder.starter.note'),
      fine: t('membershipV2.ladder.starter.fine'),
      cta: t('membershipV2.ladder.starter.cta'),
      ghost: true,
    },
    {
      id: 'monthly',
      name: t('membershipV2.ladder.monthly.name'),
      tagline: t('membershipV2.ladder.monthly.tagline'),
      price: eur(MONTHLY_PRICE.premium),
      per: t('membershipV2.choose.perMonth'),
      note: t('membershipV2.choose.monthlyNote'),
      cta: t('membershipV2.tiers.premium.cta'),
      ghost: true,
    },
    {
      id: 'yearly',
      name: t('membershipV2.ladder.yearly.name'),
      tagline: t('membershipV2.ladder.yearly.tagline'),
      price: eur(YEARLY_PRICE.premium),
      per: t('membershipV2.choose.perYear'),
      badge: t('membershipV2.ladder.bestValue'),
      note: (
        <>
          <span className="pr-card__save">{t('membershipV2.choose.save', { pct: PREMIUM_SAVE_PCT })}</span>
          <span>{t('membershipV2.choose.yearlyNote', { pm: eur(YEARLY_PRICE.premium / 12) })}</span>
        </>
      ),
      cta: t('membershipV2.tiers.premium.cta'),
      ghost: false,
    },
  ];

  return (
    <>
      <SeoHead
        title={t('membershipV2.seo.title')}
        description={t('membershipV2.seo.description')}
        canonical="https://liboworld.com/membership"
        ogImage="https://liboworld.com/brand/og-image.png"
      />
      <SiteNav />

      <main className="pr-page">
        {/* ── (a) Hero ── */}
        <header className="pr-hero">
          <img className="pr-prop pr-prop--hero-l" src="/props/gym-card-360.webp?v=2" alt="" aria-hidden="true" width={180} height={180} />
          <img className="pr-prop pr-prop--hero-r" src="/props/libo-coin-360.webp?v=2" alt="" aria-hidden="true" width={150} height={150} />
          <span className="pr-eyebrow">{t('membershipV2.hero.eyebrow')}</span>
          <h1 className="pr-hero__h1">
            {t('membershipV2.hero.h1Pre')}
            <span className="pr-accent">{t('membershipV2.hero.h1Accent')}</span>
            {t('membershipV2.hero.h1Post')}
          </h1>
          <p className="pr-hero__sub">{t('membershipV2.hero.sub')}</p>
        </header>

        {/* ── (b) Choose your membership: three cards, Ladder-style ── */}
        <section className="pr-section pr-choose" aria-labelledby="pr-choose-h">
          <div className="pr-section__head">
            <h2 id="pr-choose-h" className="pr-h2">{t('membershipV2.choose.h2')}</h2>
          </div>

          <div className="pr-cards">
            {cards.map((c) => (
              <article key={c.id} className={`pr-card pr-card--${c.id}`}>
                {c.id === 'yearly' ? (
                  <img className="pr-prop pr-prop--card" src="/props/trophy-lime-360.webp?v=2" alt="" aria-hidden="true" width={96} height={96} />
                ) : null}
                <div className="pr-card__head">
                  <h3 className="pr-card__name">{c.name}</h3>
                  {c.badge ? <span className="pr-card__badge">{c.badge}</span> : null}
                </div>
                <p className="pr-card__tagline">{c.tagline}</p>
                <div className="pr-card__price">
                  <span className="pr-card__amount">{c.price}</span>
                  <span className="pr-card__per">{c.per}</span>
                </div>
                <div className="pr-card__note">{c.note}</div>
                {c.fine ? <p className="pr-card__fine">{c.fine}</p> : null}
                <Link to={GET_APP} className={`pr-btn ${c.ghost ? 'pr-btn--ghost' : 'pr-btn--accent'} pr-card__cta`}>
                  {c.cta}
                </Link>
              </article>
            ))}
          </div>

          {/* ── (c) One shared Premium perk list ── */}
          <div className="pr-perks" aria-labelledby="pr-perks-h">
            <h3 id="pr-perks-h" className="pr-perks__h">{t('membershipV2.ladder.perksH')}</h3>
            <ul className="pr-perks__list">
              {PREMIUM_PERKS.map((p) => (
                <li key={p.key}>
                  <Icon name={p.icon} />
                  <span>{t(`membershipV2.ladder.perks.${p.key}`, premiumVars)}</span>
                </li>
              ))}
            </ul>
            <p className="pr-perks__after">
              {t('membershipV2.ladder.afterFree', { days: STARTER_DAYS, n: FREE_WORKOUTS_PER_WEEK })}
            </p>
          </div>

          <p className="pr-fine">
            {t('membershipV2.choose.buyNote')}{' '}
            {t('membershipV2.choose.cashNote')}{' '}
            <Link to="/rules">{t('membershipV2.choose.rulesLink')}</Link>
          </p>
        </section>

        {/* ── (d) Loyalty ladder ── */}
        <section className="pr-section pr-loyal" aria-labelledby="pr-loyal-h">
          <div className="pr-loyal__intro">
            <img className="pr-prop pr-prop--loyal" src="/props/coin-stack-360.webp?v=2" alt="" aria-hidden="true" width={150} height={150} />
            <span className="pr-eyebrow">{t('membershipV2.loyalty.eyebrow')}</span>
            <h2 id="pr-loyal-h" className="pr-h2">{t('membershipV2.loyalty.h2')}</h2>
            <p className="pr-lead">{t('membershipV2.loyalty.sub')}</p>
          </div>
          <div className="pr-bars" role="list" aria-label={t('membershipV2.loyalty.aria', { tier: t('membershipV2.tiers.premium.name') })}>
            {LADDER_MONTHS.map((m) => {
              const entries = ladderBase + LOYALTY_PER_MONTH.premium * (m - 1);
              return (
                <div key={m} className="pr-bar" role="listitem">
                  <span className="pr-bar__label">{t('membershipV2.loyalty.month', { n: m })}</span>
                  <span className="pr-bar__track">
                    <span className="pr-bar__fill" style={{ width: `${(entries / ladderMax) * 100}%` }} />
                  </span>
                  <span className="pr-bar__value">
                    {entries}
                    <span className="sr-only"> {t('membershipV2.loyalty.unit')}</span>
                  </span>
                </div>
              );
            })}
          </div>
          <div className="pr-loyal__foot">
            <p className="pr-fine">
              {t('membershipV2.loyalty.foot', { min: LOYALTY_MIN_WORKOUT_MINUTES, max: LOYALTY_MAX_MONTHS })}
            </p>
          </div>
        </section>

        {/* ── (e) More than a membership ── */}
        <section className="pr-section pr-more" aria-labelledby="pr-more-h">
          <h2 id="pr-more-h" className="pr-h2">{t('membershipV2.more.h2')}</h2>
          <ol className="pr-more__list">
            {[1, 2, 3, 4].map((n) => (
              <li key={n} className="pr-more__item">
                <span className="pr-more__num" aria-hidden="true">{String(n).padStart(2, '0')}</span>
                <div>
                  <h3 className="pr-more__title">{t(`membershipV2.more.t${n}`)}</h3>
                  <p className="pr-more__body">{t(`membershipV2.more.b${n}`)}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        {/* ── (f) FAQ ── */}
        <section className="pr-section pr-faq" aria-label={t('relaunchPricing.aria.faq')}>
          <h2 className="pr-h2">{t('relaunchPricing.faq.headline')}</h2>
          <div className="pr-faq__list">
            {faqItems.map((item, i) => {
              const isOpen = openFaq === i;
              const override = faqOverride[item.id];
              const question = override ? override.q : t(item.qKey);
              const answer = override ? override.a : t(item.aKey);
              return (
                <div key={item.id} className="pr-faq__item">
                  <button
                    type="button"
                    className="pr-faq__q"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaq(isOpen ? null : i)}
                  >
                    <span>{question}</span>
                    <span className="pr-faq__icon" aria-hidden="true">{isOpen ? '−' : '+'}</span>
                  </button>
                  {isOpen ? <p className="pr-faq__a">{answer}</p> : null}
                </div>
              );
            })}
          </div>
        </section>

        {/* ── Final CTA ── */}
        <section className="pr-final" aria-labelledby="pr-final-h">
          <h2 id="pr-final-h" className="pr-final__h2">{t('membershipV2.final.h2')}</h2>
          <p className="pr-final__sub">{t('membershipV2.final.sub')}</p>
          <StoreBadges
            className="pr-final__badges"
            iosHref={storeUrlWithSource('ios', 'membership', 'web')}
            androidHref={storeUrlWithSource('android', 'membership', 'web')}
          />
        </section>
      </main>

      <SiteFooter />
    </>
  );
}
