import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js';
import type { Appearance } from '@stripe/stripe-js';
import { SeoHead } from '../components/SeoHead';
import SiteNav from '../components/SiteNav';
import SiteFooter from '../components/SiteFooter';
import { supabase } from '../lib/supabase';
import { getStripe, isStripeConfigured } from '../lib/stripe';
import {
  useShopCatalog, useCart, cart, resolveCart, useMemberSession, sendSignInCode, verifySignInCode,
  fetchPointsBalance, shippingCents, maxPointsFor, snapPoints, startCheckout, cancelCheckout,
  formatEur, formatPts, imageFor, EU_COUNTRIES, POINTS_PER_CENT,
  type ShipAddress, type CheckoutResult,
} from '../lib/shop';
import './Shop.css';

/**
 * /shop/bag: bag, member sign-in (email code), address, points, payment.
 *
 * Every amount shown is a preview; create_shop_checkout / place_shop_order
 * recompute everything server-side. A points-only order is placed at once;
 * otherwise the order is held for 30 minutes while Stripe takes the card part.
 */
const ADDRESS_KEY = 'libo-shop-address';
const COUNTRIES = [...EU_COUNTRIES, 'GB'] as const;
const EMPTY_ADDRESS: ShipAddress = { name: '', line1: '', line2: '', postcode: '', city: '', country: 'DE' };

const STRIPE_APPEARANCE: Appearance = {
  theme: 'night',
  variables: {
    colorPrimary: '#CAFF00',
    colorBackground: '#141414',
    colorText: '#FFFFFF',
    borderRadius: '12px',
    fontFamily: 'Inter, -apple-system, Helvetica, Arial, sans-serif',
  },
};

function loadAddress(): ShipAddress {
  try { return { ...EMPTY_ADDRESS, ...JSON.parse(localStorage.getItem(ADDRESS_KEY) ?? '{}') }; }
  catch { return EMPTY_ADDRESS; }
}
function addressOk(a: ShipAddress): boolean {
  return a.name.trim().length >= 3 && a.line1.trim().length >= 3 && a.postcode.trim().length >= 2
    && a.city.trim().length >= 2 && (COUNTRIES as readonly string[]).includes(a.country);
}
function countryName(code: string, lang: string): string {
  try { return new Intl.DisplayNames([lang], { type: 'region' }).of(code) ?? code; } catch { return code; }
}

export default function ShopCheckout() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const [params] = useSearchParams();
  const { catalog, error: catalogError } = useShopCatalog();
  const cartLines = useCart();
  const { session, ready } = useMemberSession();

  const [balance, setBalance] = useState(0);
  const [address, setAddress] = useState<ShipAddress>(loadAddress);
  const [pointsWanted, setPointsWanted] = useState(0);
  const [terms, setTerms] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<CheckoutResult | null>(null);
  const [done, setDone] = useState(params.get('redirect_status') === 'succeeded');

  useEffect(() => { if (done) cart.clear(); }, [done]);
  useEffect(() => {
    if (!session) return;
    fetchPointsBalance(session.user.id).then(setBalance).catch(() => setBalance(0));
  }, [session]);
  useEffect(() => {
    try { localStorage.setItem(ADDRESS_KEY, JSON.stringify(address)); } catch { /* ignore */ }
  }, [address]);

  const lines = useMemo(() => resolveCart(cartLines, catalog?.products ?? []), [cartLines, catalog]);
  const subtotal = lines.reduce((s, l) => s + l.product.price_cents * l.qty, 0);
  const shipping = shippingCents(catalog?.shipping ?? null, address.country, subtotal);
  const total = subtotal + shipping;
  const pointsBalance = session ? balance : 0;
  const points = snapPoints(pointsWanted, total, pointsBalance);
  const pointsCents = points / POINTS_PER_CENT;
  const card = total - pointsCents;
  const maxPts = maxPointsFor(total, pointsBalance);
  const cardOpen = !!catalog?.shipping?.card_checkout_open;
  const cardBlocked = card > 0 && (!cardOpen || address.country === 'GB');
  const anySoldOut = lines.some((l) => !l.variant.in_stock);

  const canOrder = !!session && lines.length > 0 && addressOk(address) && terms && !cardBlocked && !anySoldOut && !busy;

  async function placeOrder() {
    setBusy(true); setError(null);
    const res = await startCheckout({
      lines: lines.map((l) => ({ variant_id: l.variant_id, qty: l.qty })),
      ship: address, points, termsAccepted: terms,
    });
    setBusy(false);
    if (!res.ok) {
      const key = `shop.checkout.errors.${res.error ?? 'generic'}`;
      setError(i18n.exists(key) ? t(key) : t('shop.checkout.errors.generic'));
      return;
    }
    if (res.status === 'paid') { setDone(true); return; }
    setPending(res);
  }

  async function changeOrder() {
    if (pending?.order_id) await cancelCheckout(pending.order_id);
    setPending(null);
    if (session) fetchPointsBalance(session.user.id).then(setBalance).catch(() => undefined);
  }

  const header = (
    <>
      <SeoHead title={`${t('shop.checkout.title')} | Libo`} description={t('shop.seo.description')} canonical="/shop/bag" />
      <SiteNav />
    </>
  );

  if (done) {
    return (
      <>
        {header}
        <main id="main-content" className="shop-page">
          <section className="shop-done">
            <h1 className="shop-h1"><span className="shop-h1--accent">{t('shop.checkout.successTitle')}</span></h1>
            <p className="shop-lead">{t('shop.checkout.successSub')}</p>
            <Link to="/shop" className="btn-primary btn-primary--lg" viewTransition>{t('shop.checkout.successCta')}</Link>
          </section>
        </main>
        <SiteFooter />
      </>
    );
  }

  return (
    <>
      {header}
      <main id="main-content" className="shop-page">
        <nav className="shop-crumbs">
          <Link to="/shop" viewTransition>← {t('shop.checkout.continue')}</Link>
        </nav>
        <h1 className="shop-pdp__title">{t('shop.checkout.title')}</h1>

        {catalogError && <p className="shop-note">{t('shop.loadError')}</p>}
        {catalog && lines.length === 0 && (
          <p className="shop-note">{t('shop.checkout.empty')} <Link to="/shop">{t('shop.checkout.continue')}</Link></p>
        )}

        {lines.length > 0 && (
          <div className="shop-checkout">
            <div className="shop-checkout__main">
              {/* ── Bag ── */}
              <ul className="shop-lines">
                {lines.map((l) => (
                  <li key={l.variant_id} className="shop-line">
                    <div className="shop-line__img">
                      {imageFor(l.product, l.variant.colour)
                        ? <img src={imageFor(l.product, l.variant.colour)!} alt="" />
                        : <div className="shop-card__ph" aria-hidden="true">LIBO</div>}
                    </div>
                    <div className="shop-line__info">
                      <p className="shop-line__title">{l.product.title}</p>
                      <p className="shop-line__meta">{[l.variant.colour, l.variant.size].filter(Boolean).join(' · ')}</p>
                      {!l.variant.in_stock && <p className="shop-error">{t('shop.soldOut')}</p>}
                      <div className="shop-qty">
                        <button type="button" disabled={!!pending} aria-label={t('shop.checkout.less')} onClick={() => cart.setQty(l.variant_id, l.qty - 1)}>−</button>
                        <span>{l.qty}</span>
                        <button type="button" disabled={!!pending || l.qty >= 10} aria-label={t('shop.checkout.more')} onClick={() => cart.setQty(l.variant_id, l.qty + 1)}>+</button>
                        <button type="button" disabled={!!pending} className="shop-link" onClick={() => cart.setQty(l.variant_id, 0)}>{t('shop.checkout.remove')}</button>
                      </div>
                    </div>
                    <p className="shop-line__price">{formatEur(l.product.price_cents * l.qty, lang)}</p>
                  </li>
                ))}
              </ul>

              {/* ── Sign in ── */}
              {ready && !session && <SignIn />}
              {session && (
                <p className="shop-signed">
                  {t('shop.checkout.signedInAs', { email: session.user.email ?? '' })}
                  {!pending && (
                    <button type="button" className="shop-link" onClick={() => supabase.auth.signOut()}>{t('shop.checkout.signOut')}</button>
                  )}
                </p>
              )}

              {/* ── Address ── */}
              {session && (
                <fieldset className="shop-form" disabled={!!pending}>
                  <legend>{t('shop.checkout.addressTitle')}</legend>
                  <label>{t('shop.checkout.name')}
                    <input autoComplete="name" value={address.name} onChange={(e) => setAddress({ ...address, name: e.target.value })} maxLength={120} />
                  </label>
                  <label>{t('shop.checkout.line1')}
                    <input autoComplete="address-line1" value={address.line1} onChange={(e) => setAddress({ ...address, line1: e.target.value })} maxLength={200} />
                  </label>
                  <label>{t('shop.checkout.line2')}
                    <input autoComplete="address-line2" value={address.line2} onChange={(e) => setAddress({ ...address, line2: e.target.value })} maxLength={200} />
                  </label>
                  <div className="shop-form__row">
                    <label>{t('shop.checkout.postcode')}
                      <input autoComplete="postal-code" value={address.postcode} onChange={(e) => setAddress({ ...address, postcode: e.target.value })} maxLength={12} />
                    </label>
                    <label>{t('shop.checkout.city')}
                      <input autoComplete="address-level2" value={address.city} onChange={(e) => setAddress({ ...address, city: e.target.value })} maxLength={100} />
                    </label>
                  </div>
                  <label>{t('shop.checkout.country')}
                    <select autoComplete="country" value={address.country} onChange={(e) => setAddress({ ...address, country: e.target.value })}>
                      {[...COUNTRIES]
                        .map((c) => ({ c, name: countryName(c, lang) }))
                        .sort((a, b) => a.name.localeCompare(b.name, lang))
                        .map(({ c, name }) => <option key={c} value={c}>{name}</option>)}
                    </select>
                  </label>
                </fieldset>
              )}

              {/* ── Points ── */}
              {session && (
                <fieldset className="shop-form" disabled={!!pending}>
                  <legend>{t('shop.checkout.pointsTitle')}</legend>
                  <p className="shop-muted">{t('shop.checkout.balance', { points: formatPts(pointsBalance, lang) })}</p>
                  {maxPts > 0 ? (
                    <>
                      <label htmlFor="shop-points">{t('shop.checkout.usePoints')}</label>
                      <input
                        id="shop-points" type="range" min={0} max={maxPts} step={POINTS_PER_CENT * 100}
                        value={points} onChange={(e) => setPointsWanted(Number(e.target.value))}
                      />
                      <div className="shop-points__row">
                        <button type="button" className="shop-link" onClick={() => setPointsWanted(0)}>0</button>
                        <strong>{t('shop.checkout.pointsWorth', { points: formatPts(points, lang), eur: formatEur(pointsCents, lang) })}</strong>
                        <button type="button" className="shop-link" onClick={() => setPointsWanted(maxPts)}>Max</button>
                      </div>
                    </>
                  ) : (
                    <p className="shop-muted">{t('shop.checkout.noPoints')}</p>
                  )}
                </fieldset>
              )}
            </div>

            {/* ── Summary + pay ── */}
            <aside className="shop-summary">
              <dl>
                <div><dt>{t('shop.checkout.subtotal')}</dt><dd>{formatEur(subtotal, lang)}</dd></div>
                <div><dt>{t('shop.checkout.shipping')}</dt><dd>{shipping === 0 ? t('shop.checkout.free') : formatEur(shipping, lang)}</dd></div>
                <div className="is-total"><dt>{t('shop.checkout.total')}</dt><dd>{formatEur(total, lang)}</dd></div>
                {points > 0 && (
                  <div className="is-points"><dt>{t('shop.checkout.pointsLine', { points: formatPts(points, lang) })}</dt><dd>−{formatEur(pointsCents, lang)}</dd></div>
                )}
                <div className="is-total"><dt>{t('shop.checkout.toPay')}</dt><dd>{formatEur(card, lang)}</dd></div>
              </dl>

              {session && card > 0 && !cardOpen && <p className="shop-note">{t('shop.checkout.cardClosed')}</p>}
              {session && card > 0 && cardOpen && address.country === 'GB' && <p className="shop-note">{t('shop.checkout.gbCard')}</p>}

              {!pending && session && (
                <>
                  <label className="shop-terms">
                    <input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} />
                    <span>
                      {t('shop.checkout.termsPrefix')} <Link to="/shop-terms" target="_blank">{t('shop.checkout.termsLink')}</Link> {t('shop.checkout.termsSuffix')}
                    </span>
                  </label>
                  <button type="button" className="btn-primary btn-primary--lg shop-pay" disabled={!canOrder} onClick={placeOrder}>
                    {t('shop.checkout.placeOrder')}
                  </button>
                </>
              )}
              {error && <p className="shop-error" role="alert">{error}</p>}

              {pending?.client_secret && (
                <div className="shop-paybox">
                  <p className="shop-member__label">{t('shop.checkout.payTitle')}</p>
                  {isStripeConfigured() ? (
                    <Elements stripe={getStripe()} options={{ clientSecret: pending.client_secret, appearance: STRIPE_APPEARANCE }}>
                      <PayForm
                        orderId={pending.order_id!}
                        label={t('shop.checkout.pay', { eur: formatEur(pending.card_cents ?? card, lang) })}
                        onPaid={() => setDone(true)}
                      />
                    </Elements>
                  ) : (
                    <p className="shop-error">{t('shop.checkout.errors.generic')}</p>
                  )}
                  <button type="button" className="shop-link" onClick={changeOrder}>{t('shop.checkout.changeOrder')}</button>
                </div>
              )}
            </aside>
          </div>
        )}
      </main>
      <SiteFooter />
    </>
  );
}

function PayForm({ orderId, label, onPaid }: { orderId: string; label: string; onPaid: () => void }) {
  const { t } = useTranslation();
  const stripe = useStripe();
  const elements = useElements();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!stripe || !elements) return;
    setBusy(true); setErr(null);
    const { error, paymentIntent } = await stripe.confirmPayment({
      elements,
      confirmParams: { return_url: `${window.location.origin}/shop/bag?order=${orderId}` },
      redirect: 'if_required',
    });
    setBusy(false);
    if (error) { setErr(error.message ?? t('shop.checkout.paymentFailed')); return; }
    if (paymentIntent && (paymentIntent.status === 'succeeded' || paymentIntent.status === 'processing')) onPaid();
    else setErr(t('shop.checkout.paymentFailed'));
  }

  return (
    <form onSubmit={onSubmit}>
      <PaymentElement />
      <button type="submit" className="btn-primary btn-primary--lg shop-pay" disabled={!stripe || busy}>{label}</button>
      {err && <p className="shop-error" role="alert">{err}</p>}
    </form>
  );
}

function SignIn() {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function send(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setErr(null);
    try { await sendSignInCode(email); setSent(true); }
    catch { setErr(t('shop.checkout.noAccount')); }
    finally { setBusy(false); }
  }
  async function verify(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setErr(null);
    try { await verifySignInCode(email, code); }
    catch { setErr(t('shop.checkout.badCode')); }
    finally { setBusy(false); }
  }

  return (
    <section className="shop-form">
      <h2 className="shop-form__title">{t('shop.checkout.signinTitle')}</h2>
      <p className="shop-muted">{t('shop.checkout.signinSub')}</p>
      {!sent ? (
        <form onSubmit={send}>
          <label>{t('shop.checkout.email')}
            <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <button type="submit" className="btn-primary" disabled={busy || !email}>{t('shop.checkout.sendCode')}</button>
        </form>
      ) : (
        <form onSubmit={verify}>
          <label>{t('shop.checkout.code')}
            <input inputMode="numeric" autoComplete="one-time-code" maxLength={6} required value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
          </label>
          <button type="submit" className="btn-primary" disabled={busy || code.length < 6}>{t('shop.checkout.verify')}</button>
          <button type="button" className="shop-link" onClick={() => { setSent(false); setCode(''); }}>{t('shop.checkout.changeEmail')}</button>
        </form>
      )}
      {err && <p className="shop-error" role="alert">{err}</p>}
    </section>
  );
}
