import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import SiteNav from '../components/SiteNav';
import SiteFooter from '../components/SiteFooter';
import StoreBadges from '../components/StoreBadges';
import { confirmOffer } from '../lib/emailOffer';
import { storeUrlWithSource } from '../utils/storeRedirect';
import '../components/offer/HalfPrice.css';

// /offer?t=<token>: where the button in the half-price email lands. Opening it
// confirms the address, then says how to get the offer. There is no code to
// type: the offer card waits on the app's Libo tab for every free member.
const CT = 'half_price';

type State = 'loading' | 'ok' | 'bad' | 'error';

export default function Offer() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const token = params.get('t') ?? '';
  const [state, setState] = useState<State>(token ? 'loading' : 'bad');
  const asked = useRef('');

  const confirm = useCallback(async () => {
    setState('loading');
    const r = await confirmOffer(token);
    setState(r === 'ok' ? 'ok' : r === 'invalid_token' ? 'bad' : 'error');
  }, [token]);

  useEffect(() => {
    if (!token || asked.current === token) return;
    asked.current = token;
    void confirm();
  }, [token, confirm]);

  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex,nofollow';
    document.head.appendChild(meta);
    return () => meta.remove();
  }, []);

  return (
    <>
      <SiteNav />
      <main className="hpp" aria-live="polite">
        {state === 'loading' && <h1 className="hp-title">{t('halfPrice.page.loading')}</h1>}
        {state === 'ok' && (
          <>
            <p className="hp-eyebrow">{t('halfPrice.page.okEyebrow')}</p>
            <h1 className="hp-title">{t('halfPrice.page.okTitle')}</h1>
            <ol className="hpp-steps">
              <li>{t('halfPrice.page.step1')}</li>
              <li>{t('halfPrice.page.step2')}</li>
              <li>{t('halfPrice.page.step3')}</li>
            </ol>
            <div className="hpp-get">
              <figure className="hpp-qr">
                <img src="/qr/get-app-half-price.svg" alt={t('halfPrice.page.qr')} width={132} height={132} />
                <figcaption className="hp-fine">{t('halfPrice.page.qr')}</figcaption>
              </figure>
              <StoreBadges iosHref={storeUrlWithSource('ios', CT, 'web')} androidHref={storeUrlWithSource('android', CT, 'web')} />
            </div>
            <p className="hp-price">{t('halfPrice.price')}</p>
          </>
        )}
        {state === 'bad' && (
          <>
            <h1 className="hp-title">{t('halfPrice.page.badTitle')}</h1>
            <p className="hp-text">{t('halfPrice.page.badBody')}</p>
            <a className="hp-cta" href="/?popup=offer">{t('halfPrice.page.again')} <span aria-hidden="true">→</span></a>
          </>
        )}
        {state === 'error' && (
          <>
            <h1 className="hp-title">{t('halfPrice.page.errTitle')}</h1>
            <p className="hp-text">{t('halfPrice.page.errBody')}</p>
            <button type="button" className="hp-cta" onClick={() => void confirm()}>{t('halfPrice.page.retry')}</button>
          </>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
