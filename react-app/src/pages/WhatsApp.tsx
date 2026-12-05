import { useTranslation } from 'react-i18next';
import SiteNav from '../components/SiteNav';
import SiteFooter from '../components/SiteFooter';
import StoreBadges from '../components/StoreBadges';
import WhatsAppMark from '../components/WhatsAppMark';
import { WHATSAPP_CHANNEL_URL } from '../config/social';
import './WhatsApp.css';

declare global {
  interface Window { gtag?: (...args: unknown[]) => void }
}

/**
 * /whatsapp: the TikTok bio link (?utm_source=tiktok&utm_medium=bio&utm_campaign=whatsapp).
 * TikTok allows one website, so this page carries both doors: the WhatsApp
 * Channel and the app. Modelled on how 6PM routes its TikTok bio through its
 * own site. TikTok's in-app browser sometimes will not hand a link to
 * WhatsApp, hence the small "open in browser" hint instead of a blocking wall.
 */
export default function WhatsAppPage() {
  const { t } = useTranslation();

  const onJoin = () => {
    if (typeof window !== 'undefined' && typeof window.gtag === 'function') {
      window.gtag('event', 'whatsapp_channel_join_click', { location: 'whatsapp_page' });
    }
  };

  const reasons = [
    t('whatsappPage.reason1', { defaultValue: 'New cash challenges, before anyone else' }),
    t('whatsappPage.reason2', { defaultValue: 'Giveaways and reward drops' }),
    t('whatsappPage.reason3', { defaultValue: 'Short updates, no spam, leave anytime' }),
  ];

  return (
    <div className="wa-page">
      <SiteNav />
      <section className="wa-hero">
        <p className="wa-eyebrow">{t('whatsappPage.eyebrow', { defaultValue: 'WhatsApp Channel' })}</p>
        <h1 className="wa-headline font-display">
          {t('whatsappPage.headline', { defaultValue: 'Join the Libo channel' })}
        </h1>
        <ul className="wa-reasons">
          {reasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>

        {WHATSAPP_CHANNEL_URL ? (
          <>
            <a
              className="wa-join"
              href={WHATSAPP_CHANNEL_URL}
              target="_blank"
              rel="noopener noreferrer"
              onClick={onJoin}
            >
              <WhatsAppMark size={22} />
              {t('whatsappPage.cta', { defaultValue: 'Join on WhatsApp' })}
            </a>
            <p className="wa-hint">
              {t('whatsappPage.hint', {
                defaultValue: 'Button not opening? Tap ⋯ at the top and choose "Open in browser".',
              })}
            </p>
          </>
        ) : (
          <p className="wa-hint">{t('whatsappPage.soon', { defaultValue: 'The channel opens soon.' })}</p>
        )}

        <div className="wa-app">
          <p className="wa-app-title">{t('whatsappPage.appTitle', { defaultValue: 'Or start training and earning now' })}</p>
          <StoreBadges height={44} className="wa-badges" />
        </div>
      </section>
      <SiteFooter />
    </div>
  );
}
