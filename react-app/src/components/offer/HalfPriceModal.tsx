import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Mail } from 'lucide-react';
import { trackLead } from '../../lib/consent';
import { requestOffer } from '../../lib/emailOffer';
import './HalfPrice.css';

// "Before you go: train and earn for half the price" (50% off for 3 months) for an email address (Noah, 20 Dec
// 2026). The address only joins the list once the link in the email is tapped
// (pages/Offer.tsx), so the sentence under the button and the email carry the
// same consent. The renewal price stays next to the button on purpose.

type Props = { open: boolean; onClose: () => void };

export default function HalfPriceModal({ open, onClose }: Props) {
  const { t, i18n } = useTranslation();
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [email, setEmail] = useState('');
  const [website, setWebsite] = useState('');
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    const prevFocus = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { onClose(); return; }
      if (e.key !== 'Tab') return;
      const items = dialogRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not([tabindex="-1"])');
      if (!items?.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
      prevFocus?.focus?.();
    };
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (status === 'sending') return;
    setError('');
    setStatus('sending');
    const result = await requestOffer(email.trim(), i18n.language, website);
    if (result === 'ok') {
      setStatus('sent');
      trackLead();
      return;
    }
    setStatus('idle');
    setError(t(result === 'invalid_email' ? 'halfPrice.errEmail' : result === 'too_many' ? 'halfPrice.errLimited' : 'halfPrice.errServer'));
  };

  return createPortal(
    <div className="hp-scrim" onClick={onClose} role="presentation">
      <div ref={dialogRef} className="hp" role="dialog" aria-modal="true" aria-labelledby="hp-title" onClick={(e) => e.stopPropagation()}>
        <button ref={closeRef} type="button" className="hp-close" onClick={onClose} aria-label={t('halfPrice.close')}>
          <span aria-hidden="true">×</span>
        </button>
        <div className="hp-photo">
          <img src="/offer/half-price-barcelona-v1.webp" alt={t('halfPrice.photoAlt')} width={900} height={1600} />
          <p className="hp-badge" aria-hidden="true">
            <span>{t('halfPrice.badgeTop')}</span>
            <small>{t('halfPrice.badgeBottom')}</small>
          </p>
        </div>
        {status === 'sent' ? (
          <div className="hp-body" role="status">
            <h2 id="hp-title" className="hp-title">{t('halfPrice.sentTitle')}</h2>
            <p className="hp-text">{t('halfPrice.sentBody', { email: email.trim(), interpolation: { escapeValue: false } })}</p>
            <p className="hp-fine">{t('halfPrice.sentHint')}</p>
          </div>
        ) : (
          <form className="hp-body" onSubmit={submit} noValidate>
            <p className="hp-eyebrow">{t('halfPrice.eyebrow')}</p>
            <h2 id="hp-title" className="hp-title">
              {t('halfPrice.title1')} <em>{t('halfPrice.titleHot')}</em>
            </h2>
            <p className="hp-text">{t('halfPrice.body')}</p>
            <ul className="hp-perks">
              <li>{t('halfPrice.perk1')}</li>
              {/* A cash amount always carries its condition and the rules. */}
              <li>{t('halfPrice.perk2')}. <Link to="/rules" onClick={onClose}>{t('halfPrice.rules')}</Link></li>
              <li>{t('halfPrice.perk3')}</li>
            </ul>
            <label className="hp-label" htmlFor="hp-email">{t('halfPrice.label')}</label>
            <div className="hp-field">
              <Mail size={20} aria-hidden="true" />
              <input
                id="hp-email" type="email" name="email" autoComplete="email" inputMode="email"
                placeholder={t('halfPrice.placeholder')} value={email} onChange={(e) => setEmail(e.target.value)}
                aria-invalid={!!error} aria-describedby={error ? 'hp-error' : undefined}
              />
            </div>
            {/* Trap for bots: people never see or reach it. */}
            <input className="hp-trap" type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" value={website} onChange={(e) => setWebsite(e.target.value)} />
            {error && <p id="hp-error" className="hp-error" role="alert">{error}</p>}
            <button type="submit" className="hp-cta" disabled={status === 'sending'}>
              <span>{t(status === 'sending' ? 'halfPrice.sending' : 'halfPrice.cta')}</span>
              <span aria-hidden="true">→</span>
            </button>
            <p className="hp-price">{t('halfPrice.price')}</p>
            <p className="hp-fine">
              {t('halfPrice.consent')} <Link to="/privacy" onClick={onClose}>{t('halfPrice.privacy')}</Link>
            </p>
          </form>
        )}
      </div>
    </div>,
    document.body,
  );
}
