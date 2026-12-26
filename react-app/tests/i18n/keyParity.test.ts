/**
 * Locale key parity test.
 *
 * Asserts that every non-en locale exposes the same set of translation keys
 * as en.json. The `fallbackLng: 'en'` config in `src/i18n/index.ts` will hide
 * missing keys behind English text at runtime, so this test exists to make
 * future drift fail CI instead of silently degrading the UX for non-English
 * visitors mid-page.
 *
 * Also verifies that interpolation tokens ({{count}}, {tier}, etc.) and
 * inline HTML tags (<strong>, <em>, ...) are preserved across translations.
 */
import { describe, it, expect } from 'vitest';
import en from '../../src/i18n/locales/en.json';
import p2en from '../../src/i18n/phase2/en.json';

type Json = string | number | boolean | null | Json[] | { [k: string]: Json };

/**
 * Every locale file on disk, discovered rather than listed, so a newly
 * dropped-in `locales/<lang>.json` is checked without touching this file.
 */
const codeOf = (path: string) => path.slice(path.lastIndexOf('/') + 1, -'.json'.length);
const discover = (files: Record<string, Json>) =>
  Object.entries(files)
    .map(([path, data]) => [codeOf(path), data] as const)
    .filter(([code]) => code !== 'en')
    .sort(([a], [b]) => a.localeCompare(b));

const MAIN_LOCALES = discover(
  import.meta.glob<Json>('../../src/i18n/locales/*.json', { eager: true, import: 'default' }),
);
const PHASE2_LOCALES = discover(
  import.meta.glob<Json>('../../src/i18n/phase2/*.json', { eager: true, import: 'default' }),
);

/**
 * Walks a nested locale object and returns a flat map of dotted-path keys
 * to their leaf string values. Arrays are indexed (e.g. `inclusions.entry[0]`)
 * so missing array entries are caught too.
 */
function flatten(obj: Json, prefix = '', out: Record<string, string> = {}): Record<string, string> {
  if (obj === null || typeof obj !== 'object') {
    if (typeof obj === 'string') out[prefix] = obj;
    return out;
  }
  if (Array.isArray(obj)) {
    obj.forEach((v, i) => flatten(v, `${prefix}[${i}]`, out));
    return out;
  }
  for (const k of Object.keys(obj)) {
    const next = prefix ? `${prefix}.${k}` : k;
    flatten((obj as Record<string, Json>)[k], next, out);
  }
  return out;
}

/**
 * i18next plural suffixes (CLDR categories). English only has _one/_other,
 * but Russian and Polish need _few/_many and Chinese, Japanese, Korean and
 * Indonesian only _other. Keys are compared by their base name, so
 * `days_one + days_other` in en matches `days_one/_few/_many/_other` in ru
 * and a lone `days_other` in zh.
 */
const PLURAL_SUFFIX = /_(zero|one|two|few|many|other)$/;
const baseKey = (k: string) => k.replace(PLURAL_SUFFIX, '');

/** Group flat keys by plural base: base -> every string under it. */
function byBase(flat: Record<string, string>): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const [k, v] of Object.entries(flat)) {
    const b = baseKey(k);
    out.set(b, [...(out.get(b) ?? []), v]);
  }
  return out;
}

/**
 * Namespaces that are deliberately English-only. Their keys are expected to be
 * absent from every non-en locale and are served in English via
 * `fallbackLng: 'en'`.
 *
 * `relaunchFounder` — the /founder page is founder-voice copy written in
 * Noah's own register (2026-07-28). Translating it flattens the voice and
 * creates revision debt every time the story changes, so it ships in English
 * for all languages by design. Do NOT "fix" this by adding translations.
 */
const EN_ONLY_NAMESPACES = ['relaunchFounder'];

const isEnOnly = (key: string) =>
  EN_ONLY_NAMESPACES.some((ns) => key === ns || key.startsWith(`${ns}.`));

/**
 * Legal and consent wording (checkbox agreements, marketing-email consent,
 * giveaway fine print, trademark notice). These stay in English for the ten
 * languages added in Dec 2026 until Noah decides on translated legal text.
 * The legal pages themselves (Terms, Privacy, rules) are components, not
 * locale keys, and are English-only anyway.
 *
 * de/fr/es/pt predate that rule and still carry translations of these keys;
 * every newer locale must leave them out so English shows.
 */
const ENGLISH_ONLY_LEGAL_KEYS = [
  'shop.checkout.termsPrefix',
  'shop.checkout.termsLink',
  'shop.checkout.termsSuffix',
  'earlyAccess.modal.legalNote',
  'earlyAccess.modal.consentLabel',
  'earlyAccess.modal.consentLinkLabel',
  'earlyAccess.modal.consentRequired',
  'affiliateApply.agree',
  'affiliateApply.errTerms',
  'affiliateApply.termsTitle',
  'affiliateApply.termsSubtitle',
  'halfPrice.consent',
  'onboarding.email.privacyNote',
  'earnPages.giveaway.entries.fine',
  'earnPages.giveaway.trademark',
];
const LEGACY_LEGAL_TRANSLATIONS = ['de', 'fr', 'es', 'pt'];

/**
 * Runs the full parity suite for one family of locale files: key-set equality
 * against the English reference, plus interpolation-token and HTML-tag checks.
 *
 * Shared so the lazily-loaded Phase-2 bundles (`src/i18n/phase2/*.json`) are
 * held to exactly the same standard as the main bundles. They are merged into
 * the same 'translation' namespace at runtime, so drift there breaks the
 * /cash-challenge page in precisely the same way.
 */
function describeParity(
  label: string,
  enData: Json,
  locales: ReadonlyArray<readonly [string, Json]>,
  reference: string,
  legalKeys: readonly string[] = [],
) {
  const enBases = byBase(flatten(enData));
  const required = [...enBases.keys()].filter((k) => !isEnOnly(k));

  describe(label, () => {
    it('has a non-empty English reference set', () => {
      expect(required.length).toBeGreaterThan(0);
    });

    for (const [code, data] of locales) {
      describe(code, () => {
        const flat = flatten(data);
        const bases = byBase(flat);
        const legacy = LEGACY_LEGAL_TRANSLATIONS.includes(code);
        const optional = new Set(legalKeys);

        it(`has the same set of keys as ${reference}`, () => {
          const missing = required.filter((k) => !bases.has(k) && !optional.has(k));
          const extra = [...bases.keys()].filter((k) => !enBases.has(k));
          expect({ missing, extra }, `${code} drift vs ${reference}`).toEqual({
            missing: [],
            extra: [],
          });
        });

        it('has an _other form for every plural key', () => {
          const plurals = Object.keys(flat).filter((k) => PLURAL_SUFFIX.test(k));
          const lacking = [...new Set(plurals.map(baseKey))].filter(
            (b) => !(`${b}_other` in flat),
          );
          expect(lacking, `${code} plural keys without _other`).toEqual([]);
        });

        if (!legacy && legalKeys.length > 0) {
          it('leaves the legal and consent keys to the English fallback', () => {
            const translated = legalKeys.filter((k) => bases.has(k));
            expect(translated, `${code} must not translate legal keys`).toEqual([]);
          });
        }

        it('preserves every {{interpolation}} and {single-brace} token', () => {
          // Match either {{double}} or {single} braces - both are valid i18next styles.
          // Compared as a set per plural base: a zh `_other` form carries the
          // same tokens as the en `_one` + `_other` pair together.
          const tokenRe = /(\{\{[^}]+\}\}|\{[^{}]+\})/g;
          const tokens = (vals: string[]) =>
            [...new Set(vals.flatMap((v) => v.match(tokenRe) ?? []))].sort();
          const offenders: string[] = [];
          for (const k of required) {
            const actual = bases.get(k);
            if (!actual) continue;
            const want = tokens(enBases.get(k)!);
            const got = tokens(actual);
            if (JSON.stringify(want) !== JSON.stringify(got)) {
              offenders.push(`${k}: expected ${JSON.stringify(want)} got ${JSON.stringify(got)}`);
            }
          }
          expect(offenders, `${code} interpolation tokens`).toEqual([]);
        });

        it('preserves the count of inline HTML tags', () => {
          const tagRe = /<[^>]+>/g;
          const count = (v: string) => (v.match(tagRe) ?? []).length;
          const offenders: string[] = [];
          for (const k of required) {
            const actual = bases.get(k);
            if (!actual) continue;
            const want = count(enBases.get(k)![0]);
            const bad = actual.filter((v) => count(v) !== want);
            if (bad.length) offenders.push(`${k}: expected ${want} tag(s)`);
          }
          expect(offenders, `${code} HTML tag counts`).toEqual([]);
        });

        if (!legacy) {
          it('uses no em dashes', () => {
            const dashed = Object.entries(flat)
              .filter(([, v]) => v.includes('\u2014'))
              .map(([k]) => k);
            expect(dashed, `${code} em dashes`).toEqual([]);
          });
        }
      });
    }
  });
}

describe('locale discovery', () => {
  it('finds the five original locales', () => {
    const codes = MAIN_LOCALES.map(([c]) => c);
    for (const c of ['de', 'fr', 'es', 'pt']) expect(codes).toContain(c);
  });

  it('has a phase2 bundle for every main locale', () => {
    const p2 = new Set(PHASE2_LOCALES.map(([c]) => c));
    const lacking = MAIN_LOCALES.map(([c]) => c).filter((c) => !p2.has(c));
    expect(lacking).toEqual([]);
  });
});

describeParity(
  'i18n key parity',
  en as Json,
  MAIN_LOCALES,
  'en.json',
  ENGLISH_ONLY_LEGAL_KEYS,
);

describeParity(
  'i18n key parity (phase2 lazy bundles)',
  p2en as Json,
  PHASE2_LOCALES,
  'phase2/en.json',
);

/**
 * The whole point of the phase2 split: this unreleased copy must not be
 * reachable from the bundles that `src/i18n/index.ts` imports statically,
 * because those are inlined into the main chunk every visitor downloads.
 * If someone moves a namespace back, this fails before it ships.
 */
describe('phase2 namespace separation', () => {
  const PHASE2_NAMESPACES = ['cashChallengeFunnel'];
  const MAIN: Array<readonly [string, Json]> = [['en', en as Json], ...MAIN_LOCALES];

  for (const [code, data] of MAIN) {
    it(`${code}.json contains no Phase-2 namespace`, () => {
      const present = PHASE2_NAMESPACES.filter(
        (ns) => ns in (data as Record<string, Json>),
      );
      expect(present, `${code}.json must not ship Phase-2 copy`).toEqual([]);
    });
  }

  it('phase2/en.json holds exactly the Phase-2 namespaces', () => {
    expect(Object.keys(p2en as Record<string, Json>).sort())
      .toEqual([...PHASE2_NAMESPACES].sort());
  });

  /**
   * `relaunchPricing.plans` was dead copy (Pricing.tsx builds its plan array
   * from `membershipV2.*`) that still advertised giveaway perks. Deleted
   * 2026-08-27 — this guards against it being reintroduced.
   */
  it('relaunchPricing.plans stays deleted in every locale', () => {
    for (const [code, data] of MAIN) {
      const rp = (data as Record<string, Json>).relaunchPricing as
        | Record<string, Json>
        | undefined;
      expect(rp, `${code}.json relaunchPricing`).toBeTruthy();
      expect(rp && 'plans' in rp, `${code}.json relaunchPricing.plans`).toBe(false);
    }
  });
});
