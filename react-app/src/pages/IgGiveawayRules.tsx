import { Link } from 'react-router-dom';
import { useEffect } from 'react';
import SiteNav from '../components/SiteNav';
import SiteFooter from '../components/SiteFooter';
import { GIVEAWAY_MIN_AGE, GIVEAWAY_EXCLUDED } from '../data/giveawayRounds';
import './Legal.css';

/**
 * /ig-giveaway: rules for the December 2026 social giveaway on Instagram
 * (@liboworld) and TikTok (@libo.world) (Noah, 29 Nov 2026; TikTok added 3 Dec).
 * The URL keeps "ig" because it is already printed on the cards and posts. A reach giveaway, separate from the in-app membership
 * draws on /giveaway-rules: entry here is by follow + like + comment, with no
 * membership. Never mix the two sets of terms (SOCIAL-POSTING-RULES.md).
 *
 * Decisions behind this page (29 Nov 2026):
 *  - 16+, same age and excluded places as the in-app giveaway.
 *  - 4 Dec 2026 (Noah): sharing a giveaway post to your Story is REQUIRED (was:
 *    "adds no entries"). It must tag us so the mention reaches us; we only check it
 *    for drawn winners. Added on launch day, when one person had entered (Noah
 *    told him directly). It adds no extra entries.
 *  - Prize memberships are REAL memberships with every feature, cash
 *    challenges included: Noah grants 1 year by hand in RevenueCat
 *    (promotional entitlement on the winner's account), then the winner is
 *    added to cash_challenge_paid_overrides. NOT via a gift code: an account
 *    can only ever redeem one referral code (referral_conversions is unique
 *    per referee), so a winner who used a friend's or creator's code before
 *    could never redeem it. Code gifts for friends and family stay gifted
 *    (no cash challenges).
 *  - 3 Dec 2026 (Noah): runs on TikTok too, one pot of 20 winners. Up to
 *    MAX_ENTRIES entries PER PLATFORM: we can't reliably tell that an
 *    Instagram and a TikTok account belong to the same person, so a combined
 *    cap would be a rule we can't enforce. One prize per person still holds.
 *  - 3 Dec 2026 (Noah): two giveaway posts per platform, Noah's video (launch,
 *    4 Dec 10:00 on both, moved up from 7 Dec the same day) and the prize
 *    carousel (6 Dec). Both say "like this
 *    post, comment", so likes and comments on either one count. Same cap.
 *  - Values are the yearly prices (Premium 119.99, Elite 179.99), so the
 *    total is 2,599.85. Never round it up to a bigger "worth" figure.
 *
 * English-only inline JSX like the other legal pages. No em dashes.
 */

const OPENS = 'Fri 4 Dec 2026, 10:00';
const CLOSES = 'Sun 13 Dec 2026, 23:59';
const DRAW = 'Mon 14 Dec 2026';
const CLAIM_DAYS = 7;
const GRANT_DAYS = 3;
const MAX_ENTRIES = 10;

const PRIZES = [
  { count: 5, name: '€100 cash', value: 100 },
  { count: 5, name: 'Elite membership for 12 months', value: 179.99 },
  { count: 10, name: 'Premium membership for 12 months', value: 119.99 },
] as const;

const eur = (v: number) =>
  `€${v.toLocaleString('en-GB', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;

const TOTAL_WINNERS = PRIZES.reduce((s, p) => s + p.count, 0);
const TOTAL_VALUE = PRIZES.reduce((s, p) => s + p.count * p.value, 0);

export default function IgGiveawayRules() {
  let sectionNo = 0;
  const n = () => String(++sectionNo).padStart(2, '0');

  useEffect(() => {
    document.title = 'Giveaway Rules (Instagram & TikTok) | Libo';
    return () => { document.title = 'Libo'; };
  }, []);

  return (
    <>
      <SiteNav />
      <main className="legal-page">
        <div className="legal-container">
          <div className="legal-breadcrumb">
            <Link to="/">Home</Link>
            <span className="legal-breadcrumb-sep">&gt;</span>
            <span>Giveaway Rules (Instagram &amp; TikTok)</span>
          </div>

          <div className="legal-hero">
            <div className="legal-label">Rules</div>
            <h1 className="font-display">Giveaway Rules: Instagram &amp; TikTok</h1>
            <p className="legal-meta">
              Last updated: <span>4 December 2026</span> &middot; Applies to: <span>the Libo giveaway on Instagram (@liboworld) and TikTok (@libo.world), {OPENS} to {CLOSES} (Berlin time)</span>
            </p>
          </div>

          <div className="legal-highlight">
            <p>
              <strong>The short version.</strong> Free to enter, no purchase and no membership
              needed. Enter on Instagram, on TikTok, or on both: follow us (@liboworld on Instagram,
              @libo.world on TikTok), then like and comment on one of our giveaway posts there
              (Noah&rsquo;s video or the prize carousel) and share it to your Story, tagging us. Each extra comment
              tagging a different friend gives you one more entry, up to {MAX_ENTRIES} on each platform.
              {' '}Both platforms share one draw.
              {' '}{TOTAL_WINNERS} winners are drawn at random on {DRAW}: 5 &times; &euro;100 cash,
              5 &times; Elite for 12 months and 10 &times; Premium for 12 months, {eur(TOTAL_VALUE)} in
              total. To claim, a winner needs a free Libo account and one workout in the app.
              {' '}{GIVEAWAY_MIN_AGE}+. This promotion is in no way sponsored, endorsed or
              administered by, or associated with, Instagram or TikTok.
            </p>
          </div>

          <div className="legal-toc">
            <div className="legal-toc-title">Table of Contents</div>
            <ol>
              <li><a href="#promoter">Who Runs the Giveaway</a></li>
              <li><a href="#who">Who Can Enter</a></li>
              <li><a href="#dates">Dates</a></li>
              <li><a href="#prizes">Prizes</a></li>
              <li><a href="#enter">How to Enter</a></li>
              <li><a href="#draw">The Draw</a></li>
              <li><a href="#claim">Winning &amp; Claiming</a></li>
              <li><a href="#memberships">Membership Prizes</a></li>
              <li><a href="#fair-play">Fair Play</a></li>
              <li><a href="#separate">Separate From the In-App Giveaway</a></li>
              <li><a href="#instagram">Instagram, TikTok, Tax &amp; Privacy</a></li>
              <li><a href="#changes">Changes &amp; Contact</a></li>
            </ol>
          </div>

          <section className="legal-section" id="promoter">
            <div className="legal-section-num">{n()}</div>
            <h2>Who Runs the Giveaway</h2>
            <p>The giveaway is run by <strong>Noah Fofana, trading as Libo World</strong>, a registered business in Germany (&ldquo;Libo&rdquo;, &ldquo;we&rdquo;, &ldquo;us&rdquo;), the promoter.</p>
            <ul>
              <li><strong>Postal address:</strong> Johannishof 10, 56626 Andernach, Germany</li>
              <li><strong>Email:</strong> <a href="mailto:support@liboworld.com">support@liboworld.com</a></li>
              <li><strong>Instagram:</strong> @liboworld</li>
              <li><strong>TikTok:</strong> @libo.world</li>
            </ul>
            <p>The prizes are funded by Libo.</p>
          </section>

          <section className="legal-section" id="who">
            <div className="legal-section-num">{n()}</div>
            <h2>Who Can Enter</h2>
            <ul>
              <li><strong>You must be {GIVEAWAY_MIN_AGE} or older</strong> and have an Instagram or TikTok account of your own. If your local law sets a higher minimum age, that law applies.</li>
              <li><strong>One person, one account per platform.</strong> You may enter with one Instagram account and one TikTok account. Entries from more than one account of the same person on the same platform are all disqualified.</li>
              <li><strong>Libo staff and partners can&rsquo;t enter</strong>, nor can anyone in their household.</li>
              <li>
                <strong>Where:</strong> open worldwide, except{' '}
                {GIVEAWAY_EXCLUDED.join(', ')}, any country or region under EU, UN or US (OFAC)
                sanctions, and anywhere local law prohibits it.
              </li>
            </ul>
          </section>

          <section className="legal-section" id="dates">
            <div className="legal-section-num">{n()}</div>
            <h2>Dates</h2>
            <p>All times are Berlin time (Germany).</p>
            <ul>
              <li><strong>Opens:</strong> {OPENS} on Instagram and TikTok, when Noah&rsquo;s giveaway video goes up</li>
              <li><strong>Closes:</strong> {CLOSES}. Comments and likes after this don&rsquo;t count.</li>
              <li><strong>Draw and announcement:</strong> {DRAW}</li>
            </ul>
          </section>

          <section className="legal-section" id="prizes">
            <div className="legal-section-num">{n()}</div>
            <h2>Prizes</h2>
            <p>{TOTAL_WINNERS} prizes, worth {eur(TOTAL_VALUE)} in total. Membership values are Libo&rsquo;s yearly prices.</p>
            <div className="legal-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Prize</th>
                    <th>Winners</th>
                    <th>Value each</th>
                  </tr>
                </thead>
                <tbody>
                  {PRIZES.map((p) => (
                    <tr key={p.name}>
                      <td><strong>{p.name}</strong></td>
                      <td>{p.count}</td>
                      <td>{eur(p.value)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul>
              <li><strong>One prize per person</strong>, even if you entered on both platforms.</li>
              <li>Prizes can&rsquo;t be swapped for cash or another prize. Membership codes can be passed on only as set out in <a href="#memberships">Membership Prizes</a>.</li>
            </ul>
          </section>

          <section className="legal-section" id="enter">
            <div className="legal-section-num">{n()}</div>
            <h2>How to Enter</h2>
            <p>Entry is free. No purchase and no Libo membership are needed. You can enter on Instagram, on TikTok, or on both. Each platform has two giveaway posts: Noah&rsquo;s giveaway video (from {OPENS}) and the prize carousel (from Sun 6 Dec 2026). Either one counts. On each platform, while the giveaway is open:</p>
            <ol>
              <li>Follow us: @liboworld on Instagram, @libo.world on TikTok.</li>
              <li>Like one of that platform&rsquo;s giveaway posts.</li>
              <li>Comment on one of that platform&rsquo;s giveaway posts.</li>
              <li>Share one of that platform&rsquo;s giveaway posts to your Story and tag us in it (@liboworld on Instagram, @libo.world on TikTok), so the share reaches us.</li>
            </ol>
            <p>All four together are your first entry on that platform. You can do the Story share any time before the giveaway closes.</p>
            <ul>
              <li><strong>Extra entries:</strong> every further comment that tags a different friend gives you one more entry, up to <strong>{MAX_ENTRIES} entries per platform</strong>. So if you enter on both, you can have up to {MAX_ENTRIES * 2}.</li>
              <li>Only one tagged friend counts per comment. Tagging the same friend again, on the same post or the other one, doesn&rsquo;t add an entry.</li>
              <li>Tag real people you know. Brand accounts, celebrities, fake accounts and your own other accounts don&rsquo;t count.</li>
              <li>One Story share per platform is enough. More shares don&rsquo;t add entries.</li>
              <li>You must still follow us on the platform you entered on when the winners are drawn.</li>
            </ul>
          </section>

          <section className="legal-section" id="draw">
            <div className="legal-section-num">{n()}</div>
            <h2>The Draw</h2>
            <p>On {DRAW} we collect all comments on every giveaway post on both platforms, count each account&rsquo;s valid entries, put every entry from both platforms into one draw, and draw the winners at random by computer. We record the screen while we draw.</p>
            <ul>
              <li><strong>Order of the draw:</strong> first the 5 cash prizes, then the 5 Elite memberships, then the 10 Premium memberships. Someone who has already won is not drawn again, on either platform.</li>
              <li>Every valid entry has the same chance.</li>
              <li>We check each drawn person against these rules, including that their tagged Story share reached us. If they don&rsquo;t qualify, we draw again for that prize.</li>
            </ul>
          </section>

          <section className="legal-section" id="claim">
            <div className="legal-section-num">{n()}</div>
            <h2>Winning &amp; Claiming</h2>
            <ul>
              <li><strong>We contact winners by direct message on the platform they entered on</strong> (from @liboworld on Instagram, from @libo.world on TikTok) and announce them on both accounts on {DRAW}. We only use your handle, and we leave it out if you ask us to.</li>
              <li><strong>We will never ask you for a payment, a password or card details.</strong> Messages from any other account claiming to be us are fake.</li>
              <li><strong>To claim, within {CLAIM_DAYS} days of our message:</strong> reply to it, create a free Libo account in the app (or use the one you have), complete one workout in the app, and send us the email address of that Libo account.</li>
              <li><strong>Cash prizes:</strong> we check your ID and age before paying, then pay by bank transfer or PayPal. If you are under 18, the prize is paid to your parent or guardian, after we verify them.</li>
              <li>If a winner doesn&rsquo;t claim in time, or can&rsquo;t verify their identity or age, we draw a new winner for that prize.</li>
            </ul>
          </section>

          <section className="legal-section" id="memberships">
            <div className="legal-section-num">{n()}</div>
            <h2>Membership Prizes</h2>
            <ul>
              <li><strong>A full membership for 12 months, with every feature of that plan</strong>, including the cash challenges: Premium includes the &euro;15 challenge; Elite includes the &euro;15 and &euro;50 challenges. The challenges follow their own <Link to="/rules">rules</Link>.</li>
              <li>We add the membership to the Libo account you gave us when you claimed, within {GRANT_DAYS} days of your claim. The 12 months start on that day.</li>
              <li>No payment details are needed and nothing renews. After 12 months your account returns to the free plan unless you choose to subscribe.</li>
              <li><strong>The prize goes on an account with no current membership.</strong> If you already have a Premium or Elite plan, you can name a friend who has no membership and meets <a href="#who">Who Can Enter</a>, and we add it to their Libo account instead.</li>
              <li>A membership won here also counts in the in-app giveaways like any other membership.</li>
            </ul>
          </section>

          <section className="legal-section" id="fair-play">
            <div className="legal-section-num">{n()}</div>
            <h2>Fair Play</h2>
            <p>We may disqualify entries and refuse a prize where we find:</p>
            <ul>
              <li>More than one account used by the same person</li>
              <li>Bought, automated or fake comments, likes or follows</li>
              <li>Workouts that were faked, or completed by someone else</li>
              <li>Any other attempt to win unfairly</li>
            </ul>
            <p>A person makes these decisions. If you think we got it wrong, email <a href="mailto:support@liboworld.com">support@liboworld.com</a> and we will look again.</p>
          </section>

          <section className="legal-section" id="separate">
            <div className="legal-section-num">{n()}</div>
            <h2>Separate From the In-App Giveaway</h2>
            <p>This giveaway is separate from the giveaways inside the Libo app. Entries here don&rsquo;t count in the app, and app entries don&rsquo;t count here. The in-app giveaways have their own <Link to="/giveaway-rules">Official Giveaway Rules</Link>.</p>
          </section>

          <section className="legal-section" id="instagram">
            <div className="legal-section-num">{n()}</div>
            <h2>Instagram, TikTok, Tax &amp; Privacy</h2>
            <ul>
              <li><strong>This promotion is in no way sponsored, endorsed or administered by, or associated with, Instagram or TikTok.</strong> By entering, you release Instagram, Meta and TikTok from any responsibility connected with it.</li>
              <li><strong>Apple and Google are not sponsors of, and are not involved in, this giveaway.</strong></li>
              <li><strong>Tax:</strong> you are responsible for any tax due on the prize where you live.</li>
              <li><strong>Privacy:</strong> we use your Instagram or TikTok handle and comments only to run this giveaway, and winners&rsquo; details only to check eligibility and deliver the prize, as set out in our <Link to="/privacy">Privacy Policy</Link>. We delete the entry list within 90 days after the last prize is delivered.</li>
            </ul>
          </section>

          <section className="legal-section" id="changes">
            <div className="legal-section-num">{n()}</div>
            <h2>Changes &amp; Contact</h2>
            <p>We can change or end the giveaway only if something outside our control breaks it, such as fraud or a platform failure. Any change is posted on this page and on both accounts.</p>
            <p><strong>Change on 4 December 2026:</strong> we added the Story share (step 4 in <a href="#enter">How to Enter</a>) on the day the giveaway opened.</p>
            <p>German law applies. This doesn&rsquo;t remove any consumer rights you have by law. Questions:</p>
            <ul>
              <li><strong>Email:</strong> <a href="mailto:support@liboworld.com">support@liboworld.com</a></li>
              <li><strong>Promoter:</strong> Noah Fofana, trading as Libo World, Johannishof 10, 56626 Andernach, Germany</li>
            </ul>
          </section>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
