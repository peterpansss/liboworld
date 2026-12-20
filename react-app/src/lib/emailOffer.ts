// Client side of the half-price popup: libo-app-v2/supabase/functions/email_offer.
const FN_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/email_offer`;
const ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

/** The exact consent sentence shown in the popup. Bump it when halfPrice.consent changes. */
export const OFFER_CONSENT_VERSION = '2026-12-20-web-v1';

export type OfferResult = 'ok' | 'invalid_email' | 'invalid_token' | 'too_many' | 'error';

async function call(body: Record<string, string>): Promise<OfferResult> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 15_000);
  try {
    const res = await fetch(FN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: ANON_KEY },
      body: JSON.stringify(body),
      signal: abort.signal,
    });
    const data = (await res.json()) as { ok?: boolean; error?: string };
    if (res.ok && data.ok) return 'ok';
    const e = data.error;
    return e === 'invalid_email' || e === 'invalid_token' || e === 'too_many' ? e : 'error';
  } catch {
    return 'error';
  } finally {
    clearTimeout(timer);
  }
}

export const requestOffer = (email: string, locale: string, website: string): Promise<OfferResult> =>
  call({ action: 'request', email, locale: locale.slice(0, 2), consentVersion: OFFER_CONSENT_VERSION, website });

export const confirmOffer = (token: string): Promise<OfferResult> => call({ action: 'confirm', token });
