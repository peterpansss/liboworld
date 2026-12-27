import { useState, useEffect, useMemo, useCallback } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { getWorkouts, getExercises, type Exercise, type Workout } from '../data/exercises';
import { localizedWorkoutName } from '../utils/workoutLocale';
import { NAME_TRANSLATION_LANGS } from '../utils/exerciseLocale';
import { buildPlayableExerciseNames, filterPlayableWorkouts } from '../lib/playableWorkouts';
import { buildNameToSlug, workoutThumbCandidates, type ThumbnailSet } from '../utils/thumbnails';
import { ThumbPicture } from '../components/ThumbPicture';
import SiteNav from '../components/SiteNav';
import SiteFooter from '../components/SiteFooter';
import { EmojiIcon } from '../components/EmojiIcon';
import WorkoutsAppCTA from '../components/WorkoutsAppCTA';
import { Hourglass } from '../utils/icons';
import './ExerciseLibrary.css';
import './ProgramLibrary.css';
import '../components/CoverCard.css';
import { DifficultyBars } from '../components/DifficultyBars';

const GOAL_KEYS = ['All', 'Strength', 'Cardio', 'Mobility', 'Stretching', 'Recovery', 'Morning', 'Evening'] as const;
type GoalKey = typeof GOAL_KEYS[number];

const DURATION_KEYS = ['Any', 'Short', 'Medium', 'Long', 'XLong'] as const;
type DurationKey = typeof DURATION_KEYS[number];

const CAT_KEYS = ['All', 'Gym', 'Home'] as const;
type CatKey = typeof CAT_KEYS[number];


function diffClass(diff: string): string {
  const d = (diff || 'beginner').toLowerCase();
  if (d.startsWith('adv')) return 'advanced';
  if (d.startsWith('int')) return 'intermediate';
  return 'beginner';
}

// Goal classifier — first match wins. Maps the existing cat/subcat fields
// onto the user-facing Goal axis. No data-schema changes; kept here so it's
// easy to retune without touching the source spreadsheet.
//
// Specific subcat signals are checked BEFORE broad cat fallbacks. Otherwise a
// workout correctly tagged subcat='Before Sleep' / 'Mobility' / 'Recovery'
// gets caught by the earlier cat === 'morning routine' / 'stretching' branch
// and ends up in the wrong bucket — leaving the Evening / Mobility / Recovery
// chips empty even though tagged content exists.
function classifyGoal(w: { cat: string; subcat?: string }): Exclude<GoalKey, 'All'> {
  const cat = (w.cat || '').toLowerCase();
  const sub = (w.subcat || '').toLowerCase();
  if (sub === 'before sleep') return 'Evening';
  if (sub === 'wake-up') return 'Morning';
  if (sub === 'mobility' || sub === 'dynamic mobility') return 'Mobility';
  if (sub === 'recovery' || sub.includes('rehab')) return 'Recovery';
  if (cat === 'cardio' || sub.includes('hiit') || sub.includes('cardio') || sub === 'steady-state') return 'Cardio';
  if (cat === 'morning routine') return 'Morning';
  if (cat === 'stretching') return 'Stretching';
  return 'Strength';
}

type DiffLevel = 'beginner' | 'intermediate' | 'advanced';


function PlayIcon() {
  return (
    <span className="wk-card-play" aria-hidden="true">
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
        <circle cx="12" cy="12" r="11" fill="rgba(0,0,0,0.5)" stroke="rgba(255,255,255,0.3)" strokeWidth="1" />
        <path d="M9.5 7.5L16 12L9.5 16.5V7.5Z" fill="white" />
      </svg>
    </span>
  );
}

function matchesDuration(dur: number, key: DurationKey): boolean {
  switch (key) {
    case 'Any': return true;
    case 'Short': return dur <= 15;
    case 'Medium': return dur > 15 && dur <= 30;
    case 'Long': return dur > 30 && dur <= 45;
    case 'XLong': return dur > 45;
  }
}

export default function ProgramLibrary() {
  const { t, i18n } = useTranslation();

  const diffLabel = (diff: string): string => {
    const d = (diff || 'beginner').toLowerCase();
    if (d.startsWith('adv')) return t('programLibrary.difficulty.advanced');
    if (d.startsWith('int')) return t('programLibrary.difficulty.intermediate');
    return t('programLibrary.difficulty.beginner');
  };

  const goalLabel = (g: GoalKey): string =>
    t(`programLibrary.goals.${g.toLowerCase()}`, { defaultValue: g });

  const durationLabel = (d: DurationKey): string =>
    t(`programLibrary.durations.${d.toLowerCase()}`, {
      defaultValue: d === 'Any' ? 'Any' : d === 'Short' ? '≤15 min' : d === 'Medium' ? '15–30 min' : d === 'Long' ? '30–45 min' : '45+ min',
    });

  const categoryBadgeLabel = (c: string): string => {
    const map: Record<string, string> = {
      'Gym': t('programLibrary.categories.gym'),
      'Home': t('programLibrary.categories.home'),
      'Cardio': t('programLibrary.categories.cardio'),
      'Stretching': t('programLibrary.categories.stretching'),
      'Morning Routine': t('programLibrary.categories.morningRoutine'),
      'Evening Routine': t('programLibrary.categories.eveningRoutine', { defaultValue: 'Evening Routine' }),
    };
    return map[c] ?? c;
  };

  // Catalogs via getWorkouts/getExercises — both merge the live Supabase tables
  // over their bundled snapshot internally, so this page needs no Supabase
  // wiring of its own (the useWorkouts hook that once did the race-and-replace
  // here was never imported by anything and has been deleted).
  const [workouts, setWorkouts] = useState<Workout[]>([]);
  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [searchParams, setSearchParams] = useSearchParams();
  const [filtersOpen, setFiltersOpen] = useState(() => {
    const g = searchParams.get('goal') || 'All';
    const d = searchParams.get('dur') || 'Any';
    return g !== 'All' || d !== 'Any';
  });

  const search = searchParams.get('q') || '';
  const goalParam = (searchParams.get('goal') || 'All') as GoalKey;
  const durationParam = (searchParams.get('dur') || 'Any') as DurationKey;
  const goal: GoalKey = (GOAL_KEYS as readonly string[]).includes(goalParam) ? goalParam : 'All';
  const duration: DurationKey = (DURATION_KEYS as readonly string[]).includes(durationParam) ? durationParam : 'Any';
  // ?cat=Gym|Home|Cardio|Stretching|Morning Routine — entry point used by the
  // footer's per-category links. Filters by w.cat directly (different axis from
  // ?goal which classifies intent like Strength/Mobility).
  const cat = searchParams.get('cat') || '';

  useEffect(() => {
    let cancelled = false;
    Promise.all([getWorkouts(), getExercises(i18n.language)]).then(([w, e]) => {
      if (cancelled) return;
      // Drop workout blocks whose exercise has no playable video (and no
      // child fallback). Same predicate as the exercise library uses — when
      // animations ship, both inherit the wider rule. Workouts that end up
      // with zero blocks are dropped from the list entirely.
      const playableNames = buildPlayableExerciseNames(e);
      setWorkouts(filterPlayableWorkouts(w, playableNames));
      setExercises(e);
      setLoadError(false);
      setLoading(false);
    }).catch(() => {
      // Without this the hourglass spins forever when a data file fails to load.
      if (cancelled) return;
      setLoadError(true);
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, [i18n.language, reloadKey]);

  const nameToSlug = useMemo(() => buildNameToSlug(exercises), [exercises]);

  useEffect(() => {
    const base = t('programLibrary.documentTitle');
    document.title = goal !== 'All' ? `${goalLabel(goal)} ${base} | Libo` : `${base} | Libo`;
    return () => { document.title = 'Libo'; };
  }, [goal, t]); // eslint-disable-line react-hooks/exhaustive-deps

  const filtered = useMemo(() => {
    let result = workouts;

    if (search) {
      const q = search.toLowerCase();
      result = result.filter(
        (w) =>
          [w.name, ...NAME_TRANSLATION_LANGS.map((l) => w[`name_${l}`])].some(
            (n) => typeof n === 'string' && n.toLowerCase().includes(q)
          ) ||
          (w.subcat && w.subcat.toLowerCase().includes(q)) ||
          w.cat.toLowerCase().includes(q)
      );
    }

    if (goal !== 'All') {
      result = result.filter((w) => classifyGoal(w) === goal);
    }

    if (duration !== 'Any') {
      result = result.filter((w) => matchesDuration(w.dur, duration));
    }

    if (cat) {
      result = result.filter((w) => w.cat === cat);
    }

    return result;
  }, [workouts, search, goal, duration, cat]);

  const filtersActive = !!search || goal !== 'All' || duration !== 'Any' || !!cat;
  const activeFilterCount =
    (goal !== 'All' ? 1 : 0) + (duration !== 'Any' ? 1 : 0) + (cat ? 1 : 0);

  // Preview-fallback: when active filters yield zero matches, fall back to the
  // unfiltered catalog rather than an empty state. The library is App-only —
  // showing the marketing preview is better than a dead end.
  const noMatches = !loading && filtered.length === 0 && filtersActive;
  const displayWorkouts = noMatches ? workouts : filtered;

  // Group the workouts so the Goal/Duration/Cat chips narrow each section in
  // place rather than swapping to a flat paginated list.
  const groupedByGoal = useMemo(() => {
    const groups: Record<Exclude<GoalKey, 'All'>, Workout[]> = {
      Strength: [], Cardio: [], Mobility: [], Stretching: [], Recovery: [], Morning: [], Evening: [],
    };
    displayWorkouts.forEach((w) => groups[classifyGoal(w)].push(w));
    return groups;
  }, [displayWorkouts]);

  const updateParam = useCallback((key: string, value: string) => {
    setSearchParams(prev => {
      const next = new URLSearchParams(prev);
      const isDefault =
        (key === 'goal' && value === 'All') ||
        (key === 'dur' && value === 'Any') ||
        (key === 'cat' && value === '') ||
        (key === 'q' && value === '');
      if (isDefault) {
        next.delete(key);
      } else {
        next.set(key, value);
      }
      next.delete('page');
      return next;
    }, { replace: true });
  }, [setSearchParams]);

  function clearAll() {
    setSearchParams({}, { replace: true });
  }

  /**
   * The three cards a section shows. Unfiltered ("All"), take one workout per
   * category in turn, Gym first then Home, so Strength isn't three 30-day
   * challenges. Then give each card the first frame from its own workout that
   * the row hasn't used yet, so no two cards share a photo (24 Nov 2026).
   */
  function pickRow(items: Workout[]): { w: Workout; thumb: ThumbnailSet | null }[] {
    let row = items.slice(0, 3);
    if (!cat) {
      const byCat = new Map<string, Workout[]>();
      for (const w of items) {
        if (!byCat.has(w.cat)) byCat.set(w.cat, []);
        byCat.get(w.cat)!.push(w);
      }
      const rank = (c: string) => (c === 'Gym' ? 0 : c === 'Home' ? 1 : 2);
      const queues = [...byCat.entries()]
        .sort((a, b) => rank(a[0]) - rank(b[0]))
        .map(([, list]) => list);
      row = [];
      for (let i = 0; row.length < 3 && queues.some((q) => i < q.length); i++) {
        for (const q of queues) if (i < q.length && row.length < 3) row.push(q[i]);
      }
    }
    const used = new Set<string>();
    return row.map((w) => {
      const options = workoutThumbCandidates(w, nameToSlug, exercises);
      const thumb = options.find((o) => !used.has(o.jpeg)) ?? options[0] ?? null;
      if (thumb) used.add(thumb.jpeg);
      return { w, thumb };
    });
  }

  function renderCard({ w, thumb: heroThumb }: { w: Workout; thumb: ThumbnailSet | null }) {
    const level = diffClass(w.diff) as DiffLevel;
    return (
      <Link key={w.id} to={`/workouts/${w.id}`} className="el-card wk-cover">
        <div className="wk-cover-media">
          <span className="wk-cover-emoji" aria-hidden="true">
            <EmojiIcon emoji={w.emoji || '🏋️'} size={28} />
          </span>
          <ThumbPicture
            thumb={heroThumb}
            loading="lazy"
            onError={(e) => (e.currentTarget.style.display = 'none')}
            className="wk-cover-img"
          />
          {/* Cover treatment drawn by the component over the real frame (THUMBNAIL-DESIGN-SYSTEM §2: un-branded
              masters, overlays rendered in UI). Same look as the @libo_training_club covers. */}
          <div className="wk-cover-shade" aria-hidden="true" />
          <PlayIcon />
          <div className="wk-cover-text">
            <span className="wk-cover-tag">{categoryBadgeLabel(w.cat)}</span>
            <span className="wk-cover-name font-display">{localizedWorkoutName(w, i18n.language)}</span>
            <span className="wk-cover-meta">
              <DifficultyBars level={level} label={diffLabel(w.diff)} />
              <span>{t('programLibrary.card.minutes', { count: w.dur })}</span>
            </span>
          </div>
        </div>
      </Link>
    );
  }

  return (
    <>
      <SiteNav />

      <main className="el-page">
        <div className="el-container">
          <nav aria-label={t('programLibrary.breadcrumbAria')} className="el-breadcrumb">
            <Link to="/">{t('programLibrary.breadcrumb.home')}</Link>
            <span className="el-breadcrumb-sep">&gt;</span>
            <span>{t('programLibrary.breadcrumb.resources')}</span>
            <span className="el-breadcrumb-sep">&gt;</span>
            <span>{t('programLibrary.breadcrumb.workouts')}</span>
          </nav>

          <div className="el-hero">
            <h1 className="font-display">{t('programLibrary.title')}</h1>
            <p>
              {filtersActive && filtered.length !== workouts.length
                ? t('programLibrary.subtitleFiltered', {
                    count: filtered.length,
                    total: workouts.length,
                    defaultValue: '{{count}} of {{total}} workouts',
                  })
                : t('programLibrary.subtitleAll', {
                    count: workouts.length,
                    defaultValue: '{{count}} guided workouts. Pick by goal, by time, or just browse.',
                  })}
            </p>
          </div>

          <div className="el-primary-bar">
            <div className="el-filter-row el-filter-row--primary">
              <div className="el-chips">
                {CAT_KEYS.map((c: CatKey) => {
                  const isAll = c === 'All';
                  const isActive = (cat || 'All') === c;
                  const softActive = isActive && isAll;
                  return (
                    <button
                      key={c}
                      type="button"
                      className={`el-chip ${isActive ? 'active' : ''}${softActive ? ' el-chip--soft' : ''}`}
                      aria-pressed={isActive}
                      onClick={() => updateParam('cat', isAll ? '' : c)}
                    >
                      {isAll
                        ? t('programLibrary.filters.catAll', { defaultValue: 'All' })
                        : categoryBadgeLabel(c)}
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              className="el-filters-toggle"
              aria-expanded={filtersOpen}
              aria-controls="el-filters"
              onClick={() => setFiltersOpen(o => !o)}
            >
              <span>
                {t('exerciseLibrary.filtersToggle', { defaultValue: 'Filters' })}
                {activeFilterCount > 0 && (
                  <span className="el-filters-toggle__count" aria-label="active filter count">
                    {activeFilterCount}
                  </span>
                )}
              </span>
              <span className="el-filters-toggle__chev" aria-hidden>▾</span>
            </button>
          </div>

          <div id="el-filters" className={`el-filters wk-filters ${filtersOpen ? 'el-filters--open' : ''}`}>
            <div className="el-filter-row">
              <span className="el-filter-label">{t('programLibrary.filters.goal', { defaultValue: 'Goal' })}</span>
              <div className="el-chips">
                {GOAL_KEYS.map((g) => {
                  const isActive = goal === g;
                  const softActive = isActive && g === 'All';
                  return (
                    <button
                      key={g}
                      className={`el-chip ${isActive ? 'active' : ''}${softActive ? ' el-chip--soft' : ''}`}
                      aria-pressed={isActive}
                      onClick={() => updateParam('goal', isActive ? 'All' : g)}
                    >
                      {goalLabel(g)}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="el-filter-row">
              <span className="el-filter-label">{t('programLibrary.filters.duration', { defaultValue: 'Duration' })}</span>
              <div className="el-chips">
                {DURATION_KEYS.map((d) => {
                  const isActive = duration === d;
                  const softActive = isActive && d === 'Any';
                  return (
                    <button
                      key={d}
                      className={`el-chip ${isActive ? 'active' : ''}${softActive ? ' el-chip--soft' : ''}`}
                      aria-pressed={isActive}
                      onClick={() => updateParam('dur', isActive ? 'Any' : d)}
                    >
                      {durationLabel(d)}
                    </button>
                  );
                })}
              </div>
            </div>
            {filtersActive && (
              <button type="button" className="wk-clear-filters" onClick={clearAll}>
                {t('common.clearFilters', { defaultValue: 'Clear filters' })}
              </button>
            )}
          </div>

          {loading && (
            <div className="el-empty">
              <div className="el-empty-icon" aria-hidden="true">
                <EmojiIcon icon={Hourglass} size={40} />
              </div>
              <p className="el-empty-text">{t('programLibrary.loading')}</p>
            </div>
          )}

          {!loading && loadError && (
            <div className="el-empty" role="alert">
              <p className="el-empty-text">{t('programLibrary.loadError')}</p>
              <button
                type="button"
                className="wk-clear-filters"
                onClick={() => { setLoading(true); setReloadKey((k) => k + 1); }}
              >
                {t('programLibrary.retry')}
              </button>
            </div>
          )}

          {!loading && !loadError && (
            <>
              {noMatches && (
                <div className="wk-preview-fallback" role="status">
                  {t('programLibrary.previewFallback')}
                </div>
              )}
              <div className="wk-groups">
                {(Object.keys(groupedByGoal) as Array<keyof typeof groupedByGoal>).map((g) => {
                  const items = groupedByGoal[g];
                  if (items.length === 0) return null;
                  return (
                    <section key={g} className="wk-group" aria-labelledby={`wk-group-${g}`}>
                      <header className="wk-group-header">
                        <h2 id={`wk-group-${g}`} className="wk-group-title font-display">{goalLabel(g)}</h2>
                      </header>
                      <div className="wk-group-grid">
                        {pickRow(items).map(renderCard)}
                      </div>
                    </section>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </main>

      <WorkoutsAppCTA />

      <SiteFooter />
    </>
  );
}
