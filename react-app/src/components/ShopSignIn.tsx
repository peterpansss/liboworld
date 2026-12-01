import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { sendSignInCode, verifySignInCode } from '../lib/shop';

/** Email-code sign-in for the shop (bag + My orders). Existing members only. */
export default function ShopSignIn() {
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
