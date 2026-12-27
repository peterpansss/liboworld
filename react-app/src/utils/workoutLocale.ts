import type { WorkoutNameTranslations } from '../data/exercises';
import { nameTranslationLang } from './exerciseLocale';

/**
 * Display name for a workout in the given i18n language, English fallback.
 * Mirrors `localizedWorkoutName` in libo-app-v2/src/utils/workoutLocale.ts.
 * Print-only: search keys, URLs and exercise joins keep the English `name`.
 *
 * Kept out of data/exercises.ts so pages that mock that module still get the
 * real resolver.
 */
export function localizedWorkoutName(
  w: { name: string } & WorkoutNameTranslations,
  lang: string,
): string {
  const code = nameTranslationLang(lang);
  if (code) {
    const v = w[`name_${code}`];
    if (typeof v === 'string' && v.length > 0) return v;
  }
  return w.name;
}
