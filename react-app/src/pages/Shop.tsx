import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { SeoHead } from '../components/SeoHead';
import SiteNav from '../components/SiteNav';
import SiteFooter from '../components/SiteFooter';
import {
  useShopCatalog, useCart, imageFor, coloursOf, formatEur, formatPts, centsToPoints,
  POINTS_PER_EUR, type ShopProduct,
} from '../lib/shop';
import './Shop.css';

/**
 * /shop: Libo Essentials (drop 1, Noah 1 Dec 2026).
 * Products come live from get_shop_catalog() (status preview or live; drafts
 * and archived never reach the page). Preview products show "Coming soon" or
 * their preview_label and can't be ordered; their price may be hidden.
 * Stock counts are never shown (14 Nov UI rule), only "Sold out".
 */
export default function Shop() {
  const { t, i18n } = useTranslation();
  const { catalog, error } = useShopCatalog();
  const cartLines = useCart();
  const bagCount = cartLines.reduce((n, l) => n + l.qty, 0);
  const lang = i18n.language;

  return (
    <>
      <SeoHead title={t('shop.seo.title')} description={t('shop.seo.description')} canonical="/shop" />
      <SiteNav />
      <main id="main-content" className="shop-page">
        <header className="shop-hero">
          <p className="shop-eyebrow">{t('shop.eyebrow')}</p>
          <h1 className="shop-h1">
            <span>{t('shop.title1')}</span>
            <span className="shop-h1--accent">{t('shop.title2')}</span>
          </h1>
          <p className="shop-lead">{t('shop.sub')}</p>
          <p className="shop-rate">{t('shop.rate', { points: formatPts(POINTS_PER_EUR, lang), eur: formatEur(100, lang) })}</p>
        </header>

        <nav className="shop-crumbs shop-crumbs--end">
          <Link to="/shop/orders" viewTransition>{t('shop.orders.link')}</Link>
        </nav>

        {bagCount > 0 && (
          <Link to="/shop/bag" className="shop-bag-fab" viewTransition>
            {t('shop.bagCount', { count: bagCount })}
          </Link>
        )}

        {error && <p className="shop-note">{t('shop.loadError')}</p>}

        {catalog && catalog.products.length === 0 && (
          <section className="shop-coming">
            <h2>{t('shop.comingSoon.title')}</h2>
            <p>{t('shop.comingSoon.sub')}</p>
          </section>
        )}

        {catalog && catalog.products.length > 0 && (
          <ul className="shop-grid">
            {catalog.products.map((p) => <ProductCard key={p.id} product={p} lang={lang} />)}
          </ul>
        )}
      </main>
      <SiteFooter />
    </>
  );
}

function ProductCard({ product, lang }: { product: ShopProduct; lang: string }) {
  const { t } = useTranslation();
  const img = imageFor(product);
  const colours = coloursOf(product);
  const preview = product.status === 'preview';
  const soldOut = !preview && product.variants.every((v) => !v.in_stock);
  return (
    <li className="shop-card">
      <Link to={`/shop/${product.slug}`} className="shop-card__link" viewTransition>
        <div className="shop-card__media">
          {img ? <img src={img} alt={product.title} loading="lazy" /> : <div className="shop-card__ph" aria-hidden="true">LIBO</div>}
          {soldOut && <span className="shop-badge">{t('shop.soldOut')}</span>}
          {preview && <span className="shop-badge shop-badge--soon">{product.preview_label || t('shop.preview.soon')}</span>}
        </div>
        <div className="shop-card__body">
          <h2 className="shop-card__title">{product.title}</h2>
          {product.price_cents !== null ? (
            <p className="shop-card__price">
              {formatEur(product.price_cents, lang)}
              <span>{t('shop.orPoints', { points: formatPts(centsToPoints(product.price_cents), lang) })}</span>
            </p>
          ) : (
            <p className="shop-card__price"><span>{product.preview_label || t('shop.preview.soon')}</span></p>
          )}
          {colours.length > 1 && (
            <p className="shop-card__colours">{colours.join(' · ')}</p>
          )}
        </div>
      </Link>
    </li>
  );
}
