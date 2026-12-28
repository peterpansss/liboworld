// Pure helpers for the admin member page "Training plans" section.
// Kept out of the component so they can be unit tested without Supabase.

import type { AdminPlanItem } from './adminApi';

export type PlanOrigin = 'onboarding' | 'generator' | 'manual' | 'imported' | 'other' | 'unknown';

/**
 * plans.source -> origin. NULL, missing column (older databases) or a value
 * we do not know all read as "unknown": never guess how a plan was made.
 */
export function planOrigin(source: string | null | undefined): PlanOrigin {
  const v = (source ?? '').trim().toLowerCase();
  if (v === 'onboarding' || v === 'generator' || v === 'manual' || v === 'imported' || v === 'other') return v;
  return 'unknown';
}

export const PLAN_ORIGIN_LABEL: Record<PlanOrigin, string> = {
  onboarding: 'Onboarding',
  generator: 'Generator',
  manual: 'Built by hand',
  imported: 'Imported',
  other: 'Other',
  unknown: 'Unknown',
};

export const PLAN_ORIGIN_HINT: Record<PlanOrigin, string> = {
  onboarding: 'Made for them by the plan step in onboarding.',
  generator: 'Made with the plan generator in the app.',
  manual: 'They picked the exercises themselves.',
  imported: 'Brought in from another app.',
  other: 'Recorded as another way.',
  unknown: 'Not recorded. Plans made before the app started saving this show as unknown.',
};

/** "gym_bench_press" -> "Gym bench press": last resort when no exercise row matches. */
export function prettifyExerciseKey(key: string): string {
  const s = key.replace(/[_-]+/g, ' ').trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : key;
}

/**
 * Exercise name lookup keyed by slug first, then id. Plan items carry the
 * mobile bundled exercises.json id, which is the slug; Supabase ids are
 * gym_* / home_* codes, so joining on id alone silently misses rows.
 */
export function buildExerciseNameLookup(
  rows: { id: string; slug: string | null | undefined; name: string }[],
): (key: string) => string {
  const bySlug = new Map<string, string>();
  const byId = new Map<string, string>();
  for (const r of rows) {
    if (r.slug) bySlug.set(r.slug, r.name);
    byId.set(r.id, r.name);
  }
  return (key: string) => bySlug.get(key) ?? byId.get(key) ?? prettifyExerciseKey(key);
}

/** "3 x 10", "3 x 30s", "3 x ?" plus rest when known. */
export function formatPlanDose(item: Pick<AdminPlanItem, 'sets' | 'reps' | 'reps_unit' | 'rest_seconds'>): string {
  const sets = item.sets ?? '?';
  const reps = item.reps == null ? '?' : item.reps_unit === 'sec' ? `${item.reps}s` : String(item.reps);
  const rest = item.rest_seconds ? ` · ${item.rest_seconds}s rest` : '';
  return `${sets} x ${reps}${rest}`;
}

export const PHASE_LABEL: Record<string, string> = {
  warmup: 'Warm-up',
  main: 'Main',
  cooldown: 'Cool-down',
};

/** "push_pull_legs" -> "Push pull legs"; null -> null. */
export function humanize(v: string | null | undefined): string | null {
  const s = (v ?? '').trim();
  if (!s) return null;
  const t = s.replace(/[_-]+/g, ' ');
  return t.charAt(0).toUpperCase() + t.slice(1);
}
