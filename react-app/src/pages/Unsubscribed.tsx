import { useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import SiteNav from '../components/SiteNav';
import SiteFooter from '../components/SiteFooter';
import './AffiliateApply.css';

// /unsubscribed?s=ok|invalid|error — where the "Unsubscribe" link in Libo's
// rewards emails lands. The opt-out itself happens in the app repo's
// marketing_unsubscribe Edge Function, which then redirects here: Supabase
// shows HTML from its own functions domain as plain text, so the page has to
// live on the site. Unknown or missing s shows the ok copy, because the
// function only redirects here after it has run.
type State = 'ok' | 'invalid' | 'error';

export default function Unsubscribed() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const raw = params.get('s');
  const state: State = raw === 'invalid' || raw === 'error' ? raw : 'ok';

  useEffect(() => {
    const prevTitle = document.title;
    document.title = 'Libo';
    let meta = document.querySelector('meta[name="robots"]');
    const prevContent = meta?.getAttribute('content') ?? null;
    if (!meta) {
      meta = document.createElement('meta');
      meta.setAttribute('name', 'robots');
      document.head.appendChild(meta);
    }
    meta.setAttribute('content', 'noindex,nofollow');
    return () => {
      document.title = prevTitle;
      if (prevContent === null) meta?.remove();
      else meta?.setAttribute('content', prevContent);
    };
  }, []);

  const copy: Record<State, { headline: string; lines: string[] }> = {
    ok: {
      headline: t('unsubscribed.ok.headline', { defaultValue: "You're unsubscribed." }),
      lines: [
        t('unsubscribed.ok.line1', {
          defaultValue: "We won't send you emails about rewards and giveaways anymore.",
        }),
        t('unsubscribed.ok.line2', {
          defaultValue:
            "You'll still get emails about your account, like password resets and prizes you win. You can turn rewards emails back on in the app under Profile, Preferences.",
        }),
      ],
    },
    invalid: {
      headline: t('unsubscribed.invalid.headline', { defaultValue: 'This link is incomplete.' }),
      lines: [
        t('unsubscribed.invalid.line1', {
          defaultValue: 'It may have been cut off by your email app.',
        }),
        t('unsubscribed.invalid.line2', {
          defaultValue: "Reply to any Libo email and we'll remove you by hand.",
        }),
      ],
    },
    error: {
      headline: t('unsubscribed.error.headline', { defaultValue: 'Something went wrong.' }),
      lines: [
        t('unsubscribed.error.line1', {
          defaultValue: "We couldn't unsubscribe you just now. Please try the link again in a moment.",
        }),
        t('unsubscribed.error.line2', {
          defaultValue: "If it keeps happening, reply to any Libo email and we'll remove you by hand.",
        }),
      ],
    },
  };
  const c = copy[state];

  return (
    <div className="aa-page">
      <SiteNav />
      <section className="aa-hero" style={{ padding: '80px 32px 48px' }} role="status">
        {state === 'ok' && <div className="aa-sent-icon" aria-hidden>✓</div>}
        <h1 className="aa-headline font-display">{c.headline}</h1>
        {c.lines.map((line) => (
          <p className="aa-sub" key={line}>{line}</p>
        ))}
        <div style={{ marginTop: 24 }}>
          <Link to="/" className="aa-submit" style={{ textDecoration: 'none' }}>
            {t('unsubscribed.cta', { defaultValue: 'Back home' })}
          </Link>
        </div>
      </section>
      <SiteFooter />
    </div>
  );
}
