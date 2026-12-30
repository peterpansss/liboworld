import { Link } from 'react-router-dom';
import { useEffect } from 'react';
import SiteNav from '../components/SiteNav';
import SiteFooter from '../components/SiteFooter';
import { GIVEAWAY_EXCLUDED } from '../data/giveawayRounds';
import {
  REWARDS_CATALOG,
  REWARDS_MIN_ACCOUNT_DAYS,
  REWARDS_MIN_WORKOUTS,
  REWARD_RULES_FROM, FREE_CARD_MIN_TRAINING_DAYS, CARD_WINDOW_DAYS, YEARLY_CARD_EUR, YEARLY_CARD_MIN_PAID_MONTHS,
  REWARDS_COOLDOWN_DAYS,
  CARD_EUR_PER_90_DAYS,
  REWARDS_DELIVERY_DAYS,
  POINTS_INACTIVITY_EXPIRY_MONTHS, POINTS_EXPIRY_WARNING_WEEKS,
  formatPoints, REWARDS_ITEMS, ITEM_SHIP_AREA, itemCashEur,
  ITEM_TIER_VALUE_CAP_EUR, ITEM_TIER_MIN_PAID_MONTHS, ONE_ITEM_PER_DAYS,
  type RewardTier, type PublishedItem, type PublishedReward } from '../data/rewardsCatalog';
import './Legal.css';

/**
 * /rewards-rules — the public Rewards Rules: training points swapped for a
 * fixed-value gift code or cash payment (PayPal, Revolut, Wise or bank
 * transfer) from the published catalogue.
 *
 * Not gated, like /giveaway-rules: the rules must be readable before the
 * rewards shop opens in the app.
 *
 * English-only inline JSX, like Terms.tsx, Rules.tsx and GiveawayRules.tsx —
 * the legal pages are deliberately not run through i18n.
 *
 * Economy: Noah, 13 Nov 2026 (see src/data/rewardsCatalog.ts). Content rules:
 *  - This is NOT a prize draw. Never write "win" or "you could win" here:
 *    every member who meets the conditions gets the reward they pick while
 *    stock lasts.
 *  - Name each amount together with its condition (points + who can redeem).
 *  - The excluded places come from GIVEAWAY_EXCLUDED so the two rules pages
 *    can never disagree.
 *  - Item tiers (Noah, 22 Nov 2026): value caps, paid months in a row and the
 *    one-item-per-year limit are generated from the constants in
 *    rewardsCatalog.ts, never typed in here.
 */

/**
 * Who can redeem a gift or cash card (Noah, 30 Dec 2026): the €5 card is open to Free members too, on extra
 * conditions; €10 needs paid Premium; €20 is once a year after 3 paid months. The cash instead of an item is paid
 * Premium only.
 */
function cardEligibility(r: PublishedReward): string {
  if (r.minTier === 'free') return 'All members (extra conditions for Free members)';
  const who = r.minTier === 'elite' ? 'Paid Elite members only' : 'Paid Premium and Elite members only';
  return r.valueEur === YEARLY_CARD_EUR ? `${who}, once a year, after at least ${YEARLY_CARD_MIN_PAID_MONTHS} paid months in a row` : who;
}

/** "6 paid months in a row", "1 paid month in a row". */
function paidMonths(n: number): string {
  return `${n} paid month${n === 1 ? '' : 's'} in a row`;
}

/** Who can redeem an item, e.g. "Elite members with 12 paid months in a row". */
function itemEligibility(it: PublishedItem): string {
  const who = it.minTier === 'elite' ? 'Elite members' : it.minTier === 'premium' ? 'Premium and Elite members' : 'All members';
  return it.minPaidMonths > 0 ? `${who} with ${paidMonths(it.minPaidMonths)}` : who;
}

/** The Free item rules show only while the published catalogue has a Free item. */
const HAS_FREE_ITEM = REWARDS_ITEMS.some((it) => it.minTier === 'free');

/** "up to €250" or "of any value". */
function itemValueLimit(tier: RewardTier): string {
  const cap = ITEM_TIER_VALUE_CAP_EUR[tier];
  return cap == null ? 'of any value' : `worth up to €${formatPoints(cap)}`;
}
export default function RewardsRules() {
  let sectionNo = 0;
  const n = () => String(++sectionNo).padStart(2, '0');

  useEffect(() => {
    document.title = 'Rewards Rules | Libo';
    return () => { document.title = 'Libo'; };
  }, []);

  const priceList = (list: typeof REWARDS_CATALOG) =>
    list.map((r) => `€${r.valueEur} for ${formatPoints(r.points)} Libo Points`).join(' or ');

  return (
    <>
      <SiteNav />
      <main className="legal-page">
        <div className="legal-container">
          {/* Breadcrumb */}
          <div className="legal-breadcrumb">
            <Link to="/">Home</Link>
            <span className="legal-breadcrumb-sep">&gt;</span>
            <span>Rewards Rules</span>
          </div>

          {/* Hero */}
          <div className="legal-hero">
            <div className="legal-label">Rules</div>
            <h1 className="font-display">Rewards Rules</h1>
            <p className="legal-meta">
              Last updated: <span>{REWARD_RULES_FROM}</span> &middot; Applies to: <span>rewards redeemed with Libo Points in the app</span>
            </p>
          </div>

          <div className="legal-highlight">
            <p>
              <strong>The short version.</strong> You earn Libo Points by training in the Libo app.
              One workout a day earns points.
              You can swap them for a reward of a fixed value: {priceList(REWARDS_CATALOG)}.
              Each value comes as a gift card or as cash (PayPal, Revolut, Wise or bank transfer). As a Free member you
              can redeem one &euro;{CARD_EUR_PER_90_DAYS.free} reward every {CARD_WINDOW_DAYS} days, after {FREE_CARD_MIN_TRAINING_DAYS} different
              training days. Everything above &euro;{CARD_EUR_PER_90_DAYS.free} needs a paid Premium membership. Free
              trials, free code periods and gifted Premium do not count as paid. The &euro;{YEARLY_CARD_EUR} card is
              once a year and needs at least {YEARLY_CARD_MIN_PAID_MONTHS} paid months in a row. Cards are limited each month, first come, first
              served: a reward can be sold out even if you have enough points. Your points stay yours. There are also
              physical items, also for paid Premium members: which ones you can redeem depends on how many months in a row
              you have paid for your plan. No chance is
              involved: this is not a prize draw. Libo Points have no cash value and can&rsquo;t be
              bought, sold or transferred.
            </p>
          </div>

          {/* Table of Contents */}
          <div className="legal-toc">
            <div className="legal-toc-title">Table of Contents</div>
            <ol>
              <li><a href="#operator">Who Runs the Rewards</a></li>
              <li><a href="#points">What Libo Points Are</a></li>
              <li><a href="#catalogue">The Catalogue</a></li>
              <li><a href="#items">Physical Items</a></li>
              <li><a href="#stock">Monthly Stock</a></li>
              <li><a href="#who">Who Can Redeem</a></li>
              <li><a href="#where">Where You Can Redeem</a></li>
              <li><a href="#redeem">How to Redeem &amp; Delivery</a></li>
              <li><a href="#expiry">When Libo Points Expire</a></li>
              <li><a href="#fair-play">Fair Play</a></li>
              <li><a href="#no-chance">Not a Prize Draw</a></li>
              <li><a href="#changes">Changes &amp; Contact</a></li>
            </ol>
          </div>

          <section className="legal-section" id="operator">
            <div className="legal-section-num">{n()}</div>
            <h2>Who Runs the Rewards</h2>
            <p>The rewards are run by <strong>Noah Fofana, trading as Libo World</strong>, a registered business in Germany (&ldquo;Libo&rdquo;, &ldquo;we&rdquo;, &ldquo;us&rdquo;).</p>
            <ul>
              <li><strong>Postal address:</strong> Johannishof 10, 56626 Andernach, Germany</li>
              <li><strong>Email:</strong> <a href="mailto:support@liboworld.com">support@liboworld.com</a></li>
              <li><strong>Website:</strong> <a href="https://www.liboworld.com">www.liboworld.com</a></li>
            </ul>
            <p>These rules form part of our <Link to="/terms">Terms &amp; Conditions</Link>. If they conflict, the Terms govern.</p>
          </section>

          <section className="legal-section" id="points">
            <div className="legal-section-num">{n()}</div>
            <h2>What Libo Points Are</h2>
            <ul>
              <li><strong>Libo Points have no cash value.</strong> They are a loyalty reward for training in the app.</li>
              <li><strong>Libo Points can&rsquo;t be bought, sold or transferred</strong> to another account or person.</li>
              <li><strong>Libo Points can be exchanged only for the rewards in the published catalogue</strong> below, while stock lasts. They can&rsquo;t be exchanged for anything else, and can&rsquo;t be paid out in any other way.</li>
            </ul>
            <p><strong>One workout a day earns Libo Points.</strong> This is the same on every plan.</p>
            <ul>
              <li><strong>Your best workout of the day counts.</strong> If a later workout the same day is worth more, we add only the difference. For example, if two short workouts leave half of the day&rsquo;s points open, a longer one that day gets the rest.</li>
              <li><strong>Extra workouts are saved</strong> in the app and still count as training days for your streak, habit bonuses and weekly boost, but they earn no Libo Points.</li>
              <li><strong>The day follows your own time zone</strong> and starts at midnight. Your time zone can change once every 7 days. If your app version doesn&rsquo;t send us your time zone, we use Berlin time (Germany).</li>
              <li><strong>Only points for finishing a workout have this limit.</strong> Libo Points from other sources, such as streak milestones and cash challenge days, have their own conditions.</li>
            </ul>
            <p><strong>Steps earn a few Libo Points too:</strong> 1 point for every 1,000 steps (2 with Premium), up to 10,000 steps a day. Seven days in a row with at least 4,000 steps each earn one mystery box, which holds extra Libo Points.</p>
            <p>These rules for workouts and steps apply from {REWARD_RULES_FROM}. <strong>Libo Points you have already earned stay in your account.</strong> Only the rules in <a href="#expiry">When Libo Points Expire</a> and <a href="#fair-play">Fair Play</a> can change that.</p>
          </section>

          <section className="legal-section" id="catalogue">
            <div className="legal-section-num">{n()}</div>
            <h2>The Catalogue</h2>
            <p>The current catalogue. The price is the same for every member.</p>
            <div className="legal-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Reward</th>
                    <th>Price</th>
                    <th>Who can redeem it</th>
                  </tr>
                </thead>
                <tbody>
                  {REWARDS_CATALOG.map((r) => (
                    <tr key={r.valueEur}>
                      <td><strong>&euro;{r.valueEur}</strong></td>
                      <td>{formatPoints(r.points)} Libo Points</td>
                      <td>{cardEligibility(r)}</td>
                    </tr>
                  ))}
                  {REWARDS_ITEMS.map((r) => (
                    <tr key={r.title}>
                      <td><strong>{r.title}</strong> (or &euro;{formatPoints(itemCashEur(r.valueEur))} cash)</td>
                      <td>{formatPoints(r.points)} Libo Points</td>
                      <td>{itemEligibility(r)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p>Each value is offered as two separate rewards:</p>
            <ul>
              <li><strong>Gift card:</strong> a gift code of that value, from a brand you choose among the brands shown in the app for that reward.</li>
              <li><strong>Cash:</strong> a payment of that value to your own PayPal, Revolut or Wise account, or by bank transfer (SEPA) to your own bank account.</li>
            </ul>
            <p><strong>Items</strong> are physical rewards. Who can redeem them is set out in <a href="#items">Physical Items</a> below. You choose: we ship the item free to an address in {ITEM_SHIP_AREA} (you pick the option, such as the colour, where there is one), or you take the cash instead: <strong>80% of the item&rsquo;s listed value</strong>, paid the same way as a cash reward. Outside {ITEM_SHIP_AREA}, items are cash only. Items are limited and may not come back once claimed.</p>
            <p><strong>Each code is subject to its issuer&rsquo;s terms.</strong> The brand that issues a gift code sets how and where it can be used, and for how long. We are not responsible for the issuer&rsquo;s terms or service.</p>
            <p><strong>Who counts as a Premium member.</strong> In these rules, a &ldquo;paid Premium member&rdquo; or &ldquo;Premium member&rdquo; has an active Premium membership that they paid for, on the day they redeem. Everyone else is a &ldquo;Free member&rdquo; here. That includes free trial periods, free periods from offer codes, memberships given by Libo (for example through a company partnership or as a gift), and the Training membership. An &ldquo;Elite member&rdquo; has an active, paid Elite membership; every reward open to Premium members is also open to Elite members. Elite is no longer sold since 26 December 2026: members who hold it keep it until their subscription ends. Physical items also need a number of paid months in a row (see <a href="#items">Physical Items</a>).</p>
            <p>The rules for gift and cash cards on this page apply from {REWARD_RULES_FROM}, also to Libo Points earned before that date.</p>
          </section>

          <section className="legal-section" id="items">
            <div className="legal-section-num">{n()}</div>
            <h2>Physical Items</h2>
            <p>Each item belongs to a plan. Which items you can redeem depends on your plan and on how many months in a row you have paid for it:</p>
            <ul>
              {HAS_FREE_ITEM && <li><strong>Free items</strong> are {itemValueLimit('free')}. All members can redeem them{ITEM_TIER_MIN_PAID_MONTHS.free > 0 ? ` after ${paidMonths(ITEM_TIER_MIN_PAID_MONTHS.free)}` : ''}. Free members get the item shipped; the cash instead needs a paid Premium membership.</li>}
              <li><strong>Premium items</strong> can be {itemValueLimit('premium')}. Premium and Elite members can redeem them once they have {paidMonths(ITEM_TIER_MIN_PAID_MONTHS.premium)} on Premium or Elite, or more where the catalogue says so.</li>
              {HAS_FREE_ITEM && <li><strong>A higher plan can redeem a lower plan&rsquo;s items</strong>, on that plan&rsquo;s conditions. For example, a Premium member can redeem a Free item.</li>}
              <li><strong>There are no Elite items.</strong> Elite is no longer sold. Members who still hold Elite can redeem every Premium item on the same conditions, and their paid months on Elite count.</li>
            </ul>
            <p>The catalogue above shows the plan and the number of paid months for each item. An item may ask for more paid months than its plan&rsquo;s minimum; it never asks for fewer.</p>
            <p><strong>What counts as a paid month.</strong> A paid month is a month of Premium or Elite membership that you paid for, monthly or as part of a yearly membership. These do not count as paid months: free trial periods, free periods from offer codes, and memberships given by Libo (for example through a company partnership). &ldquo;In a row&rdquo; means without a break: a month that is not a paid month on the required plan ends the run, and the count starts again.</p>
            <ul>
              <li><strong>One item per member per {ONE_ITEM_PER_DAYS} days</strong>, counted from the day you redeem it, whether you take the item or the cash instead. This is on top of the limit of one reward per {REWARDS_COOLDOWN_DAYS} days.</li>
              <li><strong>We check your ID first.</strong> Before we ship an item, or pay its cash instead, a person at Libo checks your official photo ID (such as a passport or national ID card) by hand. We ship only to the name on the ID, and pay the cash only to an account in that name.</li>
              <li><strong>If we can&rsquo;t confirm your identity, we reject the request</strong> and your Libo Points are returned. The delivery time for an item starts once your ID has been checked.</li>
            </ul>
          </section>

          <section className="legal-section" id="stock">
            <div className="legal-section-num">{n()}</div>
            <h2>Monthly Stock</h2>
            <ul>
              <li><strong>Gift cards and cash are limited each month.</strong> There is one monthly limit for all Free members together, shared by gift cards and cash. Paid Premium members have their own stock for each reward.</li>
              <li><strong>Sold out for this month?</strong> New rewards open on the 1st. We don&rsquo;t promise that a reward is available at a certain time.</li>
              <li><strong>First come, first served.</strong> A reward can be sold out even if you have enough Libo Points. The app says when a reward is sold out.</li>
              <li><strong>Your Libo Points stay yours.</strong> If a reward is sold out, no points are taken and you can try again after the next reset. The normal expiry rule still applies (see <a href="#expiry">When Libo Points Expire</a>).</li>
              <li><strong>Stock resets on the 1st of each month</strong> at 00:00 Berlin time (Germany).</li>
            </ul>
          </section>

          <section className="legal-section" id="who">
            <div className="legal-section-num">{n()}</div>
            <h2>Who Can Redeem</h2>
            <ul>
              <li><strong>You need a Libo account.</strong></li>
              <li><strong>Free members</strong> can redeem one &euro;{CARD_EUR_PER_90_DAYS.free} gift card <strong>or</strong> &euro;{CARD_EUR_PER_90_DAYS.free} in cash every {CARD_WINDOW_DAYS} days, once they have trained on at least <strong>{FREE_CARD_MIN_TRAINING_DAYS} different days</strong> in total. A day counts when you finish at least one workout that earns Libo Points. The days don&rsquo;t have to be in a row, and several workouts on one day count as one. For this count, a day runs from midnight to midnight in Berlin (Germany). Higher amounts, physical items and the cash instead of an item need a paid Premium membership. Free trial periods, free periods from offer codes and gifted Premium do not count as paid.</li>
              <li><strong>Paid Premium members</strong> can redeem every gift and cash card in the catalogue, within the limits in <a href="#redeem">How to Redeem &amp; Delivery</a>.</li>
              <li><strong>Cash instead of an item</strong> needs a paid Premium (or Elite) membership on the day you redeem.</li>
              <li><strong>Cash goes only to an account in your own name</strong> (PayPal, Revolut, Wise or bank). These providers set their own rules for who can hold an account, including a minimum age.</li>
              <li><strong>Your account must be at least {REWARDS_MIN_ACCOUNT_DAYS} days old</strong>, and you must have completed at least <strong>{REWARDS_MIN_WORKOUTS} workouts</strong> in the app.</li>
              <li><strong>One account per person.</strong></li>
            </ul>
            <p><strong>Two different things for &euro;5.</strong> The &euro;5 reward on this page costs Libo Points. The &euro;5 cash challenge is separate: it costs no Libo Points, you film your reps for 30 days, and it stays open to Free members under the <Link to="/rules">Cash Challenge Rules</Link>.</p>
          </section>

          <section className="legal-section" id="where">
            <div className="legal-section-num">{n()}</div>
            <h2>Where You Can Redeem</h2>
            <p>Rewards are available worldwide, except:</p>
            <ul>
              {GIVEAWAY_EXCLUDED.map((place) => (
                <li key={place}>{place}</li>
              ))}
              <li>any country or region under EU, UN or US (OFAC) sanctions</li>
              <li>anywhere local law prohibits it</li>
            </ul>
            <p>This is the same list as in the <Link to="/giveaway-rules">Official Giveaway Rules</Link>. We may add places to this list after local legal review.</p>
          </section>

          <section className="legal-section" id="redeem">
            <div className="legal-section-num">{n()}</div>
            <h2>How to Redeem &amp; Delivery</h2>
            <ul>
              <li><strong>In the app:</strong> pick a reward, choose a brand (gift card), how you want to be paid (cash), or shipping or cash (item), and confirm. The Libo Points are taken from your balance when you confirm.</li>
              <li><strong>One reward per member per {REWARDS_COOLDOWN_DAYS} days</strong>, and no more than one physical item per {ONE_ITEM_PER_DAYS} days (see <a href="#items">Physical Items</a>).</li>
              <li><strong>Gift and cash cards are limited per member</strong> in any {CARD_WINDOW_DAYS} days, counted from the day each card is redeemed: one &euro;{CARD_EUR_PER_90_DAYS.free} card (Free), up to &euro;{CARD_EUR_PER_90_DAYS.premium} of cards (paid Premium) or up to &euro;{CARD_EUR_PER_90_DAYS.elite} (paid Elite). Cards you redeemed on another plan in those days count too. Rejected requests don&rsquo;t count. Physical items are not part of this limit.</li>
              <li><strong>The &euro;{YEARLY_CARD_EUR} card is a once-a-year reward</strong> for paid Premium members: one per member per year, as a gift card or as cash. You need at least <strong>{YEARLY_CARD_MIN_PAID_MONTHS} paid months</strong> of Premium in a row first, counted in full months while you keep paying: a yearly plan also gets there after three full months, not at once, and a lapse of more than 3 days restarts the count (see what counts as a paid month in <a href="#items">Physical Items</a>). After it, you can&rsquo;t redeem any other gift or cash card for {CARD_WINDOW_DAYS} days.</li>
              <li><strong>Delivery within {REWARDS_DELIVERY_DAYS} days by email.</strong> A person checks every request before it is sent. We email the gift code, or send the cash to the account details you gave us and email you when it&rsquo;s sent. A shipped item is sent within the same time, and we email you the tracking number.</li>
              <li><strong>If we reject a request, your Libo Points are returned.</strong> We tell you the reason. For example, we reject a request if you don&rsquo;t meet the conditions in these rules.</li>
              <li><strong>Check your payment details.</strong> If you give us a wrong email, phone number, tag, IBAN or address, we can&rsquo;t always get the payment or item back.</li>
            </ul>
          </section>

          <section className="legal-section" id="expiry">
            <div className="legal-section-num">{n()}</div>
            <h2>When Libo Points Expire</h2>
            <p>Libo Points don&rsquo;t expire while you keep training. Your whole Libo Points balance expires only if you don&rsquo;t complete a workout in the Libo app for <strong>{POINTS_INACTIVITY_EXPIRY_MONTHS} months</strong>. One completed workout starts the {POINTS_INACTIVITY_EXPIRY_MONTHS} months again, and you keep all your Libo Points. This is the same on every plan.</p>
            <p>If you have agreed to receive emails from us, we email you {POINTS_EXPIRY_WARNING_WEEKS} weeks before your Libo Points expire. In the last {POINTS_EXPIRY_WARNING_WEEKS} weeks, the app also shows the date they expire.</p>
            <p>This rule applies from 21 December 2026. Libo Points that had already expired before that date stay expired.</p>
          </section>

          <section className="legal-section" id="fair-play">
            <div className="legal-section-num">{n()}</div>
            <h2>Fair Play</h2>
            <p>We may refuse or reverse a reward, and remove Libo Points, where we find:</p>
            <ul>
              <li>More than one account used by the same person</li>
              <li>Workouts that were faked, or completed by someone else</li>
              <li>Tampering with the app or your account</li>
              <li>Any other attempt to get Libo Points or rewards unfairly</li>
            </ul>
            <p>A person makes these decisions, and we will tell you the reason. If you think we got it wrong, email <a href="mailto:support@liboworld.com">support@liboworld.com</a> and we will look again.</p>
          </section>

          <section className="legal-section" id="no-chance">
            <div className="legal-section-num">{n()}</div>
            <h2>Not a Prize Draw</h2>
            <p><strong>Rewards involve no chance.</strong> They are not a prize draw, lottery or game. Every member who meets the conditions in these rules and has enough Libo Points gets the reward they choose, as long as that reward is in stock that month. Our giveaways are separate and have their own <Link to="/giveaway-rules">Official Giveaway Rules</Link>.</p>
          </section>

          <section className="legal-section" id="changes">
            <div className="legal-section-num">{n()}</div>
            <h2>Changes &amp; Contact</h2>
            <p>We may change the catalogue at any time: the rewards offered, their prices in Libo Points, which plan can redeem them, the brands and the monthly stock. We may also change, pause or end the &euro;{CARD_EUR_PER_90_DAYS.free} reward for Free members, and change how many Libo Points you earn. Libo Points you have already earned stay in your account; the expiry rule still applies. We will update this page when we do. A change does not affect a request you have already made: it is handled at the price and on the terms in force when you made it.</p>
            <p>These rules are governed by the laws of the <strong>Federal Republic of Germany</strong>, as set out in our <Link to="/terms">Terms &amp; Conditions</Link>. Questions:</p>
            <ul>
              <li><strong>Email:</strong> <a href="mailto:support@liboworld.com">support@liboworld.com</a></li>
              <li><strong>Website:</strong> <a href="https://www.liboworld.com">www.liboworld.com</a></li>
              <li><strong>Operator:</strong> Noah Fofana, trading as Libo World, Johannishof 10, 56626 Andernach, Germany</li>
            </ul>
          </section>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
