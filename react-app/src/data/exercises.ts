// Lazy-loaded exercise and workout data
// Source: Supabase, with public/exercises.json + workouts.json as fallback — loaded on demand, not at startup

import { supabase } from '../lib/supabase';
import {
  mergeNamePatch,
  NAME_TRANSLATION_LANGS,
  pickNameTranslations,
  type ExerciseNameTranslations,
} from '../utils/exerciseLocale';

/** `name` is canonical English (join key); `name_<lang>` is print-only —
 * resolve with `localizedExerciseName` (src/utils/exerciseLocale.ts). */
export interface Exercise extends ExerciseNameTranslations {
  id: string;
  name: string;
  slug?: string;       // Stable URL slug (== id for current data)
  cat: string;        // "gym" | "home" | "mobility"
  primaryCat?: string; // "Strength" | "Cardio" | "Accessory" | "Core Stability" etc.
  subcat?: string;     // "Upper Body" | "Lower Body" etc.
  environment?: string; // "Gym" | "Home" | "Both"
  bodyFocus: string;  // "Chest" | "Back" | "Legs" etc.
  equipment: string;  // "Barbell" | "Bodyweight" | "Dumbbell" etc.
  machineRequired: boolean;
  diff: string;       // "beginner" | "intermediate" | "advanced"
  variation: string;
  emoji: string;
  setupNotes: string;
  videoUrl?: string;  // R2-hosted demo clip, present for ~264 exercises
  /** Optional alternate-angle video (e.g. side view). Same base slug + `_side_view`. */
  videoUrlAlt?: string;
  animationUrl?: string;  // Optional 3D/2D animation alternative (gym/equipment only)
  // Set by media-worker for admin-uploaded rows; null on the legacy bundled
  // catalog. Used by exerciseThumb() as the authoritative thumbnail source
  // before falling back to /images/thumbnails/<basename>.jpg.
  thumbnailUrl?: string;
  parentId?: string;    // L/R variants inherit parent's media (thumb + video)
  parentName?: string;
  /**
   * Other ids this row is known by. The bundled snapshot keys every row by its
   * SLUG while Supabase keys it by a distinct primary key (550 of 575 published
   * canonicals have `id <> slug`), and children's `parentId` points at the
   * Supabase key. `getExercises()` records that key here when it merges the two
   * sources so parent⇄child links resolve without guessing on names.
   */
  aliasIds?: string[];
}

export interface WorkoutExercise {
  name: string;
  sets: string;
  reps: string;
  dur?: number;
  rest?: number;
  phase?: 'warmup' | 'main' | 'cooldown';
}

/** Translated workout display names (workouts.name_<lang>); absent/null = English.
 * Resolve for display with `localizedWorkoutName` (src/utils/workoutLocale.ts). */
export type WorkoutNameTranslations = ExerciseNameTranslations;

export interface Workout extends WorkoutNameTranslations {
  id: string;
  name: string;
  emoji: string;
  diff: string;
  dur: number;
  cat: string;
  subcat?: string;
  exercises: WorkoutExercise[];
  featured?: boolean;
  type?: string;
}

/** Raw workout shape from workouts.json (warmup/main/cooldown). Admin/Supabase
 * persists snake_case (`exercise_name`/`exercise_id`); a handful of legacy
 * blocks still use the older `exercise` key. Both are read defensively. */
interface RawWorkoutExercise {
  exercise?: string;
  exercise_name?: string;
  exercise_id?: string | null;
  /** Supabase-only. Kept so live blocks survive a round-trip through this
   * shape; no web call site resolves blocks by slug (they join on name). */
  exercise_slug?: string | null;
  sets: string;
  reps: string;
  dur?: number;
  rest?: number;
}

interface RawWorkout extends WorkoutNameTranslations {
  id: string;
  name: string;
  emoji: string;
  diff: string;
  dur: number;
  cat: string;
  subcat?: string;
  warmup?: RawWorkoutExercise[];
  main?: RawWorkoutExercise[];
  cooldown?: RawWorkoutExercise[];
  featured?: boolean;
  type?: string;
}

/** Block display name under either live shape — 1821 production blocks carry
 * `exercise_name`, 6 legacy ones only `exercise`. Mirrors `block_raw_name` in
 * scripts/regen_landing_workouts_json.py. */
function blockName(item: RawWorkoutExercise): string {
  return item.exercise_name ?? item.exercise ?? '';
}

/** Normalize raw workout: merge warmup/main/cooldown into flat exercises array with phase tags */
function normalizeWorkout(raw: RawWorkout): Workout {
  const toExercise = (item: RawWorkoutExercise, phase: 'warmup' | 'main' | 'cooldown'): WorkoutExercise => ({
    name: blockName(item),
    sets: item.sets,
    reps: item.reps,
    dur: item.dur,
    rest: item.rest,
    phase,
  });

  const exercises: WorkoutExercise[] = [
    ...(raw.warmup ?? []).map(e => toExercise(e, 'warmup')),
    ...(raw.main ?? []).map(e => toExercise(e, 'main')),
    ...(raw.cooldown ?? []).map(e => toExercise(e, 'cooldown')),
  ];

  return {
    id: raw.id,
    name: raw.name,
    ...pickNameTranslations(raw),
    emoji: raw.emoji,
    diff: raw.diff,
    dur: raw.dur,
    cat: raw.cat,
    subcat: raw.subcat,
    exercises,
    featured: raw.featured,
    type: raw.type,
  };
}

let _exercises: Exercise[] | null = null;
let _workoutsRaw: RawWorkout[] | null = null;
let _exercisesPromise: Promise<Exercise[]> | null = null;
let _workoutsRawPromise: Promise<RawWorkout[]> | null = null;

type LocaleOverlay = Record<string, { setupNotes?: string }>;
const _overlays: Partial<Record<string, LocaleOverlay>> = {};
const _overlayPromises: Partial<Record<string, Promise<LocaleOverlay>>> = {};

async function loadOverlay(lang: string): Promise<LocaleOverlay> {
  if (lang === 'en') return {};
  if (_overlays[lang]) return _overlays[lang]!;
  if (_overlayPromises[lang]) return _overlayPromises[lang]!;

  _overlayPromises[lang] = (async () => {
    try {
      const res = await fetch(`/exercises.${lang}.json`);
      if (!res.ok) return (_overlays[lang] = {});
      return (_overlays[lang] = (await res.json()) as LocaleOverlay);
    } catch {
      return (_overlays[lang] = {});
    }
  })();

  return _overlayPromises[lang]!;
}

function loadExercises(): Promise<Exercise[]> {
  if (_exercises) return Promise.resolve(_exercises);
  if (_exercisesPromise) return _exercisesPromise;
  _exercisesPromise = (async () => {
    const res = await fetch('/exercises.json');
    _exercises = (await res.json()) as Exercise[];
    return _exercises;
  })();
  return _exercisesPromise;
}

// --- AI-generated content sidecar -------------------------------------------
// `exercise_content.json` is produced by scripts/generate-exercise-content.mjs.
// Missing entries fall back to the heuristic getTips()/getCommonMistakes() in
// utils/exerciseInfo.ts, so it's safe to ship with partial coverage.

export interface ExerciseContent {
  tips: string[];
  commonMistakes: string[];
  breathingCue?: string;
}

let _exerciseContent: Record<string, ExerciseContent> | null = null;
let _exerciseContentPromise: Promise<Record<string, ExerciseContent>> | null = null;

export function loadExerciseContent(): Promise<Record<string, ExerciseContent>> {
  if (_exerciseContent) return Promise.resolve(_exerciseContent);
  if (_exerciseContentPromise) return _exerciseContentPromise;
  _exerciseContentPromise = (async () => {
    try {
      const res = await fetch('/exercise_content.json');
      if (!res.ok) {
        _exerciseContent = {};
        return _exerciseContent;
      }
      _exerciseContent = (await res.json()) as Record<string, ExerciseContent>;
      return _exerciseContent;
    } catch {
      _exerciseContent = {};
      return _exerciseContent;
    }
  })();
  return _exerciseContentPromise;
}

function loadRawWorkouts(): Promise<RawWorkout[]> {
  if (_workoutsRaw) return Promise.resolve(_workoutsRaw);
  if (_workoutsRawPromise) return _workoutsRawPromise;
  _workoutsRawPromise = (async () => {
    try {
      const res = await fetch('/workouts.json');
      if (!res.ok) throw new Error(`workouts.json ${res.status}`);
      _workoutsRaw = (await res.json()) as RawWorkout[];
      return _workoutsRaw;
    } catch (e) {
      // Non-fatal since the Supabase fetch can carry the page on its own.
      // Deliberately NOT cached as an empty catalog: a 404 while a deploy
      // swaps the file would otherwise blank workouts for the whole session,
      // so drop the promise and let the next navigation retry.
      console.error('loadRawWorkouts: static fetch failed', e);
      _workoutsRawPromise = null;
      return [];
    }
  })();
  return _workoutsRawPromise;
}

// --- Supabase content overrides ---------------------------------------------
// `exercise_overrides` / `workout_overrides`: { id TEXT PK, patch JSONB, updated_at }.
// Admin panel writes; RLS allows anon SELECT. Fetched in parallel with JSON,
// cached at module level, and merged before normalization / locale overlay.

type OverrideRow = { id: string; patch: Record<string, unknown>; updated_at?: string };

let _exerciseOverrides: Record<string, Partial<Exercise>> | null = null;
let _workoutOverrides: Record<string, Partial<RawWorkout>> | null = null;
let _exerciseOverridesPromise: Promise<Record<string, Partial<Exercise>>> | null = null;
let _workoutOverridesPromise: Promise<Record<string, Partial<RawWorkout>>> | null = null;

function loadExerciseOverrides(): Promise<Record<string, Partial<Exercise>>> {
  if (_exerciseOverrides) return Promise.resolve(_exerciseOverrides);
  if (_exerciseOverridesPromise) return _exerciseOverridesPromise;
  _exerciseOverridesPromise = (async () => {
    try {
      const { data, error } = await supabase
        .from('exercise_overrides')
        .select('id, patch');
      if (error) {
        _exerciseOverrides = {};
        return _exerciseOverrides;
      }
      const map: Record<string, Partial<Exercise>> = {};
      for (const r of (data ?? []) as OverrideRow[]) {
        if (r && r.id && r.patch && typeof r.patch === 'object') {
          map[r.id] = r.patch as Partial<Exercise>;
        }
      }
      _exerciseOverrides = map;
      return map;
    } catch {
      _exerciseOverrides = {};
      return _exerciseOverrides;
    }
  })();
  return _exerciseOverridesPromise;
}

/**
 * Pull every published exercise straight from the Supabase `exercises` table.
 *
 * Why: the bundled JSON is a build-time snapshot. Anything created via the
 * admin panel after that snapshot lives in Supabase only — without this fetch,
 * `getExercises()` would silently skip those rows and the public detail page
 * 404s on URLs that the admin clearly shows. Union'd into the base catalog
 * below by id; rows already present in the bundle still win on their own
 * row + override + locale chain.
 *
 * Defensive trim on URL fields: admin input occasionally lands with stray
 * leading/trailing whitespace (one row in the wild had two leading spaces on
 * `video_url`), which silently breaks every URL the row points at. Cheaper
 * to absorb here than to rely on every save path scrubbing perfectly.
 */
type SupabaseExerciseRow = ExerciseNameTranslations & {
  id: string;
  slug: string | null;
  name: string;
  cat: string | null;
  primary_cat: string | null;
  subcat: string | null;
  environment: string | null;
  body_focus: string | null;
  equipment: string | null;
  machine_required: boolean | null;
  diff: string | null;
  variation: string | null;
  emoji: string | null;
  setup_notes: string | null;
  parent_id: string | null;
  parent_name: string | null;
  video_url: string | null;
  video_url_alt: string | null;
  thumbnail_url: string | null;
};

let _supabaseExercises: Exercise[] | null = null;
let _supabaseExercisesPromise: Promise<Exercise[]> | null = null;

function trimOrEmpty(v: string | null | undefined): string {
  return typeof v === 'string' ? v.trim() : '';
}
function trimOrUndefined(v: string | null | undefined): string | undefined {
  const t = trimOrEmpty(v);
  return t ? t : undefined;
}

function supabaseRowToExercise(r: SupabaseExerciseRow): Exercise {
  return {
    id: r.id,
    slug: trimOrUndefined(r.slug),
    name: trimOrEmpty(r.name),
    // Translated names, when the target database has the columns. Absent or
    // empty leaves the row on the English fallback.
    ...Object.fromEntries(
      NAME_TRANSLATION_LANGS.map((l) => [`name_${l}`, trimOrUndefined(r[`name_${l}`])]),
    ),
    cat: trimOrEmpty(r.cat),
    primaryCat: trimOrUndefined(r.primary_cat),
    subcat: trimOrUndefined(r.subcat),
    environment: trimOrUndefined(r.environment),
    bodyFocus: trimOrEmpty(r.body_focus),
    equipment: trimOrEmpty(r.equipment),
    machineRequired: !!r.machine_required,
    diff: trimOrEmpty(r.diff),
    variation: trimOrEmpty(r.variation),
    emoji: trimOrEmpty(r.emoji),
    setupNotes: trimOrEmpty(r.setup_notes),
    parentId: trimOrUndefined(r.parent_id),
    parentName: trimOrUndefined(r.parent_name),
    videoUrl: trimOrUndefined(r.video_url),
    videoUrlAlt: trimOrUndefined(r.video_url_alt),
    thumbnailUrl: trimOrUndefined(r.thumbnail_url),
  };
}

// Explicit column list (not `*`) so this fetch stays small — it runs on every
// page that calls getExercises(). Split in two so the translated-name columns
// can be dropped on a database that predates
// supabase-migration-exercise-name-translations.sql: PostgREST rejects the
// WHOLE query for one unknown column (42703), which would take the admin-only
// rows this fetch exists to surface down with it.
const BASE_EXERCISE_COLUMNS =
  'id, slug, name, cat, primary_cat, subcat, environment, body_focus, equipment, machine_required, diff, variation, emoji, setup_notes, parent_id, parent_name, video_url, video_url_alt, thumbnail_url';
const NAME_TRANSLATION_COLUMNS = NAME_TRANSLATION_LANGS.map((l) => `name_${l}`).join(', ');

// A runtime-built column list makes supabase-js infer `GenericStringError[]`
// instead of rows, so the shape is asserted here — once — rather than at the
// call site.
async function queryPublishedExercises(
  columns: string,
): Promise<{ data: SupabaseExerciseRow[] | null; error: unknown }> {
  const { data, error } = await supabase
    .from('exercises')
    .select(columns)
    .eq('status', 'published');
  return { data: data as unknown as SupabaseExerciseRow[] | null, error };
}

function loadSupabaseExercises(): Promise<Exercise[]> {
  if (_supabaseExercises) return Promise.resolve(_supabaseExercises);
  if (_supabaseExercisesPromise) return _supabaseExercisesPromise;
  _supabaseExercisesPromise = (async () => {
    try {
      let { data, error } = await queryPublishedExercises(
        `${BASE_EXERCISE_COLUMNS}, ${NAME_TRANSLATION_COLUMNS}`,
      );
      if (error) {
        // Most likely the name_<lang> columns aren't there yet (production as
        // of 16 Sep 2026). Retry without them so the rows still arrive, just
        // on the English fallback.
        ({ data, error } = await queryPublishedExercises(BASE_EXERCISE_COLUMNS));
      }
      if (error) {
        _supabaseExercises = [];
        return _supabaseExercises;
      }
      _supabaseExercises = (data ?? []).map(supabaseRowToExercise);
      return _supabaseExercises;
    } catch {
      _supabaseExercises = [];
      return _supabaseExercises;
    }
  })();
  return _supabaseExercisesPromise;
}

/**
 * Pull every published workout straight from the Supabase `workouts` table —
 * the workout twin of `loadSupabaseExercises` above, and for the same reason:
 * the bundled JSON is a build-time snapshot, so anything the admin panel
 * creates or edits in the canonical table after it was regenerated existed
 * only in Supabase and never reached the site.
 *
 * Unlike the exercise union this one keys on `id`: bundle and table agree on
 * the workout id (`wk_…` both sides — see scripts/regen_landing_workouts_json.py,
 * which matches rows on it) and the public route is `/workouts/:id`. The `slug`
 * column differs from the id on all 140 rows and is not a join key here.
 *
 * `select('*')` rather than an explicit column list: the row's bulk is the
 * warmup/main/cooldown jsonb we need anyway, so pruning columns saves little,
 * and a star select can't be rejected wholesale (42703) by a database that
 * predates the `name_<lang>` columns the way the exercise fetch could.
 */
type SupabaseWorkoutRow = WorkoutNameTranslations & {
  id: string;
  name: string | null;
  cat: string | null;
  subcat: string | null;
  dur: number | null;
  diff: string | null;
  emoji: string | null;
  warmup: RawWorkoutExercise[] | null;
  main: RawWorkoutExercise[] | null;
  cooldown: RawWorkoutExercise[] | null;
};

let _supabaseWorkouts: Record<string, Partial<RawWorkout>> | null = null;
let _supabaseWorkoutsPromise: Promise<Record<string, Partial<RawWorkout>>> | null = null;

/**
 * A live row is only usable if every block carries a name. Same guard as
 * `rowHasIntactBlocks` in libo-app-v2/src/hooks/useWorkoutSync.ts: a nameless
 * block renders as a blank line in the phase overview and has nothing for the
 * player to resolve, and `filterPlayableBlocks` waves it through (no name =
 * nothing to gate on). A row that fails falls back to its bundled version.
 */
function liveWorkoutIsUsable(patch: Partial<RawWorkout>): boolean {
  const blocks = [...(patch.warmup ?? []), ...(patch.main ?? []), ...(patch.cooldown ?? [])];
  if (blocks.length === 0) return false;
  return blocks.every((b) => blockName(b).trim().length > 0);
}

/**
 * Live row → patch over the bundled row. Only fields the row actually carries
 * are emitted, so a NULL column can't blank a value the bundle has (the table
 * has nullable cat/diff/dur/emoji; the bundle has never held a null).
 *
 * The three block arrays are taken wholesale when present — they can't be
 * merged block-by-block, and per-block bundle-only fields (`dur`/`rest`) are
 * carried by the regen script, not by this path.
 */
function supabaseRowToWorkoutPatch(r: SupabaseWorkoutRow): Partial<RawWorkout> {
  const patch: Partial<RawWorkout> = {};
  const name = trimOrUndefined(r.name);
  if (name) patch.name = name;
  const cat = trimOrUndefined(r.cat);
  if (cat) patch.cat = cat;
  const subcat = trimOrUndefined(r.subcat);
  if (subcat) patch.subcat = subcat;
  const diff = trimOrUndefined(r.diff);
  if (diff) patch.diff = diff;
  const emoji = trimOrUndefined(r.emoji);
  if (emoji) patch.emoji = emoji;
  if (typeof r.dur === 'number') patch.dur = r.dur;
  for (const lang of NAME_TRANSLATION_LANGS) {
    const key = `name_${lang}` as const;
    const translated = trimOrUndefined(r[key]);
    if (translated) patch[key] = translated;
  }
  if (Array.isArray(r.warmup)) patch.warmup = r.warmup;
  if (Array.isArray(r.main)) patch.main = r.main;
  if (Array.isArray(r.cooldown)) patch.cooldown = r.cooldown;
  return patch;
}

function loadSupabaseWorkouts(): Promise<Record<string, Partial<RawWorkout>>> {
  if (_supabaseWorkouts) return Promise.resolve(_supabaseWorkouts);
  if (_supabaseWorkoutsPromise) return _supabaseWorkoutsPromise;
  _supabaseWorkoutsPromise = (async () => {
    try {
      const { data, error } = await supabase
        .from('workouts')
        .select('*')
        .eq('status', 'published');
      if (error) {
        _supabaseWorkouts = {};
        return _supabaseWorkouts;
      }
      const map: Record<string, Partial<RawWorkout>> = {};
      for (const r of (data ?? []) as unknown as SupabaseWorkoutRow[]) {
        if (!r || !r.id) continue;
        const patch = supabaseRowToWorkoutPatch(r);
        if (liveWorkoutIsUsable(patch)) map[r.id] = patch;
      }
      _supabaseWorkouts = map;
      return map;
    } catch {
      _supabaseWorkouts = {};
      return _supabaseWorkouts;
    }
  })();
  return _supabaseWorkoutsPromise;
}

function loadWorkoutOverrides(): Promise<Record<string, Partial<RawWorkout>>> {
  if (_workoutOverrides) return Promise.resolve(_workoutOverrides);
  if (_workoutOverridesPromise) return _workoutOverridesPromise;
  _workoutOverridesPromise = (async () => {
    try {
      const { data, error } = await supabase
        .from('workout_overrides')
        .select('id, patch');
      if (error) {
        _workoutOverrides = {};
        return _workoutOverrides;
      }
      const map: Record<string, Partial<RawWorkout>> = {};
      for (const r of (data ?? []) as OverrideRow[]) {
        if (r && r.id && r.patch && typeof r.patch === 'object') {
          map[r.id] = r.patch as Partial<RawWorkout>;
        }
      }
      _workoutOverrides = map;
      return map;
    } catch {
      _workoutOverrides = {};
      return _workoutOverrides;
    }
  })();
  return _workoutOverridesPromise;
}

export async function getExercises(lang: string = 'en'): Promise<Exercise[]> {
  const code = (lang || 'en').split('-')[0];
  // Fetch base data, admin overrides, locale overlay, AND the live Supabase
  // exercises table in parallel. The Supabase fetch surfaces admin-created
  // rows that don't exist in the bundled snapshot, so the public detail page
  // can resolve them by slug instead of 404-ing.
  const [base, overrides, overlay, supabaseRows] = await Promise.all([
    loadExercises(),
    loadExerciseOverrides(),
    code === 'en' ? Promise.resolve<LocaleOverlay>({}) : loadOverlay(code),
    loadSupabaseExercises(),
  ]);

  // Precedence (low -> high so the latter wins):
  //   base  <  admin override  <  locale overlay (non-en setupNotes)
  // Rationale: a translated setupNotes should win over an English admin edit.
  // Always clone: the un-overridden branch used to hand back the very object
  // held in the `_exercises` module cache, so the alias merge below would have
  // written through into the cached snapshot and compounded across calls.
  const merged = base.map((ex) => {
    const override = overrides[ex.id];
    const loc = overlay[ex.id];
    // mergeNamePatch, not a plain spread: an admin patch that renames a row
    // without supplying translations must not leave the OLD name's
    // translations standing in front of the new English one.
    const out: Exercise = override ? mergeNamePatch(ex, override) : { ...ex };
    if (loc?.setupNotes) out.setupNotes = loc.setupNotes;
    return out;
  });

  // Union admin-only rows — keyed on SLUG, not id.
  //
  // The bundle keys every row by its slug; Supabase keys the same row by a
  // different primary key (550 of 575 published canonicals have `id <> slug`).
  // Keying this union on `id` therefore treated almost the whole catalog as
  // "admin-only" and appended a second copy of it — 797 duplicate rows on top
  // of the 829 real ones — leaving every `find()` in the app to pick whichever
  // copy happened to come first. Matching on slug collapses those back into one
  // row and records the Supabase key as an alias, which is what lets a child's
  // `parentId` resolve to its parent (see utils/exerciseFamily.ts).
  //
  // Precedence is deliberately unchanged: a row present in the bundle keeps its
  // bundled + override + locale values and only gains `aliasIds`.
  if (supabaseRows.length > 0) {
    const bySlug = new Map<string, Exercise>();
    for (const ex of merged) bySlug.set(ex.slug ?? ex.id, ex);
    for (const r of supabaseRows) {
      const key = r.slug ?? r.id;
      const existing = bySlug.get(key);
      if (!existing) {
        merged.push(r);
        bySlug.set(key, r);
      } else {
        if (existing.id !== r.id && !(existing.aliasIds ?? []).includes(r.id)) {
          existing.aliasIds = [...(existing.aliasIds ?? []), r.id];
        }
        // The bundle only carries de/es/fr/pt names. Take any translated name
        // it lacks (it, nl, zh, ...) from the live row; never overwrite one
        // the bundle or an admin override already set.
        for (const l of NAME_TRANSLATION_LANGS) {
          const k = `name_${l}` as const;
          if (!existing[k] && r[k]) existing[k] = r[k];
        }
      }
    }
  }
  return merged;
}

export async function getWorkouts(): Promise<Workout[]> {
  // Both patch sources apply to the RawWorkout shape (warmup/main/cooldown)
  // BEFORE normalization, so edited block arrays flow through normalizeWorkout
  // and pick up their phase tags like any bundled ones.
  const [raw, overrides, live] = await Promise.all([
    loadRawWorkouts(),
    loadWorkoutOverrides(),
    loadSupabaseWorkouts(),
  ]);

  // Precedence (low -> high so the latter wins):
  //   bundled snapshot  <  live `workouts` row  <  admin `workout_overrides`
  //
  // The live row outranks the bundle because the admin panel is the source of
  // truth (CLAUDE.md, "Exercise Data Sync Rule") and the bundle is only a
  // build-time snapshot of it. The override outranks BOTH because it is the
  // admin's own content-edit channel: WorkoutsPage computes the patch as a diff
  // against the bundled base and shows the merged result as what the site
  // serves, so demoting it below the live row would make the public page
  // disagree with the panel the editor is looking at.
  //
  // mergeNamePatch at both steps rather than a plain spread: a patch that
  // renames a workout without supplying translations must not leave the OLD
  // name's translations standing in front of the new English one.
  const applyOverride = (w: RawWorkout): RawWorkout => {
    const o = overrides[w.id];
    return o ? mergeNamePatch(w, o) : w;
  };
  const patched: RawWorkout[] = raw.map((w) =>
    applyOverride(live[w.id] ? mergeNamePatch(w, live[w.id]) : w),
  );

  // Workouts that exist only in Supabase — created in the admin panel after the
  // last bundle regen. The id is what `/workouts/:id` resolves on, so no slug is
  // needed; the defaults cover columns the row may leave NULL, except `name`,
  // whose absence means an unnameable card and so skips the row entirely.
  const bundledIds = new Set(raw.map((w) => w.id));
  for (const [id, patch] of Object.entries(live)) {
    if (bundledIds.has(id) || !patch.name) continue;
    const base: RawWorkout = { id, name: '', emoji: '', diff: '', dur: 0, cat: '' };
    patched.push(applyOverride({ ...base, ...patch }));
  }

  return patched.map(normalizeWorkout);
}
