import type { Exercise, Workout, WorkoutExercise } from '../data/exercises';
import { findChildVideoDonor } from './exerciseFamily';
import { exerciseNameKey } from './exerciseNameFormat';

// Free-weight equipment gates (Dumbbell / Barbell / Kettlebell) were a
// stopgap when those exercises had no real demos. We now ship them, so
// the gate is empty — videoUrl resolves through. The HIDDEN_MEDIA_*
// sets stay so future categories/equipment can be hidden if needed.
const HIDDEN_MEDIA_CATS = new Set<string>();
const HIDDEN_MEDIA_EQUIPMENT = new Set<string>();

export function isMediaHidden(cat?: string, equipment?: string): boolean {
  if (cat && HIDDEN_MEDIA_CATS.has(cat)) return true;
  if (equipment && HIDDEN_MEDIA_EQUIPMENT.has(equipment)) return true;
  return false;
}

export type VoicePreference = 'male' | 'female';
/**
 * Languages the media pipeline renders voiced clip variants for (the app's
 * list minus Arabic, which the site doesn't offer). A variant that hasn't been
 * rendered yet 404s and the player falls back to the English clip.
 */
export const VOICED_LANGS = [
  'en', 'de', 'es', 'fr', 'pt', 'zh', 'ru', 'it', 'nl', 'pl', 'tr', 'id', 'ja', 'ko', 'hi',
] as const;
export type SupportedLang = (typeof VOICED_LANGS)[number];

const VOICE_SLUG: Record<VoicePreference, 'onyx' | 'nova'> = { male: 'onyx', female: 'nova' };

/**
 * Suffix convention used by the upload pipeline:
 *   en + onyx → '' (default, e.g. `<slug>.mp4`)
 *   en + nova → '_nova' (e.g. `<slug>_nova.mp4`)
 *   <lang> + <voice> → '_<lang>_<voice>' (e.g. `<slug>_de_onyx.mp4`)
 */
function suffixForLangVoice(lang: SupportedLang, voice: VoicePreference): string {
  const v = VOICE_SLUG[voice];
  if (lang === 'en' && v === 'onyx') return '';
  if (lang === 'en') return `_${v}`;
  return `_${lang}_${v}`;
}

/**
 * Inject the lang+voice suffix before .mp4 to pick up the matching variant
 * uploaded by the pipeline. Preserves any trailing query string (e.g.
 * cache-buster `?v=2`).
 */
function withLangVoice(url: string, lang: SupportedLang, voice: VoicePreference): string {
  const suffix = suffixForLangVoice(lang, voice);
  if (!suffix) return url;
  return url.replace(/\.mp4(\?|$)/, `${suffix}.mp4$1`);
}

export function publicVideoUrl(
  ex: Exercise,
  voice: VoicePreference = 'male',
  lang: SupportedLang = 'en',
): string | undefined {
  if (isMediaHidden(ex.cat, ex.equipment) || !ex.videoUrl) return undefined;
  return withLangVoice(ex.videoUrl, lang, voice);
}

/**
 * Alternate-angle (e.g. "_side_view") clip URL.
 *
 * Deliberately does NOT apply `withLangVoice`, mirroring mobile's
 * `getExerciseVideoSourceAlt` in `libo-app-v2/src/utils/exerciseVideo.ts`:
 * side views are silent alternate-angle footage and carry no voiceover, so
 * there is nothing for a lang/voice suffix to select. Nothing in
 * `media-worker` produces `<slug>_side_view_<lang>_<voice>.mp4` either, so
 * every such URL web used to request was an orphan artifact that only
 * existed because web asked for it — and 11 of them were already missing,
 * costing a black PiP frame until `onError` recovered.
 *
 * `_voice`/`_lang` are kept in the signature (and ignored) so callers can go
 * on passing the user's preferences uniformly alongside `publicVideoUrl`.
 */
export function publicVideoUrlAlt(
  ex: Exercise,
  _voice: VoicePreference = 'male',
  _lang: SupportedLang = 'en',
): string | undefined {
  if (isMediaHidden(ex.cat, ex.equipment) || !ex.videoUrlAlt) return undefined;
  return ex.videoUrlAlt;
}

/**
 * Bare alt URL for the `onError` fallback path. Identical to
 * `publicVideoUrlAlt` now that the alt clip is never suffixed — kept as the
 * fallback's own entry point so the recovery chain stays wired if the alt URL
 * ever gains variant resolution again. In practice it should never fire.
 */
export function publicVideoUrlAltBase(ex: Exercise): string | undefined {
  return publicVideoUrlAlt(ex);
}

export function publicAnimationUrl(ex: Exercise): string | undefined {
  return ex.animationUrl || undefined;
}

export function exerciseSupportsAnimation(ex: Exercise): boolean {
  if (!ex.animationUrl) return false;
  if (ex.equipment === 'Bodyweight') return false;
  return true;
}

// Cache-bust suffix for thumbnail URLs. Bump this whenever we deploy a
// batch of new thumbnail JPGs whose paths might already be poisoned in
// Cloudflare's edge cache from before the file existed (the .htaccess
// asset-404 rule prevents future occurrences, but doesn't help URLs
// Cloudflare cached as index.html in earlier deploys). v=4 marks the
// 1440x1080 WebP+JPEG quality regen.
const THUMB_CACHE_BUST = 'v=5';

/**
 * Two-variant thumbnail set for <picture> rendering: WebP primary (~97% of
 * browsers) + JPEG fallback for legacy. Both at 1440x1080 — modern browsers
 * downsample for non-retina viewports without visible quality loss, so we
 * skip 1x density variants to keep the on-disk asset count down.
 */
export interface ThumbnailSet {
  /**
   * Null when we cannot be sure a `.webp` sibling exists next to the `.jpg`.
   * Chrome does NOT gracefully fall through to the <img> when a
   * <source srcSet> returns 400/404 — the card just goes blank — so the webp
   * variant is only ever offered for keys the thumbnail pipeline wrote, which
   * always encodes both variants under the same basename
   * (media-worker `uploadThumbnailVariants`, `scripts/regen_thumbnails_*.mjs`,
   * `sync_landing_thumbnails.sh`). See THUMB_WEBP_SIBLING_PATH below.
   */
  webp: string | null;
  jpeg: string;
}

/**
 * Thumbnail key shapes that the pipeline writes as a `.jpg` + `.webp` pair.
 *
 * Matched against the URL **path only — never the host**. The exact same
 * `<slug>.jpg` key is served from three origins and must behave identically
 * on all of them:
 *
 *   - `/images/thumbnails/exercises/<slug>.jpg`                  (bundled, liboworld.com)
 *   - `…supabase.co/.../exercise-thumbnails/<slug>.jpg`           (Supabase Storage)
 *   - `https://videos.liboworld.com/thumbnails/<slug>.jpg`        (Cloudflare R2)
 *
 * The Supabase → R2 move is STAGED: during rollout the database, the bundled
 * `exercises.json` and already-installed app builds all hold a mixture of the
 * Supabase and the R2 form, so both have to resolve. Anything host-specific
 * here would blank half the grid for the length of the rollout.
 */
const THUMB_WEBP_SIBLING_PATH =
  /(?:^|\/)(?:images\/thumbnails\/exercises|exercise-thumbnails|thumbnails)\/[^/]+$/i;

/**
 * Admin one-off uploads (`adminApi.uploadExerciseThumbnail`) land in the same
 * `exercise-thumbnails` bucket but under a fresh UUID, and are a SINGLE file
 * with no `.webp` sibling. Keep those JPEG-only whichever host serves them.
 */
const UUID_THUMB_KEY = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function deriveVariants(canonicalJpeg: string): ThumbnailSet {
  // Split on the FIRST '?' only, and keep the query half verbatim: every
  // thumbnail URL carries a `?v=<stamp>` cache-bust (both the Supabase and the
  // R2 form) and losing it would re-poison Cloudflare's edge cache.
  const qIdx = canonicalJpeg.indexOf('?');
  const pathPart = qIdx === -1 ? canonicalJpeg : canonicalJpeg.slice(0, qIdx);
  const q = qIdx === -1 ? '' : canonicalJpeg.slice(qIdx);

  // The variant swap is keyed on the FILE EXTENSION, not on the origin. A
  // thumbnail that isn't a .jpg at all (an admin PNG/WebP upload) is passed
  // through untouched — the old code appended `.jpg` to it and produced a URL
  // that 404s.
  if (!/\.jpg$/i.test(pathPart)) return { jpeg: canonicalJpeg, webp: null };

  const base = pathPart.replace(/\.jpg$/i, '');
  const key = base.split('/').pop() ?? '';
  const hasWebp = THUMB_WEBP_SIBLING_PATH.test(pathPart) && !UUID_THUMB_KEY.test(key);
  return {
    jpeg: `${base}.jpg${q}`,
    webp: hasWebp ? `${base}.webp${q}` : null,
  };
}

// Thumbnails are extracted from the processed video, so the file basename
// always matches the videoUrl basename (not necessarily the exercise id —
// e.g. id=child_s_pose vs file=childs_pose.jpg).
//
// `thumbnailUrl` (set by media-worker for admin-uploaded rows) takes precedence
// over the bundled-static path: legacy rows have it null and stay on the
// SEO-friendly /images path; admin-only rows render straight off whichever
// origin media-worker persisted — Supabase Storage before the R2 migration,
// `videos.liboworld.com/thumbnails/` after — so they don't require a
// sync_landing_thumbnails + redeploy first. Returned verbatim, stamp included:
// this function must stay origin-agnostic, because during the staged migration
// the DB holds a mixture of both forms.
export function exerciseThumb(ex: Exercise | undefined | null): string | null {
  if (!ex) return null;
  if (isMediaHidden(ex.cat, ex.equipment)) return null;
  if (ex.thumbnailUrl) return ex.thumbnailUrl;
  if (!ex.videoUrl) return null;
  const basename = ex.videoUrl.split('?')[0].split('/').pop()?.replace(/\.mp4$/i, '');
  if (!basename) return null;
  return `/images/thumbnails/exercises/${basename}.jpg?${THUMB_CACHE_BUST}`;
}

export function exerciseThumbSet(ex: Exercise | undefined | null): ThumbnailSet | null {
  const canonical = exerciseThumb(ex);
  return canonical ? deriveVariants(canonical) : null;
}

export function buildNameToSlug(exercises: Exercise[]): Record<string, string> {
  // When two exercises share a display name (e.g. an orphan duplicate canonical
  // alongside the real one), prefer the row that actually has a videoUrl —
  // otherwise workout cards whose hero resolves via this map can land on the
  // empty-canonical id and end up with no thumbnail.
  //
  // Keyed by `exerciseNameKey`, not the raw name: workout blocks and the
  // library can disagree on spelling ("A — B" vs "A: B") while the bundled
  // exercises.json lags the database. Look keys up with `exerciseNameKey` too.
  const map: Record<string, string> = {};
  const haveVideo: Record<string, boolean> = {};
  for (const ex of exercises) {
    const hasVideo = !!ex.videoUrl;
    const key = exerciseNameKey(ex.name);
    if (!(key in map) || (hasVideo && !haveVideo[key])) {
      map[key] = ex.id;
      haveVideo[key] = hasVideo;
    }
  }
  return map;
}

/** Resolve one workout entry to the exercise whose frame we show (a parent
 * canonical with no video of its own borrows a child variant's frame). */
function resolveThumbExercise(
  entry: WorkoutExercise,
  nameToSlug: Record<string, string>,
  exercises?: Exercise[]
): Exercise | undefined {
  const slug = nameToSlug[exerciseNameKey(entry.name)];
  if (!slug) return undefined;
  const ex = exercises?.find(e => e.id === slug);
  if (!ex) return undefined;
  if (exerciseThumb(ex)) return ex;
  // Parent canonical with no own video — fall back to a child variant's
  // thumbnail (the same pattern ExerciseLibrary uses for grid cards).
  if (exercises) {
    const childWithVideo = findChildVideoDonor(ex, exercises);
    if (childWithVideo) return childWithVideo;
  }
  return ex;
}

function workoutHeroExercise(
  workout: Workout,
  nameToSlug: Record<string, string>,
  exercises?: Exercise[]
): Exercise | undefined {
  const main = workout.exercises.find((e: WorkoutExercise) => e.phase === 'main');
  const hero = main ?? workout.exercises[0];
  if (!hero) return undefined;
  return resolveThumbExercise(hero, nameToSlug, exercises);
}

/**
 * Every distinct frame a workout card could show, hero first, then the other
 * main-phase exercises, then warm-up/cool-down. Lets a row of cards avoid
 * showing the same photo twice while every image stays an exercise from that
 * workout (24 Nov 2026).
 */
export function workoutThumbCandidates(
  workout: Workout,
  nameToSlug: Record<string, string>,
  exercises?: Exercise[]
): ThumbnailSet[] {
  const hero = workoutHeroExercise(workout, nameToSlug, exercises);
  const rest = [
    ...workout.exercises.filter((e: WorkoutExercise) => e.phase === 'main'),
    ...workout.exercises.filter((e: WorkoutExercise) => e.phase !== 'main'),
  ].map((e) => resolveThumbExercise(e, nameToSlug, exercises));
  const out: ThumbnailSet[] = [];
  const seen = new Set<string>();
  for (const ex of [hero, ...rest]) {
    const jpg = exerciseThumb(ex);
    if (!jpg || seen.has(jpg)) continue;
    seen.add(jpg);
    const set = exerciseThumbSet(ex);
    if (set) out.push(set);
  }
  return out;
}

export function workoutHeroThumb(
  workout: Workout,
  nameToSlug: Record<string, string>,
  exercises?: Exercise[]
): string | null {
  const ex = workoutHeroExercise(workout, nameToSlug, exercises);
  return exerciseThumb(ex);
}

export function workoutHeroThumbSet(
  workout: Workout,
  nameToSlug: Record<string, string>,
  exercises?: Exercise[]
): ThumbnailSet | null {
  const ex = workoutHeroExercise(workout, nameToSlug, exercises);
  return exerciseThumbSet(ex);
}
