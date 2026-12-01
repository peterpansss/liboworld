import { useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { SeoHead } from '../components/SeoHead';
import SiteNav from '../components/SiteNav';
import SiteFooter from '../components/SiteFooter';
import {
  useShopCatalog, useCart, cart, imageFor, coloursOf, sizesOf, formatEur, formatPts,
  centsToPoints, POINTS_PER_EUR,
} from '../lib/shop';
import './Shop.css';

/**
 * /shop/:slug: one product, colour + size pickers, "member price" note.
 * ?colour=&size= preselects a variant (deep link from the app's
 * "Pay with card" button).
 */
export default function ShopProduct() {
  const { slug } = useParams();
  const [params] = useSearchParams();
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { catalog, error } = useShopCatalog();
  const cartLines = useCart();
  const bagCount = cartLines.reduce((n, l) => n + l.qty, 0);
  const product = catalog?.products.find((p) => p.slug === slug) ?? null;

  const colours = useMemo(() => (product ? coloursOf(product) : []), [product]);
  const sizes = useMemo(() => (product ? sizesOf(product) : []), [product]);
  const [colourPick, setColour] = useState<string | null>(params.get('colour'));
  const [sizePick, setSize] = useState<string | null>(params.get('size'));
  const [added, setAdded] = useState(false);

  const colour = colourPick && colours.includes(colourPick) ? colourPick : colours[0] ?? null;
  const size = sizePick && sizes.includes(sizePick) ? sizePick : null;
  const variant = product?.variants.find(
    (v) => v.colour === colour && (sizes.length === 0 ? true : v.size === size),
  ) ?? null;
  const inStock = (c: string, s: string | null) =>
    !!product?.variants.find((v) => v.colour === c && (s === null || v.size === s) && v.in_stock);

  const preview = product?.status === 'preview';
  const previewText = product?.preview_label || t('shop.preview.soon');

  const onAdd = () => {
    if (preview || !variant || !variant.in_stock) return;
    cart.add(variant.id, 1);
    setAdded(true);
  };

  return (
    <>
      <SeoHead
        title={product ? `${product.title} | Libo Essentials` : t('shop.seo.title')}
        description={t('shop.seo.description')}
        canonical={`/shop/${slug ?? ''}`}
      />
      <SiteNav />
      <main id="main-content" className="shop-page">
        <nav className="shop-crumbs">
          <Link to="/shop" viewTransition>← {t('shop.product.back')}</Link>
          <span className="shop-crumbs__right">
            <Link to="/shop/orders" viewTransition>{t('shop.orders.link')}</Link>
            {bagCount > 0 && <Link to="/shop/bag" viewTransition>{t('shop.bagCount', { count: bagCount })}</Link>}
          </span>
        </nav>

        {error && <p className="shop-note">{t('shop.loadError')}</p>}
        {catalog && !product && <p className="shop-note">{t('shop.product.notFound')}</p>}

        {product && (
          <article className="shop-pdp">
            <div className="shop-pdp__media">
              {imageFor(product, colour)
                ? <img src={imageFor(product, colour)!} alt={`${product.title}, ${colour ?? ''}`} />
                : <div className="shop-card__ph" aria-hidden="true">LIBO</div>}
            </div>

            <div className="shop-pdp__info">
              <h1 className="shop-pdp__title">{product.title}</h1>
              {product.price_cents !== null && (
                <p className="shop-pdp__price">
                  {formatEur(product.price_cents, lang)}
                  <span>{t('shop.orPoints', { points: formatPts(centsToPoints(product.price_cents), lang) })}</span>
                </p>
              )}
              {preview && <p className="shop-soon">{previewText}</p>}
              {product.description && <p className="shop-pdp__desc">{product.description}</p>}

              {colours.length > 0 && (
                <fieldset className="shop-picker">
                  <legend>{t('shop.product.colour')}: <strong>{colour}</strong></legend>
                  <div className="shop-chips">
                    {colours.map((c) => (
                      <button
                        key={c} type="button"
                        className={`shop-chip${c === colour ? ' is-on' : ''}${preview || inStock(c, null) ? '' : ' is-out'}`}
                        aria-pressed={c === colour}
                        onClick={() => { setColour(c); setAdded(false); }}
                      >{c}</button>
                    ))}
                  </div>
                </fieldset>
              )}

              {sizes.length > 0 && (
                <fieldset className="shop-picker">
                  <legend>{t('shop.product.size')}</legend>
                  <div className="shop-chips">
                    {sizes.map((s) => {
                      // Preview: sizes are information only, never "sold out".
                      const ok = preview || (colour ? inStock(colour, s) : false);
                      return (
                        <button
                          key={s} type="button" disabled={!ok}
                          className={`shop-chip${s === size ? ' is-on' : ''}${ok ? '' : ' is-out'}`}
                          aria-pressed={s === size}
                          onClick={() => { setSize(s); setAdded(false); }}
                        >{s}</button>
                      );
                    })}
                  </div>
                </fieldset>
              )}

              <div className="shop-pdp__cta">
                {preview ? (
                  <button type="button" className="btn-primary btn-primary--lg" disabled>{previewText}</button>
                ) : variant && !variant.in_stock ? (
                  <button type="button" className="btn-primary btn-primary--lg" disabled>{t('shop.soldOut')}</button>
                ) : sizes.length > 0 && !size ? (
                  <button type="button" className="btn-primary btn-primary--lg" disabled>{t('shop.product.pickSize')}</button>
                ) : (
                  <button type="button" className="btn-primary btn-primary--lg" onClick={onAdd} disabled={!variant}>
                    {t('shop.product.add')}
                  </button>
                )}
                {added && (
                  <p className="shop-added" role="status">
                    {t('shop.product.added')} · <Link to="/shop/bag" viewTransition>{t('shop.product.viewBag')}</Link>
                  </p>
                )}
              </div>

              <div className="shop-member">
                <p className="shop-member__label">{t('shop.product.memberPrice')}</p>
                <p>{t('shop.product.memberPriceNote', { points: formatPts(POINTS_PER_EUR, lang), eur: formatEur(100, lang) })}</p>
              </div>
            </div>
          </article>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
