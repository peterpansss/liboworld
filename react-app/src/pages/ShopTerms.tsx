import { Link } from 'react-router-dom';
import { useEffect } from 'react';
import SiteNav from '../components/SiteNav';
import SiteFooter from '../components/SiteFooter';
import { useShopCatalog, formatEur, POINTS_PER_EUR, formatPts } from '../lib/shop';
import './Legal.css';

/**
 * /shop-terms: Libo Essentials terms of sale, withdrawal policy and model
 * withdrawal form. English-only inline JSX, like the other legal pages.
 *
 * DRAFT (1 Dec 2026), needs a lawyer's check before card payments open
 * (shop_settings.card_checkout_open stays false until then). Open points for
 * Noah: VAT status line (standard VAT vs Kleinunternehmer §19 UStG), return
 * shipping costs, delivery times, VerpackG registration number.
 *
 * Shipping fees are read live from shop_settings so this page and checkout
 * can never disagree.
 */
export default function ShopTerms() {
  const { catalog } = useShopCatalog();
  const s = catalog?.shipping;
  useEffect(() => {
    document.title = 'Shop Terms | Libo';
    return () => { document.title = 'Libo'; };
  }, []);
  let n = 0;
  const num = () => String(++n).padStart(2, '0');

  return (
    <>
      <SiteNav />
      <main className="legal-page">
        <div className="legal-container">
          <div className="legal-breadcrumb">
            <Link to="/">Home</Link>
            <span className="legal-breadcrumb-sep">&gt;</span>
            <Link to="/shop">Shop</Link>
            <span className="legal-breadcrumb-sep">&gt;</span>
            <span>Shop Terms</span>
          </div>

          <div className="legal-hero">
            <div className="legal-label">Terms</div>
            <h1 className="font-display">Shop Terms</h1>
            <p className="legal-meta">
              Last updated: <span>1 December 2026</span> &middot; Applies to: <span>orders in the Libo Essentials shop</span>
            </p>
          </div>

          <div className="legal-highlight">
            <p>
              <strong>The short version.</strong> You buy Libo gear from us. You can pay by card, with your
              Libo Points, or both: every {formatPts(POINTS_PER_EUR)} Libo Points pay {formatEur(100)} of the
              price. You have 14 days to change your mind after the goods arrive.
            </p>
          </div>

          <section className="legal-section" id="seller">
            <div className="legal-section-num">{num()}</div>
            <h2>Who Sells to You</h2>
            <p>The seller is <strong>Noah Fofana, trading as Libo World</strong>, Johannishof 10, 56626 Andernach, Germany (&ldquo;Libo&rdquo;, &ldquo;we&rdquo;, &ldquo;us&rdquo;). Email: <a href="mailto:support@liboworld.com">support@liboworld.com</a>.</p>
            <p>These terms apply to every order in the shop at <Link to="/shop">liboworld.com/shop</Link> and in the Libo app. Our general <Link to="/terms">Terms &amp; Conditions</Link> apply to your Libo account.</p>
          </section>

          <section className="legal-section" id="order">
            <div className="legal-section-num">{num()}</div>
            <h2>How an Order Becomes a Contract</h2>
            <p>The products in the shop are an invitation to order, not a binding offer. When you press the order button you make a binding offer to buy the goods in your bag. The contract is made when we confirm your order by email. We send that email once your payment has gone through, or straight away when Libo Points pay the whole order.</p>
            <p>You need a Libo account to order, because Libo Points belong to your account.</p>
          </section>

          <section className="legal-section" id="prices">
            <div className="legal-section-num">{num()}</div>
            <h2>Prices, Shipping &amp; Payment</h2>
            <p>All prices are in euros and are final prices including VAT. Shipping is added at checkout:</p>
            <ul>
              <li><strong>Germany:</strong> {s ? formatEur(s.de_cents) : '…'}</li>
              <li><strong>Other EU countries:</strong> {s ? formatEur(s.eu_cents) : '…'}</li>
              <li><strong>United Kingdom</strong> (orders paid fully with Libo Points only): {s ? formatEur(s.gb_cents) : '…'}</li>
              <li><strong>Free shipping</strong> on orders from {s ? formatEur(s.free_over_cents) : '…'}.</li>
            </ul>
            <p>You can pay by card, Apple Pay or Google Pay through our payment provider Stripe, with Libo Points, or with a mix of both. {formatPts(POINTS_PER_EUR)} Libo Points pay {formatEur(100)} of the order. Libo Points have no cash value, cannot be bought and are only ever applied to an order at that rate.</p>
            <p>When you start a card payment, we hold the goods and the Libo Points you chose for 30 minutes. If the payment is not completed in that time, the order lapses and the Libo Points go back to your account.</p>
          </section>

          <section className="legal-section" id="delivery">
            <div className="legal-section-num">{num()}</div>
            <h2>Delivery</h2>
            <p>We ship to every EU country. Orders paid fully with Libo Points can also ship to the United Kingdom. We aim to send your order within 5 working days and email you the tracking number. If an item turns out to be unavailable after all, we tell you straight away and give back everything you paid, in money and in Libo Points.</p>
          </section>

          <section className="legal-section" id="withdrawal">
            <div className="legal-section-num">{num()}</div>
            <h2>Right of Withdrawal</h2>
            <p>You have the right to withdraw from this contract within 14 days without giving any reason. The withdrawal period ends 14 days after the day on which you, or a third party named by you who is not the carrier, take physical possession of the goods. If you order several items that arrive separately, the period runs from the day you receive the last one.</p>
            <p>To exercise the right of withdrawal, you must inform us (Noah Fofana, trading as Libo World, Johannishof 10, 56626 Andernach, Germany, <a href="mailto:support@liboworld.com">support@liboworld.com</a>) of your decision to withdraw from this contract by an unequivocal statement (for example a letter sent by post or an email). You may use the model withdrawal form below, but it is not obligatory. To meet the deadline, it is enough that you send your message before the withdrawal period has expired.</p>
            <h3>Effects of withdrawal</h3>
            <p>If you withdraw from this contract, we will reimburse all payments received from you, including the cost of delivery (except extra costs from choosing a delivery other than the cheapest standard delivery we offer), without undue delay and at the latest within 14 days from the day we are informed of your decision. We will use the same means of payment you used: card payments go back to your card, and the part you paid with Libo Points goes back to your account as Libo Points. You will not be charged any fees for this reimbursement. We may withhold reimbursement until we have received the goods back or you have supplied evidence of having sent them back, whichever is earlier.</p>
            <p>You must send back the goods to us without undue delay and in any event not later than 14 days from the day you tell us you are withdrawing. The deadline is met if you send the goods before the 14 days have expired. <strong>You bear the direct cost of returning the goods.</strong> You are only liable for any loss in value of the goods resulting from handling them more than is necessary to establish their nature, characteristics and functioning.</p>
            <h3>Model withdrawal form</h3>
            <p>(Complete and return this form only if you wish to withdraw from the contract.)</p>
            <ul>
              <li>To: Noah Fofana, trading as Libo World, Johannishof 10, 56626 Andernach, Germany, support@liboworld.com</li>
              <li>I/We (*) hereby give notice that I/We (*) withdraw from my/our (*) contract of sale of the following goods (*):</li>
              <li>Ordered on (*) / received on (*):</li>
              <li>Name of consumer(s):</li>
              <li>Address of consumer(s):</li>
              <li>Signature of consumer(s) (only if this form is notified on paper):</li>
              <li>Date:</li>
            </ul>
            <p>(*) Delete as appropriate.</p>
          </section>

          <section className="legal-section" id="warranty">
            <div className="legal-section-num">{num()}</div>
            <h2>Warranty</h2>
            <p>The statutory warranty rights apply. If something you bought is faulty, email <a href="mailto:support@liboworld.com">support@liboworld.com</a> with your order number and a photo and we will sort it out.</p>
          </section>

          <section className="legal-section" id="law">
            <div className="legal-section-num">{num()}</div>
            <h2>Law &amp; Contact</h2>
            <p>The laws of the <strong>Federal Republic of Germany</strong> apply, excluding the UN Convention on Contracts for the International Sale of Goods. If you are a consumer living in another EU country, you keep the protection of the mandatory consumer law of that country.</p>
            <ul>
              <li><strong>Email:</strong> <a href="mailto:support@liboworld.com">support@liboworld.com</a></li>
              <li><strong>Seller:</strong> Noah Fofana, trading as Libo World, Johannishof 10, 56626 Andernach, Germany</li>
            </ul>
          </section>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
