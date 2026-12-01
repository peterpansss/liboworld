import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { SeoHead } from '../components/SeoHead';
import SiteNav from '../components/SiteNav';
import SiteFooter from '../components/SiteFooter';
import ShopSignIn from '../components/ShopSignIn';
import { supabase } from '../lib/supabase';
import {
  useMemberSession, fetchMyShopOrders, formatEur, formatPts, CARRIER_NAMES, type MyShopOrder,
} from '../lib/shop';
import './Shop.css';

/**
 * /shop/orders: the signed-in member's Libo Essentials orders
 * (get_my_shop_orders: newest first, expired + cancelled left out).
 * Timeline Ordered -> Shipped -> Delivered, refunded state, Track parcel.
 */
export default function ShopOrders() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { session, ready } = useMemberSession();
  // Keyed by user so signing out or switching account never shows old orders.
  const [result, setResult] = useState<{ uid: string; orders: MyShopOrder[] | null; error: boolean } | null>(null);

  const userId = session?.user.id ?? null;
  useEffect(() => {
    if (!userId) return;
    let alive = true;
    fetchMyShopOrders()
      .then((o) => { if (alive) setResult({ uid: userId, orders: o, error: false }); })
      .catch(() => { if (alive) setResult({ uid: userId, orders: null, error: true }); });
    return () => { alive = false; };
  }, [userId]);
  const mine = result && result.uid === userId ? result : null;
  const orders = mine?.orders ?? null;
  const error = !!mine?.error;

  return (
    <>
      <SeoHead title={`${t('shop.orders.title')} | Libo`} description={t('shop.seo.description')} canonical="/shop/orders" />
      <SiteNav />
      <main id="main-content" className="shop-page">
        <nav className="shop-crumbs">
          <Link to="/shop" viewTransition>← {t('shop.product.back')}</Link>
        </nav>
        <h1 className="shop-pdp__title">{t('shop.orders.title')}</h1>

        {ready && !session && <ShopSignIn />}

        {session && (
          <p className="shop-signed">
            {t('shop.checkout.signedInAs', { email: session.user.email ?? '' })}
            <button type="button" className="shop-link" onClick={() => supabase.auth.signOut()}>{t('shop.checkout.signOut')}</button>
          </p>
        )}

        {error && <p className="shop-note">{t('shop.orders.loadError')}</p>}
        {orders && orders.length === 0 && (
          <p className="shop-note">{t('shop.orders.empty')} <Link to="/shop" viewTransition>{t('shop.checkout.continue')}</Link></p>
        )}

        {orders && orders.length > 0 && (
          <ul className="shop-orders">
            {orders.map((o) => <OrderCard key={o.id} order={o} lang={lang} />)}
          </ul>
        )}
      </main>
      <SiteFooter />
    </>
  );
}

function OrderCard({ order, lang }: { order: MyShopOrder; lang: string }) {
  const { t } = useTranslation();
  const fmtDate = (iso: string) => {
    try { return new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso)); }
    catch { return iso.slice(0, 10); }
  };
  const refunded = order.status === 'refunded';
  const shipped = !!order.shipped_at || order.status === 'shipped' || order.status === 'delivered';
  const delivered = !!order.delivered_at || order.status === 'delivered';
  const carrier = order.carrier ? (CARRIER_NAMES[order.carrier] || null) : null;

  const steps: { key: string; label: string; done: boolean; at: string | null }[] = [
    { key: 'ordered', label: t('shop.orders.ordered'), done: order.status !== 'pending_payment', at: order.created_at },
    { key: 'shipped', label: t('shop.orders.shipped'), done: shipped, at: order.shipped_at },
    { key: 'delivered', label: t('shop.orders.delivered'), done: delivered, at: order.delivered_at },
  ];

  const paidParts = [
    order.points_used > 0 ? t('shop.orders.paidPoints', { points: formatPts(order.points_used, lang) }) : null,
    order.card_cents > 0 ? t('shop.orders.paidCard', { eur: formatEur(order.card_cents, lang) }) : null,
  ].filter(Boolean).join(' + ');

  return (
    <li className="shop-order">
      <div className="shop-order__head">
        <div>
          <p className="shop-order__date">{fmtDate(order.created_at)}</p>
          <p className="shop-order__id">{t('shop.orders.number', { id: order.id.slice(0, 8).toUpperCase() })}</p>
        </div>
        <p className="shop-order__pay">
          <strong>{formatEur(order.total_cents, lang)}</strong>
          {paidParts && <><br />{paidParts}</>}
        </p>
      </div>

      <ul className="shop-lines">
        {order.lines.map((l, i) => (
          <li key={i} className="shop-line">
            <div className="shop-line__img">
              {l.image_url ? <img src={l.image_url} alt="" loading="lazy" /> : <div className="shop-card__ph" aria-hidden="true">LIBO</div>}
            </div>
            <div className="shop-line__info">
              <p className="shop-line__title">{l.title}</p>
              <p className="shop-line__meta">{[l.colour, l.size || t('shop.orders.oneSize')].filter(Boolean).join(' · ')}</p>
            </div>
            <p className="shop-line__price">{l.qty}×</p>
          </li>
        ))}
      </ul>

      {refunded ? (
        <p className="shop-order__refunded">{t('shop.orders.refunded')}</p>
      ) : order.status === 'pending_payment' ? (
        <p className="shop-order__refunded">{t('shop.orders.pendingPayment')}</p>
      ) : (
        <ol className="shop-timeline">
          {steps.map((s) => (
            <li key={s.key} className={s.done ? 'is-done' : ''}>
              {s.label}
              {s.done && s.at && <time dateTime={s.at}>{fmtDate(s.at)}</time>}
            </li>
          ))}
        </ol>
      )}

      {!refunded && (order.tracking_url || order.tracking) && (
        <div className="shop-order__foot">
          {order.tracking_url && (
            <a className="btn-primary" href={order.tracking_url} target="_blank" rel="noopener noreferrer">{t('shop.orders.track')}</a>
          )}
          {order.tracking && <span>{[carrier, order.tracking].filter(Boolean).join(' · ')}</span>}
        </div>
      )}
    </li>
  );
}
