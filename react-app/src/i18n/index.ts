import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

// The first five bundles are inlined into the main chunk — everything here
// ships to every visitor on first paint.
//
// Unreleased (Phase-2) copy must NOT live in them. `cashChallengeFunnel.*` was
// moved out to `./phase2/{lng}.json` and is dynamic-imported on demand by
// `./loadPhase2.ts`, because the route redirects away while `isPrelaunch()`
// yet its strings were still readable in the production bundle. Keep new Phase-2 namespaces there, not here.
import en from './locales/en.json';
import de from './locales/de.json';
import fr from './locales/fr.json';
import es from './locales/es.json';
import pt from './locales/pt.json';

/**
 * Every language the site knows about, in switcher order. Matches the mobile
 * app's languages minus Arabic (no RTL layout on the site yet).
 *
 * `html` is the value written to <html lang>. Chinese gets the script subtag
 * so browsers pick a Simplified Chinese system font for the generic
 * `sans-serif` fallback (Barlow Condensed and Inter have no CJK glyphs).
 *
 * Listing a language here does NOT make it selectable: it only shows up once
 * `./locales/<code>.json` exists (see AVAILABLE_LANGUAGES below).
 */
export const SUPPORTED_LANGUAGES = {
  en: { label: 'English', flag: '🇬🇧', code: 'EN', html: 'en' },
  de: { label: 'Deutsch', flag: '🇩🇪', code: 'DE', html: 'de' },
  fr: { label: 'Français', flag: '🇫🇷', code: 'FR', html: 'fr' },
  es: { label: 'Español', flag: '🇪🇸', code: 'ES', html: 'es' },
  pt: { label: 'Português', flag: '🇧🇷', code: 'PT', html: 'pt' },
  it: { label: 'Italiano', flag: '🇮🇹', code: 'IT', html: 'it' },
  nl: { label: 'Nederlands', flag: '🇳🇱', code: 'NL', html: 'nl' },
  pl: { label: 'Polski', flag: '🇵🇱', code: 'PL', html: 'pl' },
  tr: { label: 'Türkçe', flag: '🇹🇷', code: 'TR', html: 'tr' },
  ru: { label: 'Русский', flag: '🇷🇺', code: 'RU', html: 'ru' },
  id: { label: 'Bahasa Indonesia', flag: '🇮🇩', code: 'ID', html: 'id' },
  hi: { label: 'हिन्दी', flag: '🇮🇳', code: 'HI', html: 'hi' },
  zh: { label: '简体中文', flag: '🇨🇳', code: 'ZH', html: 'zh-Hans' },
  ja: { label: '日本語', flag: '🇯🇵', code: 'JA', html: 'ja' },
  ko: { label: '한국어', flag: '🇰🇷', code: 'KO', html: 'ko' },
} as const;

export type LanguageCode = keyof typeof SUPPORTED_LANGUAGES;

type Bundle = Record<string, unknown>;

const EAGER: Partial<Record<LanguageCode, Bundle>> = { en, de, fr, es, pt };

/**
 * The newer languages are NOT inlined: at ~150 KB each, ten more bundles in
 * the main chunk would roughly triple what every visitor downloads. They are
 * code-split, one chunk per language, and fetched only when that language is
 * picked (or restored from localStorage on load).
 *
 * The glob is resolved at build time, so a locale file that doesn't exist yet
 * simply isn't in the map: the build still passes and the language stays out
 * of the switcher until its file is dropped into ./locales/.
 */
const LAZY_FILES = import.meta.glob<Bundle>(
  ['./locales/*.json', '!./locales/{en,de,fr,es,pt}.json'],
  { import: 'default' },
);

const LAZY: Partial<Record<LanguageCode, () => Promise<Bundle>>> = {};
for (const [path, load] of Object.entries(LAZY_FILES)) {
  const code = path.slice('./locales/'.length, -'.json'.length);
  if (code in SUPPORTED_LANGUAGES) LAZY[code as LanguageCode] = load;
}

/** Languages that actually have a locale file, in switcher order. */
export const AVAILABLE_LANGUAGES: readonly LanguageCode[] = (
  Object.keys(SUPPORTED_LANGUAGES) as LanguageCode[]
).filter((code) => code in EAGER || code in LAZY);

export const isAvailableLanguage = (code: string | null | undefined): code is LanguageCode =>
  !!code && (AVAILABLE_LANGUAGES as readonly string[]).includes(code);

/** `de-CH` -> `de`; anything without a locale file -> `en`. */
export const normalizeLanguage = (lng: string | null | undefined): LanguageCode => {
  const base = (lng || 'en').split('-')[0].toLowerCase();
  return isAvailableLanguage(base) ? base : 'en';
};

// Restore the visitor's saved language choice (set by LanguageSwitcher).
// Falls back to 'en' when nothing valid is stored or storage is unavailable.
const readStoredLanguage = (): LanguageCode => {
  try {
    const stored = localStorage.getItem('libo-lang');
    if (isAvailableLanguage(stored)) return stored;
  } catch { /* SSR / private mode */ }
  return 'en';
};

const initialLanguage = readStoredLanguage();

// Surface missing translations during development so future drift is obvious.
// In production we stay silent and rely on fallbackLng: 'en'.
const isDev = (() => {
  try {
    return Boolean(import.meta.env?.DEV);
  } catch {
    return false;
  }
})();

const resources: Record<string, { translation: Bundle }> = {};
for (const [code, bundle] of Object.entries(EAGER)) resources[code] = { translation: bundle };

i18n
  .use(initReactI18next)
  .init({
    resources,
    lng: initialLanguage,
    fallbackLng: 'en',
    supportedLngs: [...AVAILABLE_LANGUAGES],
    interpolation: { escapeValue: false },
    // 'added' re-renders translated components when a lazy bundle lands.
    react: { useSuspense: false, bindI18nStore: 'added' },
    saveMissing: isDev,
    missingKeyHandler: (lngs, _ns, key) => {
      if (!isDev) return;
      console.warn('i18n missing key:', lngs.join(','), key);
    },
  });

const inflight = new Map<LanguageCode, Promise<void>>();

/**
 * Make sure the main bundle for `lng` is merged into i18next. Instant for the
 * five inlined languages. Never rejects: a failed chunk fetch leaves the
 * language on the English fallback rather than breaking the page.
 */
export function loadLanguage(lng: string | null | undefined): Promise<void> {
  const code = normalizeLanguage(lng);
  const load = LAZY[code];
  if (!load || i18n.hasResourceBundle(code, 'translation')) return Promise.resolve();
  const existing = inflight.get(code);
  if (existing) return existing;
  const promise = load()
    .then((bundle) => {
      i18n.addResourceBundle(code, 'translation', bundle, true, true);
      // resolvedLanguage was computed while the bundle was still missing
      // (so it pointed at 'en'); re-running changeLanguage refreshes it.
      if (normalizeLanguage(i18n.language) === code) void i18n.changeLanguage(i18n.language);
    })
    .catch(() => { /* stay on the English fallback */ })
    .finally(() => inflight.delete(code));
  inflight.set(code, promise);
  return promise;
}

/** Load the bundle first, then switch, so the page never flashes English. */
export async function changeSiteLanguage(lng: LanguageCode): Promise<void> {
  await loadLanguage(lng);
  await i18n.changeLanguage(lng);
}

/** Resolves once the restored language's bundle is in (or failed). */
export const i18nReady: Promise<void> = loadLanguage(initialLanguage);

const applyHtmlLang = (lng: string) => {
  document.documentElement.lang = SUPPORTED_LANGUAGES[normalizeLanguage(lng)].html;
};

applyHtmlLang(i18n.language);
i18n.on('languageChanged', (lng) => {
  applyHtmlLang(lng);
  // Covers callers that switch with i18n.changeLanguage directly.
  void loadLanguage(lng);
});

export default i18n;
