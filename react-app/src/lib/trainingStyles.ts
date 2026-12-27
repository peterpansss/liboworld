/**
 * "What do you like to train?" (app onboarding step, Dec 2026).
 *
 * profiles.training_styles is a text[] of up to 3 style ids. NULL means the
 * member was never asked (older account); an empty array means they chose
 * "Show me everything". Pure helpers only, so they are easy to test.
 */

export const TRAINING_STYLE_IDS = [
  'strength',
  'bodyweight',
  'hiit_cardio',
  'core',
  'glutes_legs',
  'upper_body',
  'mobility',
] as const;

export type TrainingStyleId = (typeof TRAINING_STYLE_IDS)[number];

const LABELS: Record<TrainingStyleId, string> = {
  strength: 'Strength (gym)',
  bodyweight: 'Bodyweight',
  hiit_cardio: 'HIIT and cardio',
  core: 'Core and abs',
  glutes_legs: 'Glutes and legs',
  upper_body: 'Upper body',
  mobility: 'Mobility and stretching',
};

/** Display label for a style id. Unknown ids pass through unchanged. */
export function trainingStyleLabel(id: string): string {
  return (LABELS as Record<string, string>)[id] ?? id;
}

/** One member's picks in words: "Not asked yet", "Show me everything" or "Core and abs, Upper body". */
export function formatTrainingStyles(styles: string[] | null | undefined): string {
  if (styles == null) return 'Not asked yet';
  if (styles.length === 0) return 'Show me everything';
  return styles.map(trainingStyleLabel).join(', ');
}

export type TrainingStylesSummary = {
  days: number | null;
  new_members: number;
  answered: number;
  show_everything: number;
  by_style: Record<string, number>;
  by_location: { gym_only: number; home_only: number; both: number; other: number; unknown: number };
  top_combos: { styles: string[]; count: number }[];
};

const num = (v: unknown): number => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};

/** Normalise the RPC's json (missing keys become 0 / empty). */
export function parseTrainingStylesSummary(raw: unknown): TrainingStylesSummary {
  const r = (raw ?? {}) as Record<string, unknown>;
  const loc = (r.by_location ?? {}) as Record<string, unknown>;
  const byStyle: Record<string, number> = {};
  for (const [k, v] of Object.entries((r.by_style ?? {}) as Record<string, unknown>)) byStyle[k] = num(v);
  return {
    days: r.days == null ? null : num(r.days),
    new_members: num(r.new_members),
    answered: num(r.answered),
    show_everything: num(r.show_everything),
    by_style: byStyle,
    by_location: {
      gym_only: num(loc.gym_only),
      home_only: num(loc.home_only),
      both: num(loc.both),
      other: num(loc.other),
      unknown: num(loc.unknown),
    },
    top_combos: ((r.top_combos ?? []) as Record<string, unknown>[]).map((c) => ({
      styles: Array.isArray(c.styles) ? (c.styles as unknown[]).map(String) : [],
      count: num(c.count),
    })),
  };
}

/** Whole-number percent of a total, 0 when the total is 0. */
export function percentOf(count: number, total: number): number {
  if (!total) return 0;
  return Math.round((count / total) * 100);
}

export type StyleBar = { id: string; label: string; count: number; percent: number };

/**
 * One bar per style, most picked first. All 7 known styles are listed (0 when
 * nobody picked one), plus any id the app sends that this list does not know.
 * percent = share of members who answered (a member can pick up to 3, so the
 * bars add up to more than 100).
 */
export function styleBars(s: TrainingStylesSummary): StyleBar[] {
  const ids: string[] = [...TRAINING_STYLE_IDS];
  for (const k of Object.keys(s.by_style)) if (!ids.includes(k)) ids.push(k);
  return ids
    .map((id, order) => ({ id, order, label: trainingStyleLabel(id), count: s.by_style[id] ?? 0 }))
    .sort((a, b) => b.count - a.count || a.order - b.order)
    .map(({ id, label, count }) => ({ id, label, count, percent: percentOf(count, s.answered) }));
}

/** Gym / home split rows, zero rows for "other" and "unknown" left out. */
export function locationRows(s: TrainingStylesSummary): { key: string; label: string; count: number; percent: number }[] {
  const l = s.by_location;
  const rows = [
    { key: 'gym_only', label: 'Gym only', count: l.gym_only },
    { key: 'home_only', label: 'Home only', count: l.home_only },
    { key: 'both', label: 'Gym and home', count: l.both },
    { key: 'other', label: 'Outdoors or anywhere', count: l.other },
    { key: 'unknown', label: 'Not recorded', count: l.unknown },
  ].filter((r) => r.count > 0 || r.key === 'gym_only' || r.key === 'home_only' || r.key === 'both');
  return rows.map((r) => ({ ...r, percent: percentOf(r.count, s.answered) }));
}

/** "Core and abs + Glutes and legs" */
export function formatCombo(styles: string[]): string {
  return styles.map(trainingStyleLabel).join(' + ');
}
