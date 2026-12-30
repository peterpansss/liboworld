import { supabase } from './supabase';
import {
  assertValidUpload,
  safeExtensionForMime,
  MAX_IMAGE_BYTES,
  MAX_VIDEO_BYTES,
} from './uploadValidation';
import { isEntitledSubscription } from './entitlement';
import { parseTrainingStylesSummary, type TrainingStylesSummary } from './trainingStyles';

// ── Types ──────────────────────────────────────────────────────────────────

export type AdminUserRow = {
  id: string;
  email: string | null;
  signup_at: string | null;
  last_sign_in_at: string | null;
  name: string | null;
  goal: string | null;
  activity_level: string | null;
  experience: string | null;
  days_per_week: string | null;
  is_admin: boolean;
  profile_created_at: string | null;
  profile_updated_at: string | null;
  /**
   * The tier the user PURCHASED. `admin_users_view` selects this straight out
   * of `subscriptions.tier` with no expiry or status check, so a lapsed row
   * still reads 'pro' here — on purpose: it is what the webhooks re-activate
   * against, and it is the right default for the "Set tier" control.
   *
   * NEVER render this as the user's current plan. The app gates on
   * `isEntitled()` (libo-app-v2/src/types/index.ts), so a row whose
   * `subscription_expires_at` has passed is FREE on the phone while this
   * field still says 'pro'. Use {@link effectiveTier} for anything the
   * operator will read as "what this user has right now".
   */
  // 'training' since 8 Dec 2026: the training-only plan (rewards at Free level).
  tier: 'free' | 'training' | 'pro' | 'elite' | null;
  subscription_status: string | null;
  subscription_expires_at: string | null;
  points: number;
  tickets: number;
  workout_count: number;
  last_workout_at: string | null;
  banned_until: string | null;

  /**
   * Signup attribution — where this account came from. Columns on
   * `public.profiles`, surfaced through `admin_list_users`.
   *
   * Every field is BOTH optional and nullable, deliberately:
   *   - nullable because every account created before the attribution
   *     migration has nothing recorded, and most rows will read null for a
   *     long while;
   *   - optional because a panel build can be pointed at a database whose
   *     `admin_list_users` does not return these columns yet, in which case
   *     they arrive as `undefined`.
   *
   * Both cases mean exactly one thing to the UI: WE DO NOT KNOW. Render them
   * as unknown — never fall back to a guess (see `platformKey()` in
   * pages/admin/UsersPage.tsx).
   */
  /** Free text in the DB; 'ios' | 'android' | 'web' are the values we write. */
  signup_platform?: string | null;
  /**
   * True when `signup_platform` was DERIVED (e.g. back-filled from a user
   * agent or a purchase receipt) rather than reported by the client at signup.
   * An inferred platform must never be displayed as if it were measured —
   * it is a good guess, and operators segment and spend against this column.
   */
  signup_platform_inferred?: boolean | null;
  /** e.g. 'tiktok', 'referral', 'organic'. */
  signup_source?: string | null;
  signup_campaign?: string | null;
  signup_app_version?: string | null;
  signup_locale?: string | null;
  /**
   * The in-app "where did you hear about Libo?" answer (profiles.heard_about,
   * e.g. 'gym', 'friend', 'tiktok'). Not part of admin_users_view: merged in
   * by listUsers() from a separate profiles read. signup_source is the web
   * ad-attribution field and is empty for app signups.
   */
  heard_about?: string | null;
};

/**
 * PORT of `isEntitled()` in libo-app-v2/src/types/index.ts — keep byte-for-byte
 * equivalent in behaviour. This is the predicate the mobile app gates on, and
 * the whole point of having it here is that the admin panel answers the same
 * question the phone answers. If you change one, change both.
 *
 * Rules: an expiry in the past never grants access whatever the status says;
 * 'cancelled' needs a non-null FUTURE expiry; 'active'/'trialing' with a null
 * expiry are entitled (founding/comped grants legitimately have no expiry);
 * 'expired' is never entitled. An unparseable timestamp counts as "no expiry",
 * never as "expired" — a malformed field must not revoke a paying member.
 */
export { isEntitledSubscription, effectiveTier } from './entitlement';
export type { AdminTier } from './entitlement';

export type DashboardKpis = {
  total_users: number;
  workouts_today: number;
  workouts_7d: number;
  active_giveaways: number;
  tickets_issued_7d: number;
  points_awarded_7d: number;
  pro_subscribers: number;
  workouts_30d: number;
  /**
   * Computed client-side in fetchDashboardKpis() from the subscriptions table,
   * with the same entitlement rule as the users list (isEntitledSubscription).
   * pro_subscribers above counts gifted and trial rows as "Pro", so it is no
   * longer shown.
   */
  paying_subscribers?: number;
  trial_subscribers?: number;
  gifted_subscribers?: number;
};

/** Every app language, English first (libo-app-v2 src/i18n/index.ts). */
export const APP_LANGS = ['en', 'de', 'es', 'fr', 'pt', 'zh', 'ru', 'it', 'nl', 'pl', 'tr', 'id', 'ja', 'ko', 'hi', 'ar'] as const;
export type AppLang = (typeof APP_LANGS)[number];
export const APP_LANG_LABEL: Record<AppLang, string> = {
  en: 'English', de: 'German', es: 'Spanish', fr: 'French', pt: 'Portuguese', zh: 'Chinese', ru: 'Russian', it: 'Italian',
  nl: 'Dutch', pl: 'Polish', tr: 'Turkish', id: 'Indonesian', ja: 'Japanese', ko: 'Korean', hi: 'Hindi', ar: 'Arabic',
};

/** Every non-English app language: the ones with name_/setup_notes_ columns. */
export type TranslatedLang = Exclude<AppLang, 'en'>;
export const TRANSLATED_LANGS: readonly TranslatedLang[] = APP_LANGS.filter(
  (l): l is TranslatedLang => l !== 'en',
);
/**
 * Languages the admin voiceover button queues. Arabic is shipped but hidden in
 * the app, so it gets no voiceover from the button.
 */
export const VOICEOVER_LANGS: readonly AppLang[] = APP_LANGS.filter((l) => l !== 'ar');

/** `{prefix}{lang}` columns for every translated language, e.g. name_zh. */
type LangColumns<P extends string> = { [K in TranslatedLang as `${P}${K}`]?: string | null };

export type GiveawayTextField = 'title' | 'prize_description' | 'description';
/**
 * giveaways.translations (supabase-migration-giveaway-offer-translations.sql):
 * `{ _source: <English the translations were made from>, de: {...}, ... }`.
 * The app shows a translation only while the row's English still equals
 * `_source`, so an English edit shows as English until translated again.
 */
export type GiveawayTranslations = Partial<Record<string, Partial<Record<GiveawayTextField, string>>>>;

export type Giveaway = {
  id: string;
  title: string;
  description: string | null;
  prize_description: string;
  image_url: string | null;
  type: 'common' | 'premium' | 'elite';
  category: 'win' | 'buy';
  status: 'upcoming' | 'active' | 'drawing' | 'completed';
  tickets_per_entry: number;
  max_entries_per_user: number | null;
  winner_count: number;
  starts_at: string;
  ends_at: string;
  drawn_at: string | null;
  /**
   * When true, this giveaway is the headline prize on the public
   * /giveaway funnel page. Only one active giveaway should be featured
   * at a time; a database trigger auto-unfeatures others on save.
   */
  featured: boolean;
  /**
   * 'premium' = Premium draw: only Premium members are entered from the app;
   * the free route is the postal entry in the Official Giveaway Rules.
   * Optional because the column arrives with the reward-catalog migration;
   * a row read before it exists has no key at all.
   */
  min_tier?: 'free' | 'premium';
  /** 'membership' = automatic in-app entries (+ postal letters); set on the server. */
  entry_mode?: string;
  translations?: GiveawayTranslations;
  created_at: string;
};

export type GiveawayInput = Omit<Giveaway, 'id' | 'drawn_at' | 'created_at'>;

export type WorkoutLogRow = {
  id: string;
  user_id: string;
  user_name: string | null;
  user_email: string | null;
  workout_id: string;
  workout_name: string;
  /** MINUTES — the mobile app rounds before syncing to workout_logs. */
  duration: number;
  /** Real elapsed seconds from workout_sessions; absent until the
      activity-feed-duration-seconds migration runs, NULL for old logs. */
  duration_seconds?: number | null;
  exercise_count: number;
  emoji: string | null;
  date: string;
  created_at: string;
};

export type LeaderboardRow = {
  user_id: string;
  name: string | null;
  email: string | null;
  points: number;
  tickets: number;
  workout_count: number;
  total_minutes: number;
  total_volume_kg: number;
};

export type PointsLedgerRow = {
  id: string;
  user_id: string;
  amount: number;
  reason: string;
  reference_id: string | null;
  multiplier: number;
  base_amount: number;
  created_at: string;
};

export type TopWorkoutRow = { workout_name: string; count: number };

// ── Auth / session ─────────────────────────────────────────────────────────

export async function getCurrentUserIsAdmin(): Promise<boolean> {
  const { data: sessionData } = await supabase.auth.getSession();
  const uid = sessionData.session?.user.id;
  if (!uid) return false;
  const { data, error } = await supabase
    .from('profiles')
    .select('is_admin')
    .eq('id', uid)
    .maybeSingle();
  if (error) return false;
  return Boolean(data?.is_admin);
}

export async function signInAdmin(email: string, password: string) {
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  const isAdmin = await getCurrentUserIsAdmin();
  if (!isAdmin) {
    await supabase.auth.signOut();
    throw new Error('This account is not an admin.');
  }
}

export async function signOutAdmin() {
  await supabase.auth.signOut();
}

// ── Dashboard ──────────────────────────────────────────────────────────────

export async function fetchDashboardKpis(): Promise<DashboardKpis> {
  const { data, error } = await supabase.rpc('admin_dashboard_kpis');
  if (error) throw error;
  const kpis = data as DashboardKpis;
  try {
    const { data: subs, error: subsError } = await supabase
      .from('subscriptions')
      .select('user_id, tier, status, expires_at, platform, period_type')
      .neq('tier', 'free');
    if (subsError) throw subsError;
    let paying = 0;
    let trial = 0;
    let gifted = 0;
    for (const s of (subs ?? []) as {
      user_id: string | null;
      status: string | null;
      expires_at: string | null;
      platform: string | null;
      period_type: string | null;
    }[]) {
      // A deleted account leaves its row behind with no owner: nobody to count.
      if (s.user_id == null) continue;
      if (!isEntitledSubscription(s.status, s.expires_at)) continue;
      const period = (s.period_type ?? '').toUpperCase();
      if (period === 'TRIAL' || s.status === 'trialing') trial += 1;
      else if (
        period === 'PROMOTIONAL' ||
        s.platform == null ||
        s.platform === 'admin' ||
        s.platform === 'rc_promotional' ||
        // A real App Store / Google Play subscription always has an end date;
        // one without it was granted by hand.
        s.expires_at == null
      )
        gifted += 1;
      else paying += 1;
    }
    kpis.paying_subscribers = paying;
    kpis.trial_subscribers = trial;
    kpis.gifted_subscribers = gifted;
  } catch {
    /* tiles show '-' when the subscriptions read fails */
  }
  return kpis;
}

// ── Users ──────────────────────────────────────────────────────────────────

export async function listUsers(search: string | null, limit = 100, offset = 0): Promise<AdminUserRow[]> {
  const { data, error } = await supabase.rpc('admin_list_users', {
    p_search: search && search.length > 0 ? search : null,
    p_limit: limit,
    p_offset: offset,
  });
  if (error) throw error;
  const rows = (data ?? []) as AdminUserRow[];
  if (rows.length === 0) return rows;
  try {
    const { data: heard, error: heardError } = await supabase
      .from('profiles')
      .select('id, heard_about')
      .in('id', rows.map((r) => r.id))
      .not('heard_about', 'is', null);
    if (heardError) throw heardError;
    const byId = new Map(((heard ?? []) as { id: string; heard_about: string | null }[]).map((h) => [h.id, h.heard_about]));
    return rows.map((r) => ({ ...r, heard_about: byId.get(r.id) ?? null }));
  } catch {
    return rows;
  }
}

/**
 * Every matching user, fetched 200 at a time. A single listUsers call returns
 * the NEWEST N only, so pages that need the whole member base (Subscriptions,
 * giveaway names) must use this, not listUsers(null, 1000, 0).
 */
export async function listAllUsers(search: string | null = null): Promise<AdminUserRow[]> {
  const PAGE = 200;
  const all: AdminUserRow[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const rows = await listUsers(search, PAGE, offset);
    all.push(...rows);
    if (rows.length < PAGE || offset > 50000) break;
  }
  return all;
}

/** Codes a member came in with: in-app code, code gift, store offer code. */
export interface AdminUserCodes {
  referral: {
    code: string;
    code_type: string | null;
    offer_kind: string | null;
    referrer_name: string | null;
    converted_at: string;
  } | null;
  gift: {
    code: string;
    tier: string | null;
    days: number | null;
    status: string | null;
    expires_at: string | null;
  } | null;
  store_offer: {
    code: string;
    product_id: string | null;
    period_type: string | null;
    store: string | null;
    event_at: string | null;
  } | null;
  /**
   * Every in-app code the member used, oldest first: the one conversion
   * ('redeemed') plus creator codes added later ('unlock_only'). Missing until
   * supabase-migration-admin-user-codes-all.sql is applied on that database.
   */
  codes_used?: AdminUsedCode[];
  /** The member's own code and how many members used it. */
  shared_code?: { code: string; uses: number } | null;
  /** Points boost on subscriptions and where it most likely came from. */
  boost?: {
    multiplier: number;
    expires_at: string;
    active: boolean;
    source: 'code' | 'shared_code' | 'signup' | 'unknown';
    source_code: string | null;
  } | null;
}

export interface AdminUsedCode {
  code: string;
  code_type: string | null;
  offer_kind: string | null;
  referrer_name: string | null;
  used_at: string;
  how: 'redeemed' | 'unlock_only';
  boost_multiplier: number | null;
  boost_days: number | null;
}

export async function fetchUserCodes(userId: string): Promise<AdminUserCodes> {
  const { data, error } = await supabase.rpc('admin_user_codes', { p_user_id: userId });
  if (error) throw error;
  return (data ?? { referral: null, gift: null, store_offer: null }) as AdminUserCodes;
}

/** A member's entry on the paid cash challenge exceptions list. */
export interface CashChallengeAccess {
  /** On the exceptions list (cash_challenge_paid_overrides). */
  allowed: boolean;
  reason: string | null;
  created_at: string | null;
  /** What the challenge gate answers right now: a live, paid Premium/Elite OR a live one plus the exception. */
  can_enter: boolean;
}

export async function fetchCashChallengeAccess(userId: string): Promise<CashChallengeAccess> {
  const { data, error } = await supabase.rpc('admin_get_cash_challenge_access', { p_user_id: userId });
  if (error) throw error;
  return data as CashChallengeAccess;
}

export async function fetchUserTopWorkouts(userId: string, limit = 5): Promise<TopWorkoutRow[]> {
  const { data, error } = await supabase.rpc('admin_user_top_workouts', {
    p_user_id: userId,
    p_limit: limit,
  });
  if (error) throw error;
  return (data ?? []) as TopWorkoutRow[];
}

export async function fetchUserRecentWorkouts(userId: string, limit = 20): Promise<WorkoutLogRow[]> {
  const { data, error } = await supabase
    .from('workout_logs')
    .select('id, user_id, workout_id, workout_name, duration, exercise_count, emoji, date, created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []).map((r) => ({
    ...r,
    user_name: null,
    user_email: null,
  })) as WorkoutLogRow[];
}

export async function fetchUserPointsLedger(userId: string, limit = 50): Promise<PointsLedgerRow[]> {
  const { data, error } = await supabase
    .from('points_ledger')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as PointsLedgerRow[];
}

/**
 * UNGATED — only for unit tests that assert RPC shape. UI callers MUST use
 * {@link grantTicketsWithReauth}. The `_unsafe` suffix is the import-time
 * marker that this bypasses the re-auth gate.
 */
export async function grantTickets_unsafe(userId: string, amount: number, note?: string) {
  const { data, error } = await supabase.rpc('admin_grant_tickets', {
    p_user_id: userId,
    p_amount: amount,
    p_note: note ?? null,
  });
  if (error) throw error;
  if (!(data as { ok: boolean }).ok) throw new Error((data as { error: string }).error);
}

/** UNGATED — see {@link grantTickets_unsafe} comment. Use {@link adjustPointsWithReauth} from UI. */
export async function adjustPoints_unsafe(userId: string, amount: number, note?: string) {
  const { data, error } = await supabase.rpc('admin_adjust_points', {
    p_user_id: userId,
    p_amount: amount,
    p_note: note ?? null,
  });
  if (error) throw error;
  if (!(data as { ok: boolean }).ok) throw new Error((data as { error: string }).error);
}

/** UNGATED — see {@link grantTickets_unsafe} comment. Use {@link setSubscriptionTierWithReauth} from UI. */
export async function setSubscriptionTier_unsafe(userId: string, tier: 'free' | 'training' | 'pro' | 'elite', expiresAt?: string | null) {
  const { data, error } = await supabase.rpc('admin_set_subscription_tier', {
    p_user_id: userId,
    p_tier: tier,
    p_expires_at: expiresAt ?? null,
  });
  if (error) throw error;
  if (!(data as { ok: boolean }).ok) throw new Error((data as { error: string }).error);
}

/** UNGATED — see {@link grantTickets_unsafe} comment. Use {@link setCashChallengeAccessWithReauth} from UI. */
export async function setCashChallengeAccess_unsafe(userId: string, allowed: boolean, reason?: string) {
  const { data, error } = await supabase.rpc('admin_set_cash_challenge_access', {
    p_user_id: userId,
    p_allowed: allowed,
    p_reason: reason ?? null,
  });
  if (error) throw error;
  if (!(data as { ok: boolean }).ok) throw new Error((data as { error: string }).error);
}

/** UNGATED — see {@link grantTickets_unsafe} comment. Use {@link setUserAdminFlagWithReauth} from UI. */
export async function setUserAdminFlag_unsafe(userId: string, isAdmin: boolean) {
  const { data, error } = await supabase.rpc('admin_set_user_admin_flag', {
    p_user_id: userId,
    p_is_admin: isAdmin,
  });
  if (error) throw error;
  if (!(data as { ok: boolean }).ok) throw new Error((data as { error: string }).error);
}

/** UNGATED — see {@link grantTickets_unsafe} comment. Use {@link setUserBannedWithReauth} from UI. */
export async function setUserBanned_unsafe(userId: string, banned: boolean) {
  const { data, error } = await supabase.rpc('admin_set_user_banned', {
    p_user_id: userId,
    p_banned: banned,
  });
  if (error) throw error;
  if (!(data as { ok: boolean }).ok) throw new Error((data as { error: string }).error);
}

/**
 * UNGATED — see {@link grantTickets_unsafe} comment. Use {@link deleteUserWithReauth} from UI.
 * Hard-deletes the user from auth.users; all their data cascades away and the
 * email is freed for re-signup. Irreversible.
 */
export async function deleteUser_unsafe(userId: string) {
  const { data, error } = await supabase.rpc('admin_delete_user', {
    p_user_id: userId,
  });
  if (error) throw error;
  if (!(data as { ok: boolean }).ok) throw new Error((data as { error: string }).error);
}

// ── Leaderboard ────────────────────────────────────────────────────────────

export async function fetchLeaderboard(limit = 100): Promise<LeaderboardRow[]> {
  const { data, error } = await supabase.rpc('admin_leaderboard', { p_limit: limit });
  if (error) throw error;
  return (data ?? []) as LeaderboardRow[];
}

// ── Giveaways ──────────────────────────────────────────────────────────────

export type GiveawayListRow = Giveaway & {
  /** Rows in giveaway_entries. Membership rounds only write these at the draw. */
  entry_count: number;
  /** Membership rounds: members in the round (auto-joined by a points workout since 9 Dec 2026, or opened the giveaway screen). */
  joined_count: number | null;
  /**
   * Membership rounds: joined members with a points-earning workout inside the
   * round, the same rule as _giveaway_workout_done(). These are the people who
   * get entries when the round closes.
   */
  qualified_count: number | null;
};

/** One member in a membership round, for the admin member list. */
export type GiveawayMemberRow = {
  user_id: string;
  name: string | null;
  email: string | null;
  joined_at: string | null;
  country: string | null;
  /** Points-earning workouts inside the round window. */
  workouts_in_round: number;
  /** Same rule as _giveaway_workout_done(): at least one such workout. */
  qualified: boolean;
};

/**
 * Who is in a membership round and who already qualifies. Since 9 Dec 2026 a
 * points-earning workout joins automatically, so "joined" = auto-joined by a
 * workout or opened the giveaway screen. Staff are excluded from the draw but
 * shown here if present, marked by the caller.
 */
export async function listGiveawayMembers(g: Pick<Giveaway, 'id' | 'starts_at' | 'ends_at'>): Promise<GiveawayMemberRow[]> {
  const { data: parts, error } = await supabase
    .from('giveaway_participants')
    .select('user_id, joined_at, country')
    .eq('giveaway_id', g.id)
    .order('joined_at', { ascending: false });
  if (error) throw error;
  const rows = (parts ?? []) as { user_id: string; joined_at: string | null; country: string | null }[];
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.user_id);

  const workouts = new Map<string, number>();
  const { data: done, error: doneError } = await supabase
    .from('points_ledger')
    .select('user_id')
    .in('user_id', ids)
    .eq('reason', 'workout_complete')
    .gt('amount', 0)
    .gte('created_at', g.starts_at)
    .lt('created_at', g.ends_at);
  if (doneError) throw doneError;
  for (const d of (done ?? []) as { user_id: string }[]) workouts.set(d.user_id, (workouts.get(d.user_id) ?? 0) + 1);

  const who = new Map<string, { name: string | null; email: string | null }>();
  try {
    // Whole member base, not just the newest 1,000 (older entrants showed blank).
    const users = await listAllUsers();
    for (const u of users) who.set(u.id, { name: u.name, email: u.email });
  } catch {
    /* fall through to the profiles lookup below */
  }
  const missing = ids.filter((id) => !who.has(id));
  if (missing.length > 0) {
    const { data: profs } = await supabase.from('profiles').select('id, name').in('id', missing);
    for (const p of (profs ?? []) as { id: string; name: string | null }[]) who.set(p.id, { name: p.name, email: null });
  }

  return rows.map((r) => {
    const n = workouts.get(r.user_id) ?? 0;
    return {
      user_id: r.user_id,
      name: who.get(r.user_id)?.name ?? null,
      email: who.get(r.user_id)?.email ?? null,
      joined_at: r.joined_at,
      country: r.country,
      workouts_in_round: n,
      qualified: n > 0,
    };
  });
}

export async function listGiveaways(): Promise<GiveawayListRow[]> {
  const { data, error } = await supabase
    .from('giveaways')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw error;
  const rows = (data ?? []) as (Giveaway & { entry_mode?: string | null })[];

  return Promise.all(
    rows.map(async (g) => {
      const { count } = await supabase
        .from('giveaway_entries')
        .select('*', { count: 'exact', head: true })
        .eq('giveaway_id', g.id);
      const base = { ...g, entry_count: count ?? 0, joined_count: null, qualified_count: null };
      if (g.entry_mode !== 'membership') return base;
      try {
        const { data: parts, error: partsError } = await supabase
          .from('giveaway_participants')
          .select('user_id')
          .eq('giveaway_id', g.id);
        if (partsError) throw partsError;
        const ids = ((parts ?? []) as { user_id: string }[]).map((p) => p.user_id);
        let qualified = 0;
        if (ids.length > 0) {
          const { data: done, error: doneError } = await supabase
            .from('points_ledger')
            .select('user_id')
            .in('user_id', ids)
            .eq('reason', 'workout_complete')
            .gt('amount', 0)
            .gte('created_at', g.starts_at)
            .lt('created_at', g.ends_at);
          if (doneError) throw doneError;
          qualified = new Set(((done ?? []) as { user_id: string }[]).map((d) => d.user_id)).size;
        }
        return { ...base, joined_count: ids.length, qualified_count: qualified };
      } catch {
        return base;
      }
    })
  );
}

/**
 * Machine-translate admin texts into the 15 other app languages (edge
 * function admin_translate, Claude). Returns `{ de: {...}, ..., ar: {...} }`;
 * nothing is saved until the admin saves the form.
 */
export async function translateTexts(fields: Record<string, string>): Promise<Record<string, Record<string, string>>> {
  const { data, error } = await supabase.functions.invoke('admin_translate', { body: { fields } });
  if (error) {
    let code = error.message;
    try {
      const body = await (error as { context?: Response }).context?.json();
      if (body?.error) code = body.error;
    } catch {
      /* keep the generic message */
    }
    throw new Error(code === 'not_admin' ? 'Translation needs an admin session with 2-step login.' : `Translation failed (${code}).`);
  }
  return (data as { translations: Record<string, Record<string, string>> }).translations;
}

/**
 * Fill a workout's EMPTY translated names from its English name (edge function
 * translate-exercise, `workout_id` mode). Writes straight to the workouts row
 * and never overwrites a name that is already set. Returns the columns it
 * filled, e.g. `{ name_zh: '胸部：杠铃基础' }`.
 */
export async function translateWorkoutNames(workoutId: string): Promise<Record<string, string>> {
  const { data, error } = await supabase.functions.invoke('translate-exercise', { body: { workout_id: workoutId } });
  if (error) {
    let code = error.message;
    try {
      const body = await (error as { context?: Response }).context?.json();
      if (body?.error) code = body.error;
    } catch {
      /* keep the generic message */
    }
    throw new Error(`Translation failed (${code}).`);
  }
  return ((data as { names?: Record<string, string> })?.names ?? {}) as Record<string, string>;
}

export async function createGiveaway(input: GiveawayInput): Promise<Giveaway> {
  const { data, error } = await supabase.from('giveaways').insert(input).select().single();
  if (error) throw error;
  return data as Giveaway;
}

export async function updateGiveaway(id: string, input: Partial<GiveawayInput>): Promise<Giveaway> {
  const { data, error } = await supabase.from('giveaways').update(input).eq('id', id).select().single();
  if (error) throw error;
  return data as Giveaway;
}

/** UNGATED — UI callers must use {@link deleteGiveawayWithReauth}. */
export async function deleteGiveaway_unsafe(id: string) {
  const { error } = await supabase.from('giveaways').delete().eq('id', id);
  if (error) throw error;
}

/** UNGATED — UI callers must use {@link drawGiveawayWinnersWithReauth}. */
export async function drawGiveawayWinners_unsafe(giveawayId: string): Promise<number> {
  const { data, error } = await supabase.rpc('draw_giveaway_winners', { p_giveaway_id: giveawayId });
  if (error) throw error;
  const r = data as { ok: boolean; winners_drawn?: number; error?: string };
  if (!r.ok) throw new Error(r.error ?? 'draw_failed');
  return r.winners_drawn ?? 0;
}

/**
 * One giveaway winner as the admin sees it. `prize_claim_data` (bank / payee
 * details) is deliberately NOT selected: the overview only says whether a
 * claim was submitted; the details stay on the Payouts page.
 */
export type GiveawayWinnerRow = {
  id: string;
  giveaway_id: string;
  user_id: string;
  name: string | null;
  email: string | null;
  created_at: string | null;
  prize_claimed: boolean | null;
  prize_claimed_at: string | null;
  status: 'pending_claim' | 'verifying' | 'paid' | 'forfeited' | null;
  claim_deadline: string | null;
  payout_id: string | null;
  forfeited_at: string | null;
  forfeit_reason: string | null;
  draw_number: number | null;
  replaces_winner_id: string | null;
  replacement_drawn_at: string | null;
  replacement_winner_id: string | null;
  redraw_result: string | null;
  /** When the winner email went out (Send winner email). Null = not sent yet, the win stays hidden in the app. */
  notified_at: string | null;
  seen_at: string | null;
  /** Number the winner left for the surprise call (winner_call_phones, E.164), if any. */
  call_phone: string | null;
  /** From the linked challenge_payouts row (kind='giveaway'), if any. */
  payout_status: ChallengePayoutStatus | null;
  payout_reference: string | null;
  payout_method: ChallengePayoutMethod | null;
  paid_at: string | null;
};

const WINNER_COLUMNS =
  'id, giveaway_id, user_id, created_at, prize_claimed, prize_claimed_at, status, claim_deadline, payout_id, ' +
  'forfeited_at, forfeit_reason, draw_number, replaces_winner_id, replacement_drawn_at, replacement_winner_id, ' +
  'redraw_result, notified_at, seen_at';

/** Names + emails for a set of user ids, via admin_list_users (whole base), profiles as fallback. */
async function namesFor(ids: string[]): Promise<Map<string, { name: string | null; email: string | null }>> {
  const who = new Map<string, { name: string | null; email: string | null }>();
  if (ids.length === 0) return who;
  try {
    const users = await listAllUsers();
    const wanted = new Set(ids);
    for (const u of users) if (wanted.has(u.id)) who.set(u.id, { name: u.name, email: u.email });
  } catch {
    /* fall through to the profiles lookup below */
  }
  const missing = ids.filter((id) => !who.has(id));
  if (missing.length > 0) {
    const { data: profs } = await supabase.from('profiles').select('id, name').in('id', missing);
    for (const p of (profs ?? []) as { id: string; name: string | null }[]) who.set(p.id, { name: p.name, email: null });
  }
  return who;
}

/**
 * Call numbers winners left for the surprise call (public.winner_call_phones,
 * admin-readable via RLS). Non-fatal: if the read fails the winners still load,
 * just without numbers.
 */
async function callPhonesFor(ids: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (ids.length === 0) return out;
  try {
    const { data, error } = await supabase.from('winner_call_phones').select('user_id, phone').in('user_id', ids);
    if (error) return out;
    for (const r of (data ?? []) as { user_id: string; phone: string | null }[]) {
      if (r.phone) out.set(r.user_id, r.phone);
    }
  } catch {
    /* no numbers shown */
  }
  return out;
}

/**
 * Readable winners for the given rounds, keyed by giveaway id, oldest draw
 * first. Payout state comes from admin_list_payouts; if that RPC fails the
 * winners still load, without payout columns.
 */
export async function listWinnersForGiveaways(giveawayIds: string[]): Promise<Map<string, GiveawayWinnerRow[]>> {
  const out = new Map<string, GiveawayWinnerRow[]>();
  if (giveawayIds.length === 0) return out;
  const { data, error } = await supabase
    .from('giveaway_winners')
    .select(WINNER_COLUMNS)
    .in('giveaway_id', giveawayIds)
    .order('draw_number', { ascending: true })
    .order('created_at', { ascending: true });
  if (error) throw error;
  const raw = (data ?? []) as unknown as Omit<
    GiveawayWinnerRow,
    'name' | 'email' | 'call_phone' | 'payout_status' | 'payout_reference' | 'payout_method' | 'paid_at'
  >[];
  if (raw.length === 0) return out;

  const userIds = [...new Set(raw.map((w) => w.user_id))];
  const phones = await callPhonesFor(userIds);

  const payouts = new Map<string, ChallengePayoutRow>();
  try {
    for (const p of await listChallengePayouts(null)) {
      if (p.giveaway_winner_id) payouts.set(p.giveaway_winner_id, p);
    }
  } catch {
    /* payout columns stay empty */
  }

  const who = await namesFor(userIds);
  for (const w of raw) {
    const p = payouts.get(w.id) ?? null;
    const row: GiveawayWinnerRow = {
      ...w,
      name: who.get(w.user_id)?.name ?? null,
      email: who.get(w.user_id)?.email ?? null,
      call_phone: phones.get(w.user_id) ?? null,
      payout_status: p?.status ?? null,
      payout_reference: p?.payment_reference ?? null,
      payout_method: p?.payment_method ?? null,
      paid_at: p?.paid_at ?? null,
    };
    const list = out.get(w.giveaway_id) ?? [];
    list.push(row);
    out.set(w.giveaway_id, list);
  }
  return out;
}

export async function listGiveawayWinners(giveawayId: string): Promise<GiveawayWinnerRow[]> {
  return (await listWinnersForGiveaways([giveawayId])).get(giveawayId) ?? [];
}

export type GiveawayWinnerEmailErrorCode = 'not_admin' | 'not_pending' | 'already_sent' | 'send_failed' | 'unknown';

/** A failed Send winner email call, with the edge function's error code. */
export class GiveawayWinnerEmailError extends Error {
  code: GiveawayWinnerEmailErrorCode;
  notifiedAt: string | null;
  constructor(code: GiveawayWinnerEmailErrorCode, message: string, notifiedAt: string | null = null) {
    super(message);
    this.name = 'GiveawayWinnerEmailError';
    this.code = code;
    this.notifiedAt = notifiedAt;
  }
}

export type GiveawayWinnerEmailResult = { notified_at: string; claim_deadline: string };

const KNOWN_WINNER_EMAIL_ERRORS: GiveawayWinnerEmailErrorCode[] = ['not_admin', 'not_pending', 'already_sent', 'send_failed'];

/**
 * UNGATED — UI callers must use {@link sendGiveawayWinnerEmailWithReauth}.
 * Calls the giveaway_winner_email edge function: emails the winner and starts
 * their 7-day claim window (resend: true restarts it).
 */
export async function sendGiveawayWinnerEmail_unsafe(
  winnerId: string,
  resend = false,
): Promise<GiveawayWinnerEmailResult> {
  const { data, error } = await supabase.functions.invoke('giveaway_winner_email', {
    body: resend ? { winner_id: winnerId, resend: true } : { winner_id: winnerId },
  });
  if (error) {
    let code: GiveawayWinnerEmailErrorCode = 'unknown';
    let notifiedAt: string | null = null;
    let raw = error.message;
    try {
      const body = (await (error as { context?: Response }).context?.json()) as
        | { error?: string; notified_at?: string }
        | undefined;
      if (body?.error) {
        raw = body.error;
        if ((KNOWN_WINNER_EMAIL_ERRORS as string[]).includes(body.error)) code = body.error as GiveawayWinnerEmailErrorCode;
      }
      notifiedAt = body?.notified_at ?? null;
    } catch {
      /* keep the generic message */
    }
    throw new GiveawayWinnerEmailError(code, raw, notifiedAt);
  }
  const r = data as { ok?: boolean; notified_at?: string; claim_deadline?: string; error?: string } | null;
  if (!r?.ok || !r.notified_at || !r.claim_deadline) {
    const c = r?.error && (KNOWN_WINNER_EMAIL_ERRORS as string[]).includes(r.error) ? (r.error as GiveawayWinnerEmailErrorCode) : 'unknown';
    throw new GiveawayWinnerEmailError(c, r?.error ?? 'unexpected_response');
  }
  return { notified_at: r.notified_at, claim_deadline: r.claim_deadline };
}

export type PastGiveawayRow = Giveaway & {
  /** Members with an entry row (written at the draw for membership rounds). */
  entrant_count: number;
  /** Sum of ticket_count over the entry rows. */
  ticket_count: number;
  winners: GiveawayWinnerRow[];
};

/** Every ended round (completed, or end date in the past), newest end first, with its winners. */
export async function listPastGiveaways(now: Date = new Date()): Promise<PastGiveawayRow[]> {
  const { data, error } = await supabase
    .from('giveaways')
    .select('*')
    .or(`status.eq.completed,ends_at.lt."${now.toISOString()}"`)
    .order('ends_at', { ascending: false });
  if (error) throw error;
  const rounds = (data ?? []) as Giveaway[];
  if (rounds.length === 0) return [];
  const ids = rounds.map((g) => g.id);

  const entrants = new Map<string, Set<string>>();
  const tickets = new Map<string, number>();
  const PAGE = 1000;
  for (let from = 0; ; from += PAGE) {
    const { data: ents, error: entError } = await supabase
      .from('giveaway_entries')
      .select('giveaway_id, user_id, ticket_count')
      .in('giveaway_id', ids)
      .order('id', { ascending: true })
      .range(from, from + PAGE - 1);
    if (entError) throw entError;
    const page = (ents ?? []) as { giveaway_id: string; user_id: string; ticket_count: number | null }[];
    for (const e of page) {
      if (!entrants.has(e.giveaway_id)) entrants.set(e.giveaway_id, new Set());
      entrants.get(e.giveaway_id)!.add(e.user_id);
      tickets.set(e.giveaway_id, (tickets.get(e.giveaway_id) ?? 0) + (e.ticket_count ?? 0));
    }
    if (page.length < PAGE || from > 100000) break;
  }

  const winners = await listWinnersForGiveaways(ids);
  return rounds.map((g) => ({
    ...g,
    entrant_count: entrants.get(g.id)?.size ?? 0,
    ticket_count: tickets.get(g.id) ?? 0,
    winners: winners.get(g.id) ?? [],
  }));
}

// ── Giveaway free entry by post (membership rounds) ────────────────────────
// One letter = one entry; what counts is the member's gap to a Premium member
// with the same loyalty months (Free 2 + 2/month, max 26), received before the
// round closes. The server checks account, staff, country and the cap
// (supabase-migration-giveaway-postal-entries.sql).

export type PostalEntry = {
  id: string;
  email: string;
  received_on: string;
  country: string;
  note: string | null;
  created_at: string;
};

const POSTAL_ERRORS: Record<string, string> = {
  not_authorized: 'Not authorised.',
  giveaway_not_found: 'Round not found (postal entries only work on membership rounds).',
  round_already_drawn: 'This round has already been drawn.',
  received_outside_round: 'The letter must arrive between the round\'s start and end date.',
  country_required: 'Enter the sender\'s country as a 2-letter code (e.g. DE).',
  country_restricted: 'The sender\'s country is excluded from giveaways.',
  account_not_found: 'No Libo account with that email.',
  staff_ineligible: 'Staff accounts cannot enter.',
  cap_reached: 'This member already has 26 letters in this round (the most that can ever count).',
  entry_not_found: 'Entry not found.',
};

function postalError(code: string | undefined): Error {
  return new Error((code && POSTAL_ERRORS[code]) ?? code ?? 'postal_entry_failed');
}

export async function listPostalEntries(giveawayId: string): Promise<PostalEntry[]> {
  const { data, error } = await supabase.rpc('admin_list_postal_entries', { p_giveaway_id: giveawayId });
  if (error) throw error;
  return (data ?? []) as PostalEntry[];
}

export async function recordPostalEntry(input: {
  giveawayId: string;
  email: string;
  receivedOn: string;
  country: string;
  note?: string;
}): Promise<{ letters: number; counting: number }> {
  const { data, error } = await supabase.rpc('admin_record_postal_entry', {
    p_giveaway_id: input.giveawayId,
    p_email: input.email,
    p_received_on: input.receivedOn,
    p_country: input.country,
    p_note: input.note ?? null,
  });
  if (error) throw error;
  const r = data as { ok: boolean; postal_entries?: number; counting_now?: number; error?: string };
  if (!r.ok) throw postalError(r.error);
  return { letters: r.postal_entries ?? 0, counting: r.counting_now ?? 0 };
}

export async function deletePostalEntry(entryId: string): Promise<void> {
  const { data, error } = await supabase.rpc('admin_delete_postal_entry', { p_entry_id: entryId });
  if (error) throw error;
  const r = data as { ok: boolean; error?: string };
  if (!r.ok) throw postalError(r.error);
}

/**
 * Cache lifetime for Storage objects whose KEY IS UNIQUE PER UPLOAD
 * (`crypto.randomUUID()` + `upsert: false`), so the bytes behind a given URL
 * can never change — one year, the HTTP maximum anyone honours.
 *
 * SECONDS AS A STRING is the only shape Supabase accepts; supabase-js expands
 * it to `cache-control: public, max-age=31536000` on the stored object. It
 * cannot express `immutable`. Omitting the option entirely makes Supabase
 * default to `no-cache`, which means every view re-downloads the whole file
 * with no browser, app or Cloudflare cache — measured on exercise thumbnails
 * 2026-10-07 (~72 KB re-fetched on every single exercise open).
 *
 * ONLY for unique-per-upload keys. A key that is overwritten in place needs a
 * cache-busting stamp on the consuming URL before it can take a lifetime like
 * this, or a long TTL strands the old bytes for a year.
 */
const IMMUTABLE_UPLOAD_CACHE_CONTROL = '31536000';

/**
 * Browser-side resize before upload. Phone photos are 2-5 MB at 4032×3024;
 * giveaway cards render at ~400 px wide on mobile (~1200 px at 3× retina),
 * so anything over ~1600 px is wasted bandwidth. We re-encode to JPEG q=85
 * at max-width 1600 — that's the headroom-friendly sweet spot:
 *   • visually indistinguishable from the original at card sizes
 *   • future-proof for tablet / large-screen rendering
 *   • typical 3 MB upload becomes ~120-250 KB (still 15-25× smaller)
 * Solves Supabase Free-plan storage slowness without paying for Pro image
 * transforms.
 */
async function resizeForUpload(file: File, maxWidth = 1600, quality = 0.85): Promise<Blob> {
  // GIFs would lose animation through canvas; pass through untouched.
  if (file.type === 'image/gif') return file;

  const bitmap = await createImageBitmap(file);
  const scale = bitmap.width > maxWidth ? maxWidth / bitmap.width : 1;
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    bitmap.close();
    return file; // canvas unavailable (extremely rare) — fall back to raw upload
  }
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();

  const blob: Blob | null = await new Promise((resolve) => {
    canvas.toBlob((b) => resolve(b), 'image/jpeg', quality);
  });
  return blob ?? file;
}

export async function uploadGiveawayImage(file: File): Promise<string> {
  // Client-side validation BEFORE resize: rejects oversized / wrong-type /
  // empty files before bytes go on the wire. Bucket-level constraints + RLS
  // policies are the authoritative gate (see supabase-migration-storage-policies.sql).
  assertValidUpload(file, { kind: 'image', maxBytes: MAX_IMAGE_BYTES });
  const resized = await resizeForUpload(file);
  // Always store as .jpg since resizeForUpload re-encodes to JPEG (except GIF).
  const ext = resized.type === 'image/gif' ? 'gif' : 'jpg';
  const path = `${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from('giveaway-images').upload(path, resized, {
    upsert: false,
    contentType: resized.type,
    // Fresh UUID per upload (`upsert: false`), so these bytes are immutable —
    // a replacement image gets a new key and a new URL on the giveaway row.
    cacheControl: IMMUTABLE_UPLOAD_CACHE_CONTROL,
  });
  if (error) throw error;
  const { data } = supabase.storage.from('giveaway-images').getPublicUrl(path);
  return data.publicUrl;
}

// ── Activity feed ──────────────────────────────────────────────────────────

export type ActivityFilters = {
  from?: string | null;
  to?: string | null;
  userId?: string | null;
  workoutName?: string | null;
  limit?: number;
  offset?: number;
};

export async function fetchActivityFeed(filters: ActivityFilters = {}): Promise<WorkoutLogRow[]> {
  const { data, error } = await supabase.rpc('admin_activity_feed', {
    p_from: filters.from ?? null,
    p_to: filters.to ?? null,
    p_user_id: filters.userId ?? null,
    p_workout_name: filters.workoutName ?? null,
    p_limit: filters.limit ?? 200,
    p_offset: filters.offset ?? 0,
  });
  if (error) throw error;
  return (data ?? []) as WorkoutLogRow[];
}

/** Exact number of logged workouts since a moment (site-wide, not capped by a page size). */
export async function countWorkoutLogsSince(sinceIso: string): Promise<number> {
  const { count, error } = await supabase
    .from('workout_logs')
    .select('id', { count: 'exact', head: true })
    .gte('created_at', sinceIso);
  if (error) throw error;
  return count ?? 0;
}

export async function fetchDistinctWorkoutNames(): Promise<string[]> {
  const { data, error } = await supabase
    .from('workout_logs')
    .select('workout_name')
    .limit(1000);
  if (error) throw error;
  const set = new Set((data ?? []).map((r) => r.workout_name));
  return Array.from(set).sort();
}

// ── Content overrides (exercises + workouts) ──────────────────────────────

export type ExerciseOverride = {
  id: string;
  patch: Record<string, unknown>;
  updated_at: string;
  updated_by: string | null;
};

export type WorkoutOverride = {
  id: string;
  patch: Record<string, unknown>;
  updated_at: string;
  updated_by: string | null;
};

export async function listExerciseOverrides(): Promise<ExerciseOverride[]> {
  const { data, error } = await supabase
    .from('exercise_overrides')
    .select('*')
    .order('updated_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as ExerciseOverride[];
}

export async function listWorkoutOverrides(): Promise<WorkoutOverride[]> {
  const { data, error } = await supabase
    .from('workout_overrides')
    .select('*')
    .order('updated_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as WorkoutOverride[];
}

export async function upsertExerciseOverride(id: string, patch: Record<string, unknown>) {
  const { data, error } = await supabase.rpc('admin_upsert_exercise_override', {
    p_id: id,
    p_patch: patch,
  });
  if (error) throw error;
  const r = data as { ok: boolean; error?: string };
  if (!r.ok) throw new Error(r.error ?? 'upsert_failed');
}

export async function replaceExerciseOverride(id: string, patch: Record<string, unknown>) {
  const { data, error } = await supabase.rpc('admin_replace_exercise_override', {
    p_id: id,
    p_patch: patch,
  });
  if (error) throw error;
  const r = data as { ok: boolean; error?: string };
  if (!r.ok) throw new Error(r.error ?? 'replace_failed');
}

/** UNGATED — UI callers must use {@link deleteExerciseOverrideWithReauth}. */
export async function deleteExerciseOverride_unsafe(id: string) {
  const { data, error } = await supabase.rpc('admin_delete_exercise_override', { p_id: id });
  if (error) throw error;
  const r = data as { ok: boolean; error?: string };
  if (!r.ok) throw new Error(r.error ?? 'delete_failed');
}

export async function upsertWorkoutOverride(id: string, patch: Record<string, unknown>) {
  const { data, error } = await supabase.rpc('admin_upsert_workout_override', {
    p_id: id,
    p_patch: patch,
  });
  if (error) throw error;
  const r = data as { ok: boolean; error?: string };
  if (!r.ok) throw new Error(r.error ?? 'upsert_failed');
}

export async function replaceWorkoutOverride(id: string, patch: Record<string, unknown>) {
  const { data, error } = await supabase.rpc('admin_replace_workout_override', {
    p_id: id,
    p_patch: patch,
  });
  if (error) throw error;
  const r = data as { ok: boolean; error?: string };
  if (!r.ok) throw new Error(r.error ?? 'replace_failed');
}

/** UNGATED — UI callers must use {@link deleteWorkoutOverrideWithReauth}. */
export async function deleteWorkoutOverride_unsafe(id: string) {
  const { data, error } = await supabase.rpc('admin_delete_workout_override', { p_id: id });
  if (error) throw error;
  const r = data as { ok: boolean; error?: string };
  if (!r.ok) throw new Error(r.error ?? 'delete_failed');
}

/**
 * Creator intro clip for a workout (admin Workouts → Creator box). Public bucket
 * `workout-intros` (supabase-migration-admin-creator-fields.sql); the media-worker
 * webhook ignores it, so the file is served exactly as uploaded — edit it first
 * (1080×1920, H.264, voice loud enough). Fresh UUID per upload, so a replacement
 * gets a new URL and no cache serves the old clip.
 */
export async function uploadWorkoutIntroVideo(file: File): Promise<string> {
  assertValidUpload(file, { kind: 'video', maxBytes: MAX_VIDEO_BYTES });
  const path = `${crypto.randomUUID()}.mp4`;
  const { error } = await supabase.storage.from('workout-intros').upload(path, file, {
    upsert: false,
    contentType: 'video/mp4',
    cacheControl: IMMUTABLE_UPLOAD_CACHE_CONTROL,
  });
  if (error) throw error;
  const { data } = supabase.storage.from('workout-intros').getPublicUrl(path);
  return data.publicUrl;
}

/**
 * Custom workout cover (admin Workouts → Creator box). Public bucket `workout-covers`;
 * resized/re-encoded like giveaway images. Fresh UUID per upload.
 */
export async function uploadWorkoutCover(file: File): Promise<string> {
  assertValidUpload(file, { kind: 'image', maxBytes: MAX_IMAGE_BYTES });
  const resized = await resizeForUpload(file);
  const path = `${crypto.randomUUID()}.jpg`;
  const { error } = await supabase.storage.from('workout-covers').upload(path, resized, {
    upsert: false,
    contentType: resized.type === 'image/gif' ? 'image/jpeg' : resized.type,
    cacheControl: IMMUTABLE_UPLOAD_CACHE_CONTROL,
  });
  if (error) throw error;
  const { data } = supabase.storage.from('workout-covers').getPublicUrl(path);
  return data.publicUrl;
}

export async function uploadExerciseVideo(file: File): Promise<string> {
  // Validate first (size, MIME allowlist incl. video/quicktime).
  assertValidUpload(file, { kind: 'video', maxBytes: MAX_VIDEO_BYTES });
  // The exercise-videos bucket only allows video/mp4, but iPhone/QuickTime
  // recordings come in as video/quicktime (.mov). Both formats share the
  // ISO BMFF container, so we always store as .mp4 with mime video/mp4 —
  // browsers and downstream ffmpeg handle either input transparently.
  const path = `${crypto.randomUUID()}.mp4`;
  const { error } = await supabase.storage.from('exercise-videos').upload(path, file, {
    upsert: false,
    contentType: 'video/mp4',
    // Fresh UUID per upload (`upsert: false`): the key never carries different
    // bytes, and a re-shoot uploads to a new key. Matters more here than for
    // thumbnails — an un-cached demo clip is megabytes re-sent per playback.
    cacheControl: IMMUTABLE_UPLOAD_CACHE_CONTROL,
  });
  if (error) throw error;
  const { data } = supabase.storage.from('exercise-videos').getPublicUrl(path);
  return data.publicUrl;
}

/**
 * Manual thumbnail override from the admin exercise modal.
 *
 * THE ONE THUMBNAIL PRODUCER STILL ON SUPABASE STORAGE — and knowingly so.
 *
 * Every other producer (media-worker's processVideo + regenerateThumbnail, and
 * scripts/regen_thumbnails_{local,parents}.mjs) moved to R2 on 2026-10-07,
 * because Supabase Storage serves `cache-control: no-cache` on public objects
 * NO MATTER WHAT the upload passes. That was proven on prod three ways — raw
 * PUT, raw POST + `x-upsert`, and this very SDK call — on an existing key and
 * on a brand-new one: the stored metadata changes, the served header never
 * does. So `cacheControl` below is, in practice, inert; it is kept only
 * because it is harmless and correct-in-intent, not because it works.
 *
 * This path cannot follow the others as things stand. R2 writes need S3
 * credentials, and this code runs in the browser — putting an R2 key in the
 * admin bundle would hand bucket write access to anyone who opens devtools.
 * Moving it needs a credentialed server hop that does not exist yet, either:
 *   (a) an endpoint on media-worker that verifies the caller's Supabase JWT +
 *       is_admin and returns a presigned PUT (media-worker today authenticates
 *       only with the shared WEBHOOK_SECRET, which must never reach a browser);
 *   or
 *   (b) a Supabase Edge Function holding the R2 credentials as secrets.
 * Either is a new auth surface and a deploy, so it is deliberately NOT bodged
 * in here.
 *
 * Consequence to keep in mind: these URLs stay uncached, and they are
 * `<uuid>.<ext>` objects with NO `.webp` sibling. Anything that derives a WebP
 * variant by swapping the `.jpg` suffix must keep excluding this host, or the
 * derived URL 400s and Chrome renders a blank card rather than falling through
 * to the <img> (see utils/thumbnails.ts, `deriveVariants`).
 */
export async function uploadExerciseThumbnail(file: File): Promise<string> {
  assertValidUpload(file, { kind: 'image', maxBytes: MAX_IMAGE_BYTES });
  const ext = safeExtensionForMime(file.type, 'jpg');
  const path = `${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from('exercise-thumbnails').upload(path, file, {
    upsert: false,
    contentType: file.type || 'image/jpeg',
    // Fresh UUID per upload, so a one-year lifetime could never strand stale
    // bytes here. See the note above for why it does not actually take effect.
    cacheControl: IMMUTABLE_UPLOAD_CACHE_CONTROL,
  });
  if (error) throw error;
  const { data } = supabase.storage.from('exercise-thumbnails').getPublicUrl(path);
  return data.publicUrl;
}

// ── Phase 5: canonical content rows (exercises, workouts, programs) ───────
//
// These coexist with the override-based functions above during migration.
// Once the canonical tables become the source of truth in the app, the
// override functions can be retired — but until then both paths keep working.

export type ContentStatus = 'draft' | 'published' | 'archived';

export type ExerciseRow = {
  id: string;
  slug: string;
  name: string;
  /**
   * Translated display names (supabase-migration-exercise-name-translations.sql).
   * NULL = untranslated; mobile falls back to the English `name` via
   * localizedExerciseField(). Optional because a row read from a database
   * without the columns won't carry them. The English `name` stays the
   * canonical join key (workout blocks, search, bilateral parents) — these are
   * print-only. Seeded from Brand-Management/Exercises/Translations/RENAMES-*.csv;
   * the admin panel is the source of truth from then on.
   */
  name_de?: string | null;
  name_es?: string | null;
  name_fr?: string | null;
  name_pt?: string | null;
  cat: string | null;
  primary_cat: string | null;
  subcat: string | null;
  environment: string | null;
  body_focus: string | null;
  equipment: string | null;
  machine_required: boolean;
  diff: string | null;
  variation: string;
  emoji: string;
  setup_notes: string;
  // Whether the exercise is rep-based (default) or a timed static hold.
  // Backed by `tracking_type text not null default 'reps'`. May be absent on
  // rows read before the column migration lands — treat undefined as 'reps'.
  tracking_type?: 'reps' | 'duration';
  // Phase 3: per-language translations of setup_notes. Columns are
  // populated asynchronously by the `translate-exercise` Edge Function
  // (fire-and-forget on EN save). NULL until first translation run for
  // that (row, lang) pair, or if admin explicitly clears the override.
  setup_notes_de: string | null;
  setup_notes_es: string | null;
  setup_notes_fr: string | null;
  setup_notes_pt: string | null;
  parent_id: string;
  parent_name: string;
  video_url: string | null;
  video_url_alt: string | null;
  thumbnail_url: string | null;
  voiceover_url: string | null;
  status: ContentStatus;
  origin: string;
  created_at: string;
  updated_at: string;
} & LangColumns<'name_'> & LangColumns<'setup_notes_'>;

export type WorkoutBlockEntry = {
  exercise_id: string | null;
  exercise_name: string;
  sets: string;
  reps: string;
};

export type WorkoutRow = {
  id: string;
  slug: string;
  name: string;
  cat: string | null;
  subcat: string | null;
  dur: number | null;
  diff: string | null;
  emoji: string;
  warmup: WorkoutBlockEntry[];
  main: WorkoutBlockEntry[];
  cooldown: WorkoutBlockEntry[];
  status: ContentStatus;
  /**
   * True = openable by Free members (canon REWARDS-ECONOMY-RULES.md §3.2).
   * Defaults false, i.e. Premium — a newly created workout must not silently
   * join the free slice. Optional here because rows fetched before the column
   * existed won't carry it; treat undefined as false.
   */
  free_tier?: boolean;
  /**
   * Translated display names (supabase-migration-workout-name-translations.sql).
   * NULL = untranslated; app + web fall back to `name`. Optional because rows
   * from a database without the columns won't carry them.
   */
  name_de?: string | null;
  name_es?: string | null;
  name_fr?: string | null;
  name_pt?: string | null;
  /** Creator intro clip, played full screen before the first start (app: WorkoutIntroVideo). */
  intro_video_url?: string | null;
  /** Custom card/hero picture. NULL = the app's automatic first-exercise thumbnail. */
  cover_image_url?: string | null;
  /** Creator code (e.g. 'AMARA'): only members who redeemed it see the workout. NULL = everyone. */
  required_code?: string | null;
  origin: string;
  created_at: string;
  updated_at: string;
} & LangColumns<'name_'>;

export type ProgramRow = WorkoutRow & { days: number; blocks: unknown[] };

type CanonicalMutationResult<T> = { ok: boolean; row?: T; error?: string };

// ── Exercises (canonical) ─────────────────────────────────────────────────

export async function listExercises(status?: ContentStatus): Promise<ExerciseRow[]> {
  const { data, error } = await supabase.rpc('admin_list_exercises', {
    p_status: status ?? null,
  });
  if (error) throw error;
  return (data ?? []) as ExerciseRow[];
}

export async function createExercise(
  row: Partial<ExerciseRow>,
): Promise<CanonicalMutationResult<ExerciseRow>> {
  const { data, error } = await supabase.rpc('admin_create_exercise', { p_row: row });
  if (error) throw error;
  return data as CanonicalMutationResult<ExerciseRow>;
}

export async function updateExercise(
  id: string,
  patch: Partial<ExerciseRow>,
): Promise<CanonicalMutationResult<ExerciseRow>> {
  const { data, error } = await supabase.rpc('admin_update_exercise', {
    p_id: id,
    p_patch: patch,
  });
  if (error) throw error;
  return data as CanonicalMutationResult<ExerciseRow>;
}

/** UNGATED — UI callers must use {@link deleteExerciseWithReauth}. */
export async function deleteExercise_unsafe(
  id: string,
): Promise<CanonicalMutationResult<ExerciseRow>> {
  const { data, error } = await supabase.rpc('admin_delete_exercise', { p_id: id });
  if (error) throw error;
  return data as CanonicalMutationResult<ExerciseRow>;
}

// ── Workouts (canonical) ──────────────────────────────────────────────────

export async function listWorkouts(status?: ContentStatus): Promise<WorkoutRow[]> {
  const { data, error } = await supabase.rpc('admin_list_workouts', {
    p_status: status ?? null,
  });
  if (error) throw error;
  return (data ?? []) as WorkoutRow[];
}

export async function createWorkout(
  row: Partial<WorkoutRow>,
): Promise<CanonicalMutationResult<WorkoutRow>> {
  const { data, error } = await supabase.rpc('admin_create_workout', { p_row: row });
  if (error) throw error;
  return data as CanonicalMutationResult<WorkoutRow>;
}

export async function updateWorkout(
  id: string,
  patch: Partial<WorkoutRow>,
): Promise<CanonicalMutationResult<WorkoutRow>> {
  const { data, error } = await supabase.rpc('admin_update_workout', {
    p_id: id,
    p_patch: patch,
  });
  if (error) throw error;
  return data as CanonicalMutationResult<WorkoutRow>;
}

/** UNGATED — UI callers must use {@link deleteWorkoutWithReauth}. */
export async function deleteWorkout_unsafe(
  id: string,
): Promise<CanonicalMutationResult<WorkoutRow>> {
  const { data, error } = await supabase.rpc('admin_delete_workout', { p_id: id });
  if (error) throw error;
  return data as CanonicalMutationResult<WorkoutRow>;
}

// ── Programs (canonical) ──────────────────────────────────────────────────

export async function listPrograms(status?: ContentStatus): Promise<ProgramRow[]> {
  const { data, error } = await supabase.rpc('admin_list_programs', {
    p_status: status ?? null,
  });
  if (error) throw error;
  return (data ?? []) as ProgramRow[];
}

export async function createProgram(
  row: Partial<ProgramRow>,
): Promise<CanonicalMutationResult<ProgramRow>> {
  const { data, error } = await supabase.rpc('admin_create_program', { p_row: row });
  if (error) throw error;
  return data as CanonicalMutationResult<ProgramRow>;
}

export async function updateProgram(
  id: string,
  patch: Partial<ProgramRow>,
): Promise<CanonicalMutationResult<ProgramRow>> {
  const { data, error } = await supabase.rpc('admin_update_program', {
    p_id: id,
    p_patch: patch,
  });
  if (error) throw error;
  return data as CanonicalMutationResult<ProgramRow>;
}

/** UNGATED — UI callers must use {@link deleteProgramWithReauth}. */
export async function deleteProgram_unsafe(
  id: string,
): Promise<CanonicalMutationResult<ProgramRow>> {
  const { data, error } = await supabase.rpc('admin_delete_program', { p_id: id });
  if (error) throw error;
  return data as CanonicalMutationResult<ProgramRow>;
}

// ── Money challenges ──────────────────────────────────────────────────────

export type MoneyChallengeTier = 'free' | 'pro' | 'elite';

// Abstract movement-category catalog for money challenges (NOT exercise-library
// slugs). Users pick one per session; challenges are rep-based, so this is
// curated to rep-countable bodyweight movements.
// ⚠️ KEEP IN SYNC with the mobile copy in
//    libo-app-v2/src/store/exerciseOptionCatalog.ts — the two repos can't
//    share a module, so adding/renaming an option here must be mirrored there.
export const EXERCISE_OPTION_CATALOG = [
  { id: 'pushups', name: 'Pushups', emoji: '💪' },
  { id: 'squats', name: 'Squats', emoji: '🦵' },
  { id: 'pull_ups', name: 'Pull-ups', emoji: '🆙' },
  { id: 'dips', name: 'Dips', emoji: '🔻' },
  { id: 'burpees', name: 'Burpees', emoji: '🔥' },
  { id: 'sit_ups', name: 'Sit-ups', emoji: '🧎' },
  { id: 'crunches', name: 'Crunches', emoji: '🤸' },
  { id: 'mountain_climbers', name: 'Mountain Climbers', emoji: '⛰️' },
  { id: 'jumping_jacks', name: 'Jumping Jacks', emoji: '🌟' },
  { id: 'leg_raises', name: 'Leg Raises', emoji: '🦵' },
  { id: 'high_knees', name: 'High Knees', emoji: '🏃' },
] as const;

export type ExerciseOptionId = (typeof EXERCISE_OPTION_CATALOG)[number]['id'];

export type MoneyChallenge = {
  id: string;
  title: string;
  description: string;
  emoji: string;
  exercise_option_ids: ExerciseOptionId[];
  reps_per_day: number;
  total_days: number;
  reward_amount: number;
  reward_currency: string;
  max_participants: number | null;
  required_tier: MoneyChallengeTier;
  /** Minimum tier required to join (server gate column). */
  min_tier: MoneyChallengeTier;
  /** Optional upper cap — null = no cap. Set both = min for a tier-EXCLUSIVE
   *  challenge (e.g. the free €5 challenge: min_tier='free', max_tier='free'). */
  max_tier: MoneyChallengeTier | null;
  is_active: boolean;
  sort_order: number;
  starts_at: string | null;
  ends_at: string | null;
  image_url: string | null;
  /** Creator code; only members who redeemed it see the challenge. Absent if the list RPC predates it. */
  required_code?: string | null;
  current_active: number;
  total_ever: number;
  created_at: string;
  updated_at: string;
};

export type MoneyChallengeInput = {
  id: string;
  title: string;
  description: string;
  emoji: string;
  exercise_option_ids: ExerciseOptionId[];
  reps_per_day: number;
  total_days: number;
  reward_amount: number;
  reward_currency: string;
  max_participants: number | null;
  required_tier: MoneyChallengeTier;
  min_tier: MoneyChallengeTier;
  max_tier: MoneyChallengeTier | null;
  is_active: boolean;
  sort_order: number;
  image_url?: string | null;
  required_code?: string | null;
};

export async function listMoneyChallenges(): Promise<MoneyChallenge[]> {
  const { data, error } = await supabase.rpc('admin_list_money_challenges');
  if (error) throw error;
  return (data ?? []) as MoneyChallenge[];
}

export async function createMoneyChallenge(input: MoneyChallengeInput) {
  const { error } = await supabase.from('money_challenges').insert(input);
  if (error) throw error;
}

export async function updateMoneyChallenge(id: string, input: Partial<MoneyChallengeInput>) {
  const { error } = await supabase.from('money_challenges').update(input).eq('id', id);
  if (error) throw error;
}

/** UNGATED — UI callers must use {@link deleteMoneyChallengeWithReauth}. */
export async function deleteMoneyChallenge_unsafe(id: string) {
  const { error } = await supabase.from('money_challenges').delete().eq('id', id);
  if (error) throw error;
}

export async function setMoneyChallengeActive(id: string, isActive: boolean) {
  const { error } = await supabase.from('money_challenges').update({ is_active: isActive }).eq('id', id);
  if (error) throw error;
}

// ── User enrollment management ────────────────────────────────────────────
// Per-user view + reset of a user's cash-challenge state. Backed by
// admin_list_user_enrollments + admin_reset_enrollment (see
// supabase-migration-admin-enrollments.sql).

export type AdminUserEnrollment = {
  enrollment_id: string;
  challenge_id: string;
  challenge_title: string;
  challenge_emoji: string | null;
  challenge_reward_amount: number;
  challenge_reward_currency: string;
  challenge_total_days: number;
  cycle_id: string | null;
  cycle_status: 'enrollment_open' | 'running' | 'completed' | null;
  cycle_start_date: string | null;
  cycle_end_date: string | null;
  status: 'active' | 'completed' | 'failed' | 'removed' | 'reward_claimed';
  tier_at_enrollment: 'free' | 'training' | 'pro' | 'elite';
  freeze_tokens_remaining: number;
  freeze_days: string[];
  effective_end_date: string | null;
  completed_days: number;
  enrolled_at: string;
  last_active_at: string | null;
  removed_reason: string | null;
};

export async function listUserEnrollments(userId: string): Promise<AdminUserEnrollment[]> {
  const { data, error } = await supabase.rpc('admin_list_user_enrollments', {
    p_user_id: userId,
  });
  if (error) throw error;
  return (data ?? []) as AdminUserEnrollment[];
}

export async function resetEnrollment(enrollmentId: string): Promise<void> {
  const { data, error } = await supabase.rpc('admin_reset_enrollment', {
    p_enrollment_id: enrollmentId,
  });
  if (error) throw error;
  const result = data as { ok: boolean; error?: string; detail?: string } | null;
  if (!result?.ok) {
    throw new Error(result?.detail ?? result?.error ?? 'reset_failed');
  }
}

export async function removeEnrollment(enrollmentId: string, reason: string): Promise<void> {
  const { data, error } = await supabase.rpc('admin_remove_enrollment', {
    p_enrollment_id: enrollmentId,
    p_reason: reason,
  });
  if (error) throw error;
  const result = data as { ok: boolean; error?: string; detail?: string } | null;
  if (!result?.ok) {
    throw new Error(result?.detail ?? result?.error ?? 'remove_failed');
  }
}

// ── Giveaway templates ────────────────────────────────────────────────────

export type GiveawayTemplateType = 'common' | 'premium' | 'elite';

export type GiveawayTemplate = {
  id: string;
  title: string;
  subtitle: string | null;
  prize_description: string;
  prize_image_url: string | null;
  image_url: string | null;
  type: GiveawayTemplateType;
  day_of_week: number; // 0=Sun ... 6=Sat
  draw_time_utc: string; // HH:MM or HH:MM:SS
  duration_days: number;
  tickets_per_entry: number;
  max_entries_per_user: number | null;
  winner_count: number;
  active: boolean;
  created_at: string;
  updated_at: string;
};

export type GiveawayTemplateInput = Omit<GiveawayTemplate, 'id' | 'created_at' | 'updated_at'>;

export async function listGiveawayTemplates(): Promise<GiveawayTemplate[]> {
  const { data, error } = await supabase
    .from('giveaway_templates')
    .select('*')
    .order('day_of_week', { ascending: true })
    .order('draw_time_utc', { ascending: true });
  if (error) throw error;
  return (data ?? []) as GiveawayTemplate[];
}

export async function createGiveawayTemplate(input: GiveawayTemplateInput): Promise<GiveawayTemplate> {
  const { data, error } = await supabase.from('giveaway_templates').insert(input).select().single();
  if (error) throw error;
  return data as GiveawayTemplate;
}

export async function updateGiveawayTemplate(
  id: string,
  input: Partial<GiveawayTemplateInput>
): Promise<GiveawayTemplate> {
  const { data, error } = await supabase
    .from('giveaway_templates')
    .update(input)
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return data as GiveawayTemplate;
}

/** UNGATED — UI callers must use {@link deleteGiveawayTemplateWithReauth}. */
export async function deleteGiveawayTemplate_unsafe(id: string) {
  const { error } = await supabase.from('giveaway_templates').delete().eq('id', id);
  if (error) throw error;
}

// ── Referral codes ────────────────────────────────────────────────────────

export type ReferralCodeType = 'user' | 'creator' | 'partner';

export type ReferralCode = {
  id: string;
  code: string;
  owner_user_id: string | null;
  code_type: ReferralCodeType;
  bonus_points_referee: number;
  bonus_points_referrer: number;
  boost_multiplier: number;
  boost_days: number;
  /** Free membership the code gifts (grant_creator_premium): 'pro' = Premium. */
  grant_tier: GiftTier | null;
  premium_grant_days: number | null;
  /** Set = the free weeks come via an App Store offer code on iPhone. */
  apple_offer_code: string | null;
  /** What the app offers after the code (supabase-migration-code-offer-kinds.sql). */
  offer_kind: CodeOfferKind | null;
  /** team_choice: App Store offer code for the 2-month Premium trial. */
  apple_trial_code: string | null;
  /** creator_50: App Store offer codes for 50% off the first year. */
  apple_premium50_code: string | null;
  apple_elite50_code: string | null;
  max_uses: number | null;
  uses_count: number;
  expires_at: string | null;
  active: boolean;
  created_at: string;
  updated_at: string;
};

export type GiftTier = 'pro' | 'elite';

/**
 * team_choice = member picks ONE: the free days above (no card) or a 2-month
 * store free trial. creator_50 = 50% off the first year of Premium/Elite
 * yearly, never free time. null = legacy behaviour.
 */
export type CodeOfferKind = 'team_choice' | 'creator_50';

export type ReferralCodeInput = {
  code: string;
  owner_user_id: string | null;
  code_type: ReferralCodeType;
  bonus_points_referee: number;
  bonus_points_referrer: number;
  boost_multiplier: number;
  boost_days: number;
  grant_tier: GiftTier | null;
  premium_grant_days: number;
  offer_kind: CodeOfferKind | null;
  apple_trial_code: string | null;
  apple_premium50_code: string | null;
  apple_elite50_code: string | null;
  max_uses: number | null;
  expires_at: string | null;
  active: boolean;
};

export type ReferralConversion = {
  id: string;
  code: string;
  referrer_user_id: string | null;
  referee_user_id: string;
  bonus_points_referrer: number;
  bonus_points_referee: number;
  boost_multiplier_applied: number;
  boost_days_applied: number;
  converted_at: string;
};

export type ReferralCodeFilters = {
  search?: string | null;
  codeType?: ReferralCodeType | null;
  active?: boolean | null;
};

export async function listReferralCodes(filters: ReferralCodeFilters = {}): Promise<ReferralCode[]> {
  let query = supabase.from('referral_codes').select('*').order('created_at', { ascending: false });

  if (filters.search && filters.search.trim().length > 0) {
    query = query.ilike('code', `%${filters.search.trim()}%`);
  }
  if (filters.codeType) {
    query = query.eq('code_type', filters.codeType);
  }
  if (filters.active !== null && filters.active !== undefined) {
    query = query.eq('active', filters.active);
  }

  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []) as ReferralCode[];
}

// referral_codes has RLS with SELECT-only policies (mutations are forbidden
// directly by design). All writes go through admin_* SECURITY DEFINER RPCs
// (is_admin()-gated) — see supabase-migration-admin-referral-code-rpcs.sql.
export async function createReferralCode(input: ReferralCodeInput): Promise<ReferralCode> {
  const { data, error } = await supabase.rpc('admin_create_referral_code', { p_input: input });
  if (error) throw error;
  return data as ReferralCode;
}

export async function updateReferralCode(
  id: string,
  input: Partial<ReferralCodeInput>
): Promise<ReferralCode> {
  // Partial patch: keys present in `input` are applied, absent keys keep their
  // value — supports both the full edit form and the active-toggle.
  const { data, error } = await supabase.rpc('admin_update_referral_code', {
    p_id: id,
    p_patch: input,
  });
  if (error) throw error;
  return data as ReferralCode;
}

/** UNGATED — UI callers must use {@link deleteReferralCodeWithReauth}. */
export async function deleteReferralCode_unsafe(id: string) {
  const { error } = await supabase.rpc('admin_delete_referral_code', { p_id: id });
  if (error) throw error;
}

export async function listConversionsForCode(code: string): Promise<ReferralConversion[]> {
  const { data, error } = await supabase
    .from('referral_conversions')
    .select('*')
    .eq('code', code)
    .order('converted_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as ReferralConversion[];
}

// ── Challenge cycles (admin) ─────────────────────────────────────────────────

export type ChallengeCycleStatus = 'enrollment_open' | 'running' | 'completed' | 'cancelled';

export type ChallengeCycleRow = {
  id: string;
  challenge_id: string;
  challenge_title: string;
  challenge_reward_amount: number;
  challenge_reward_currency: string;
  challenge_total_days: number;
  challenge_min_tier: MoneyChallengeTier;
  status: ChallengeCycleStatus;
  enrollment_opens_at: string;
  start_date: string;
  end_date: string;
  max_participants: number;
  // Cosmetic phantom slots. `max_participants` is the REAL payable cap; the
  // public-facing headline total = max_participants + display_seed, and the
  // public active count = active_count + display_seed. Seed never creates
  // real enrollments, and the cycle locks full when active_count = max.
  // May be absent on rows read before the column migration lands — treat
  // undefined as 0.
  display_seed?: number;
  filled_at: string | null;
  active_count: number;
  completed_count: number;
  removed_count: number;
  /**
   * Everyone enrolled on this cycle, ACTIVE FIRST, then by join time.
   *
   * A cycle is single-tenant — `enroll_in_challenge` creates one per member,
   * starting the day they join — so three people joining on the same day make
   * three rows with identical challenge, status and window. This is the only
   * field that tells them apart. Legacy cohort-era cycles can hold several.
   *
   * Optional: rows read before supabase-migration-cycles-show-member.sql lands
   * do not carry it. Treat undefined as "unknown", not as "nobody".
   */
  member_emails?: string[];
  payouts_pending: number;
  payouts_paid: number;
  total_owed: number;
  total_paid: number;
  created_at: string;
};

export type CycleWinnerRow = {
  enrollment_id: string;
  user_id: string;
  user_email: string | null;
  tier_at_enrollment: MoneyChallengeTier;
  completed_days: number;
  enrolled_at: string;
  payout_id: string | null;
  payout_status: ChallengePayoutStatus | null;
  payout_amount: number | null;
  payout_paid_at: string | null;
};

export async function listChallengeCycles(challengeId: string | null = null): Promise<ChallengeCycleRow[]> {
  const { data, error } = await supabase.rpc('admin_list_cycles', { p_challenge_id: challengeId });
  if (error) throw error;
  return (data ?? []) as ChallengeCycleRow[];
}

export async function openNextCycle(
  challengeId: string,
  startDate: string | null = null,
  maxParticipants = 50,
): Promise<{ cycle_id: string; promoted_from_waitlist: number }> {
  const { data, error } = await supabase.rpc('admin_open_next_cycle', {
    p_challenge_id: challengeId,
    p_start_date: startDate,
    p_max_participants: maxParticipants,
  });
  if (error) throw error;
  const r = data as { ok: boolean; cycle_id?: string; promoted_from_waitlist?: number; error?: string };
  if (!r.ok) throw new Error(r.error ?? 'open_cycle_failed');
  return { cycle_id: r.cycle_id ?? '', promoted_from_waitlist: r.promoted_from_waitlist ?? 0 };
}

export async function listCycleWinners(cycleId: string): Promise<CycleWinnerRow[]> {
  const { data, error } = await supabase.rpc('admin_list_cycle_winners', { p_cycle_id: cycleId });
  if (error) throw error;
  return (data ?? []) as CycleWinnerRow[];
}

export type CycleEnrollmentRow = {
  enrollment_id: string;
  user_id: string;
  email: string | null;
  status: string;
  joined_at: string;
  enrolled_at: string;
  tier_at_enrollment: MoneyChallengeTier;
  completed_days: number;
  last_active_at: string | null;
  removed_reason: string | null;
  freeze_tokens_remaining: number | null;
  effective_end_date: string | null;
};

/**
 * Everyone on a CHALLENGE, across all their cycles.
 *
 * Rolling enrolment made cycles single-tenant (one row per user), so
 * `listCycleEnrollments` returns exactly one participant and cannot answer
 * "who is on this challenge". This can. `status: 'active'` gives the live
 * roster — the set measured against `money_challenges.max_participants`.
 *
 * Requires supabase-migration-admin-challenge-enrollments.sql.
 */
export type ChallengeEnrollmentRow = CycleEnrollmentRow & {
  cycle_id: string | null;
  removed_at: string | null;
};

export async function listChallengeEnrollments(
  challengeId: string,
  status: string | null = null,
): Promise<ChallengeEnrollmentRow[]> {
  const { data, error } = await supabase.rpc('admin_list_challenge_enrollments', {
    p_challenge_id: challengeId,
    p_status: status,
  });
  if (error) throw error;
  return (data ?? []) as ChallengeEnrollmentRow[];
}

export async function listCycleEnrollments(cycleId: string): Promise<CycleEnrollmentRow[]> {
  const { data, error } = await supabase.rpc('admin_list_cycle_enrollments', { p_cycle_id: cycleId });
  if (error) throw error;
  return (data ?? []) as CycleEnrollmentRow[];
}

// Per-participant real training minutes for a cycle, from workout_sessions
// (independent of challenge_completions / completed_days). Audit signal.
export type CycleSessionSummaryRow = {
  user_id: string;
  email: string | null;
  sessions: number;
  total_minutes: number;
};

export async function cycleSessionSummary(cycleId: string): Promise<CycleSessionSummaryRow[]> {
  const { data, error } = await supabase.rpc('admin_cycle_session_summary', { p_cycle_id: cycleId });
  if (error) throw error;
  return (data ?? []) as CycleSessionSummaryRow[];
}

export type SetCycleMaxResult = {
  ok: boolean;
  cycle_id: string;
  max_participants: number;
  display_seed: number;
  active_count: number;
  status: ChallengeCycleStatus;
  error?: string;
};

export async function setCycleMaxParticipants(
  cycleId: string,
  newMax: number,
  displaySeed = 0,
): Promise<SetCycleMaxResult> {
  const { data, error } = await supabase.rpc('admin_set_cycle_max_participants', {
    p_cycle_id: cycleId,
    p_new_max: newMax,
    p_display_seed: displaySeed,
  });
  if (error) throw error;
  const r = data as SetCycleMaxResult;
  if (!r?.ok) throw new Error(r?.error ?? 'set_max_failed');
  return r;
}

export type AddEnrollmentResult = {
  ok: boolean;
  enrollment_id: string;
  cycle_id: string;
  user_id: string;
  active_count: number;
  status: ChallengeCycleStatus;
  error?: string;
};

export async function addEnrollment(
  cycleId: string,
  userId: string,
): Promise<AddEnrollmentResult> {
  const { data, error } = await supabase.rpc('admin_add_enrollment', {
    p_cycle_id: cycleId,
    p_user_id: userId,
  });
  if (error) throw error;
  const r = data as AddEnrollmentResult;
  if (!r?.ok) throw new Error(r?.error ?? 'add_enrollment_failed');
  return r;
}

export type SetCycleStatusResult = {
  ok: boolean;
  cycle_id: string;
  status: ChallengeCycleStatus;
  previous_status: ChallengeCycleStatus;
  error?: string;
};

/**
 * Manually flip a cycle between 'enrollment_open' and 'running'. Main use:
 * reopen enrollment on a cycle that auto-started (closing joining) so new users
 * can join while the date window is still open. 'completed' is rejected
 * server-side — that state is terminal.
 */
export async function setCycleStatus(
  cycleId: string,
  status: Extract<ChallengeCycleStatus, 'enrollment_open' | 'running'>,
): Promise<SetCycleStatusResult> {
  const { data, error } = await supabase.rpc('admin_set_cycle_status', {
    p_cycle_id: cycleId,
    p_status: status,
  });
  if (error) throw error;
  const r = data as SetCycleStatusResult;
  if (!r?.ok) throw new Error(r?.error ?? 'set_cycle_status_failed');
  return r;
}

export type CancelCycleResult = { ok: boolean; cycle_id?: string; removed_enrollments?: number; error?: string };

/** Soft-cancel a running/open cycle: status → 'cancelled', active enrollments
 *  released. Refused for completed cycles or any cycle that already has payouts.
 *  Destructive — call via cancelCycleWithReauth from the UI. */
export async function cancelCycle(cycleId: string): Promise<CancelCycleResult> {
  const { data, error } = await supabase.rpc('admin_cancel_cycle', { p_cycle_id: cycleId });
  if (error) throw error;
  const r = data as CancelCycleResult;
  if (!r?.ok) throw new Error(r?.error ?? 'cancel_cycle_failed');
  return r;
}

export type SetCycleWindowResult = {
  ok: boolean; cycle_id?: string;
  enrollment_opens_at?: string; start_date?: string; end_date?: string;
  shifted_enrollments?: number; error?: string;
};

/** Edit a cycle's enrollment window. Pass only the fields to change (others stay).
 *  enrollmentOpensAt is an ISO timestamp; start/end are 'YYYY-MM-DD'. */
export async function setCycleWindow(
  cycleId: string,
  window: { enrollmentOpensAt?: string | null; startDate?: string | null; endDate?: string | null },
): Promise<SetCycleWindowResult> {
  const { data, error } = await supabase.rpc('admin_set_cycle_window', {
    p_cycle_id: cycleId,
    p_enrollment_opens_at: window.enrollmentOpensAt ?? null,
    p_start_date: window.startDate ?? null,
    p_end_date: window.endDate ?? null,
  });
  if (error) throw error;
  const r = data as SetCycleWindowResult;
  if (!r?.ok) throw new Error(r?.error ?? 'set_cycle_window_failed');
  return r;
}

// ── Challenge payouts (admin) ────────────────────────────────────────────────

export type ChallengePayoutStatus = 'pending' | 'processing' | 'paid' | 'failed' | 'cancelled';
export type ChallengePayoutMethod = 'wise' | 'sepa' | 'paypal' | 'manual';

/** 'challenge' = cash-challenge finisher; 'giveaway' = membership-giveaway winner. */
export type PayoutKind = 'challenge' | 'giveaway';

export type ChallengePayoutRow = {
  id: string;
  /** Null on giveaway rows. */
  enrollment_id: string | null;
  cycle_id: string | null;
  challenge_id: string | null;
  challenge_title: string;
  user_id: string;
  user_email: string | null;
  amount: number;
  currency: string;
  status: ChallengePayoutStatus;
  payment_method: ChallengePayoutMethod | null;
  payment_reference: string | null;
  payee_email: string | null;
  payee_iban: string | null;
  payee_country: string | null;
  cycle_start_date: string;
  cycle_end_date: string;
  created_at: string;
  processed_at: string | null;
  paid_at: string | null;
  failed_at: string | null;
  failure_reason: string | null;
  // Added by supabase-migration-giveaway-claims.sql. Optional so an older
  // server that does not send them still type-checks at runtime.
  kind?: PayoutKind;
  giveaway_id?: string | null;
  giveaway_winner_id?: string | null;
  /** Account holder: the winner, or their parent/guardian if under 18. */
  payee_name?: string | null;
  identity_verified_at?: string | null;
  verification_note?: string | null;
  date_of_birth?: string | null;
  winner_status?: 'pending_claim' | 'verifying' | 'paid' | 'forfeited' | null;
  payee_relationship?: 'self' | 'parent' | 'guardian' | null;
  winner_legal_name?: string | null;
  guardian_email?: string | null;
  guardian_consent_at?: string | null;
};

export type MarkPayoutPaidInput = {
  payment_method: ChallengePayoutMethod;
  payment_reference: string;
  payee_email?: string | null;
  payee_iban?: string | null;
  payee_country?: string | null;
};

export async function listChallengePayouts(status: ChallengePayoutStatus | null = null): Promise<ChallengePayoutRow[]> {
  const { data, error } = await supabase.rpc('admin_list_payouts', { p_status: status });
  if (error) throw error;
  return (data ?? []) as ChallengePayoutRow[];
}

/** UNGATED — see {@link grantTickets_unsafe} comment. Use {@link markPayoutPaidWithReauth} from UI. */
export async function markPayoutPaid_unsafe(payoutId: string, input: MarkPayoutPaidInput): Promise<void> {
  const { data, error } = await supabase.rpc('admin_mark_payout_paid', {
    p_payout_id:        payoutId,
    p_payment_method:   input.payment_method,
    p_payment_reference: input.payment_reference,
    p_payee_email:      input.payee_email ?? null,
    p_payee_iban:       input.payee_iban ?? null,
    p_payee_country:    input.payee_country ?? null,
  });
  if (error) throw error;
  const r = data as { ok: boolean; error?: string; detail?: string };
  if (!r.ok) throw new Error(r.detail ?? r.error ?? 'mark_paid_failed');
}

// ── Rewards shop (points → gift code / PayPal) ─────────────────────────────
// Backend: libo-app-v2/supabase-migration-reward-catalog.sql. Every admin RPC
// is is_admin() + AAL2, like admin_list_payouts. Field names are read
// defensively: the RPCs were written in parallel with this page, so the
// normalisers accept the obvious aliases rather than trusting one spelling.

export type RedemptionStatus = 'pending' | 'sent' | 'rejected';
export type RedemptionMethod = 'code' | 'paypal' | 'revolut' | 'wise' | 'sepa' | 'ship';
const REDEMPTION_METHODS = new Set<string>(['code', 'paypal', 'revolut', 'wise', 'sepa', 'ship']);
/** 'gift' = a branded code; 'cash' = money to PayPal / Revolut / Wise / bank (Noah, 14 Nov 2026). */
/** 'item' = a physical prize, shipped or the cash instead (Noah, 15 Nov 2026: iPhone Duo). */
export type RewardKind = 'gift' | 'cash' | 'item';
/** 'elite' since 22 Nov 2026 (Noah): Elite-only items. */
export type RewardMinTier = 'free' | 'premium' | 'elite';

export type RewardRedemptionRow = {
  id: string;
  user_id: string;
  catalog_id: string;
  points: number;
  value_eur: number;
  brand: string | null;
  method: RedemptionMethod;
  paypal_email: string | null;
  /** Cash: where to pay — email / phone / @tag / IBAN. */
  payout_to: string | null;
  /** Cash by bank transfer: the account holder's name. */
  payout_name: string | null;
  status: RedemptionStatus;
  code_or_txn: string | null;
  admin_note: string | null;
  created_at: string;
  fulfilled_at: string | null;
  /** Member display name, if the RPC sends one. */
  member_name: string | null;
  /** Member account email (same field PayoutsPage reads: user_email). */
  member_email: string | null;
  catalog_title: string | null;
  /** Shipped item: where it goes (EU + UK). `brand` holds the option (colour). */
  ship_name: string | null;
  ship_line1: string | null;
  ship_line2: string | null;
  ship_postcode: string | null;
  ship_city: string | null;
  ship_country: string | null;
};

export type RewardCatalogRow = {
  id: string;
  slug: string;
  title: string;
  value_eur: number;
  points_cost: number;
  min_tier: RewardMinTier;
  kind: RewardKind;
  brands: string[];
  monthly_stock: number;
  /** Null when the row came from the table read only (no RPC count). */
  remaining_this_month: number | null;
  active: boolean;
  sort_order: number;
  image_url: string | null;
  /** Lifetime cap across all months, never shown to members. Null = none. */
  total_stock: number | null;
  /** Items: paid months in a row needed to redeem (22 Nov 2026). Null = not sent by the database / tier default. */
  min_paid_months: number | null;
};

export type RewardCatalogInput = {
  id?: string | null;
  slug: string;
  title: string;
  value_eur: number;
  points_cost: number;
  min_tier: RewardMinTier;
  kind: RewardKind;
  brands: string[];
  monthly_stock: number;
  active: boolean;
  sort_order: number;
  image_url?: string | null;
  total_stock?: number | null;
  /** Items only. Null = the tier default (free 0 / premium 6 / elite 12), decided by the RPC. */
  min_paid_months?: number | null;
};

type Loose = Record<string, unknown>;
const str = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);
const num = (v: unknown, fallback = 0): number => {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : fallback;
};
const firstStr = (r: Loose, keys: string[]): string | null => {
  for (const k of keys) {
    const v = str(r[k]);
    if (v) return v;
  }
  return null;
};

function normaliseRedemption(raw: Loose): RewardRedemptionRow {
  // Some RPCs nest the redemption under `redemption` and add joins beside it.
  const r: Loose = raw.redemption && typeof raw.redemption === 'object'
    ? { ...(raw.redemption as Loose), ...raw }
    : raw;
  const method = (typeof r.method === 'string' && REDEMPTION_METHODS.has(r.method) ? r.method : 'code') as RedemptionMethod;
  const status = r.status === 'sent' || r.status === 'rejected' ? r.status : 'pending';
  return {
    id: String(r.id ?? r.redemption_id ?? ''),
    user_id: String(r.user_id ?? ''),
    catalog_id: String(r.catalog_id ?? ''),
    points: num(r.points ?? r.points_cost),
    value_eur: num(r.value_eur),
    brand: str(r.brand),
    method,
    paypal_email: str(r.paypal_email),
    payout_to: str(r.payout_to) ?? str(r.paypal_email),
    payout_name: str(r.payout_name),
    status,
    code_or_txn: str(r.code_or_txn),
    admin_note: str(r.admin_note),
    created_at: String(r.created_at ?? ''),
    fulfilled_at: str(r.fulfilled_at),
    member_name: firstStr(r, ['member_name', 'display_name', 'user_display_name', 'user_name', 'full_name', 'username']),
    member_email: firstStr(r, ['member_email', 'user_email', 'email']),
    catalog_title: firstStr(r, ['catalog_title', 'title', 'reward_title']),
    ship_name: str(r.ship_name),
    ship_line1: str(r.ship_line1),
    ship_line2: str(r.ship_line2),
    ship_postcode: str(r.ship_postcode),
    ship_city: str(r.ship_city),
    ship_country: str(r.ship_country),
  };
}

function normaliseCatalog(r: Loose): RewardCatalogRow {
  const remaining = r.remaining_this_month;
  return {
    id: String(r.id ?? ''),
    slug: String(r.slug ?? ''),
    title: String(r.title ?? ''),
    value_eur: num(r.value_eur),
    points_cost: num(r.points_cost),
    min_tier: r.min_tier === 'elite' ? 'elite' : r.min_tier === 'premium' ? 'premium' : 'free',
    kind: r.kind === 'cash' ? 'cash' : r.kind === 'item' ? 'item' : 'gift',
    brands: Array.isArray(r.brands) ? (r.brands as unknown[]).map(String) : [],
    monthly_stock: num(r.monthly_stock),
    remaining_this_month: remaining == null ? null : num(remaining),
    // get_reward_catalog() is the member-facing list, so a row it returns is
    // live; the table read carries the real flag.
    active: typeof r.active === 'boolean' ? r.active : true,
    sort_order: num(r.sort_order),
    image_url: str(r.image_url),
    total_stock: r.total_stock == null ? null : num(r.total_stock),
    min_paid_months: r.min_paid_months == null ? null : num(r.min_paid_months),
  };
}

export async function listRewardRedemptions(status: RedemptionStatus | null = null): Promise<RewardRedemptionRow[]> {
  const { data, error } = await supabase.rpc('admin_list_redemptions', { p_status: status });
  if (error) throw error;
  return ((data ?? []) as Loose[]).map(normaliseRedemption);
}

/**
 * Where a member's points of the last 90 days came from (admin_earning_mix,
 * Noah 25 Dec 2026, anti-farming). `steps_food_only` = no training points at
 * all, but points from steps or food logging: check before sending a card.
 */
export interface EarningMix {
  user_id: string;
  training_points: number;
  steps_points: number;
  food_points: number;
  other_points: number;
  workouts_90d: number;
  steps_food_only: boolean;
}

/** Never throws: an empty map when the function is missing or fails, so the
 *  queue still loads before the migration is applied. */
export async function listEarningMix(userIds: string[]): Promise<Map<string, EarningMix>> {
  const out = new Map<string, EarningMix>();
  const ids = [...new Set(userIds)].slice(0, 500);
  if (ids.length === 0) return out;
  try {
    const { data, error } = await supabase.rpc('admin_earning_mix', { p_user_ids: ids });
    if (error) return out;
    for (const r of (data ?? []) as Loose[]) {
      const row: EarningMix = {
        user_id: String(r.user_id ?? ''),
        training_points: num(r.training_points),
        steps_points: num(r.steps_points),
        food_points: num(r.food_points),
        other_points: num(r.other_points),
        workouts_90d: num(r.workouts_90d),
        steps_food_only: r.steps_food_only === true,
      };
      out.set(row.user_id, row);
    }
  } catch {
    // keep the queue usable
  }
  return out;
}

/**
 * The catalogue for the admin editor. get_reward_catalog() gives this month's
 * remaining stock but (being the member list) may omit inactive rows and the
 * `active` flag, so the table is read too where RLS lets an admin see it, and
 * the two are merged by id. Either source alone is enough to render.
 */
export async function listRewardCatalogAdmin(): Promise<RewardCatalogRow[]> {
  const [rpc, table] = await Promise.all([
    supabase.rpc('get_reward_catalog'),
    supabase.from('reward_catalog').select('*'),
  ]);
  if (rpc.error && table.error) throw rpc.error;
  const byId = new Map<string, RewardCatalogRow>();
  for (const raw of (table.error ? [] : (table.data ?? [])) as Loose[]) {
    const row = normaliseCatalog(raw);
    byId.set(row.id, row);
  }
  for (const raw of (rpc.error ? [] : (rpc.data ?? [])) as Loose[]) {
    const fromRpc = normaliseCatalog(raw);
    const fromTable = byId.get(fromRpc.id);
    byId.set(
      fromRpc.id,
      fromTable ? { ...fromTable, remaining_this_month: fromRpc.remaining_this_month } : fromRpc,
    );
  }
  return [...byId.values()].sort((a, b) => a.sort_order - b.sort_order || a.value_eur - b.value_eur);
}

/** UNGATED — UI callers must use {@link resolveRedemptionWithReauth}. */
export async function resolveRedemption_unsafe(
  id: string,
  status: 'sent' | 'rejected',
  codeOrTxn: string | null,
  note: string | null,
): Promise<void> {
  const { data, error } = await supabase.rpc('admin_resolve_redemption', {
    p_id: id,
    p_status: status,
    p_code_or_txn: codeOrTxn,
    p_note: note,
  });
  if (error) throw error;
  const r = (data ?? {}) as { ok?: boolean; error?: string };
  if (r.ok === false) throw new Error(r.error ?? 'resolve_failed');
}

/** UNGATED — UI callers must use {@link upsertRewardCatalogWithReauth}. */
export async function upsertRewardCatalog_unsafe(input: RewardCatalogInput): Promise<string> {
  const { data, error } = await supabase.rpc('admin_upsert_reward_catalog', {
    p_id: input.id ?? null,
    p_slug: input.slug,
    p_title: input.title,
    p_value_eur: input.value_eur,
    p_points_cost: input.points_cost,
    p_min_tier: input.min_tier,
    p_brands: input.brands,
    p_monthly_stock: input.monthly_stock,
    p_active: input.active,
    p_sort_order: input.sort_order,
    p_image_url: input.image_url ?? null,
    p_kind: input.kind,
    // Only sent when set, so the call still matches a database that predates
    // supabase-migration-reward-items.sql.
    ...(input.total_stock != null ? { p_total_stock: input.total_stock } : {}),
    // Items only (supabase migration for tiered items, 22 Nov 2026): NULL = the tier default. Gift and cash
    // cards leave it out, so their saves still match the function's older signature (needs DEFAULT NULL).
    ...(input.kind === 'item' ? { p_min_paid_months: input.min_paid_months ?? null } : {}),
  });
  if (error) throw error;
  // Contract: returns the id. Tolerate an {ok,id,error} envelope too.
  if (data && typeof data === 'object') {
    const r = data as { ok?: boolean; id?: string; error?: string };
    if (r.ok === false) throw new Error(r.error ?? 'upsert_failed');
    return String(r.id ?? input.id ?? '');
  }
  return String(data ?? input.id ?? '');
}

// ── Partner offers (affiliate catalogue) ──────────────────────────────────
// supabase-migration-partner-offers.sql. No points; a member taps an offer and
// is redirected through the affiliate link. No delete: active=false removes it.

export type PartnerOfferTier = 'free' | 'premium';

/**
 * Every app language. English is the fallback for anything missing. Must list
 * all of them: the form saves the whole translations object, so a language
 * missing here would be dropped from the row on save.
 */
export const PARTNER_OFFER_LANGS = APP_LANGS;
export type PartnerOfferLang = (typeof PARTNER_OFFER_LANGS)[number];
export type PartnerOfferText = {
  title?: string;
  subtitle?: string;
  badge?: string;
  description?: string;
  terms?: string;
};
/** supabase-migration-partner-offers-i18n.sql: per-language texts. */
export type PartnerOfferTranslations = Partial<Record<PartnerOfferLang, PartnerOfferText>>;

const OFFER_TEXT_FIELDS = ['title', 'subtitle', 'badge', 'description', 'terms'] as const;

function normaliseTranslations(v: unknown): PartnerOfferTranslations {
  const out: PartnerOfferTranslations = {};
  if (!v || typeof v !== 'object') return out;
  for (const lang of PARTNER_OFFER_LANGS) {
    const entry = (v as Record<string, unknown>)[lang];
    if (!entry || typeof entry !== 'object') continue;
    const t: PartnerOfferText = {};
    for (const f of OFFER_TEXT_FIELDS) {
      const x = (entry as Record<string, unknown>)[f];
      if (typeof x === 'string' && x.trim()) t[f] = x;
    }
    if (Object.keys(t).length) out[lang] = t;
  }
  return out;
}

export type PartnerOfferRow = {
  id: string;
  slug: string;
  provider: string;
  title: string;
  subtitle: string | null;
  badge: string | null;
  image_url: string | null;
  affiliate_url: string;
  promo_code: string | null;
  /** ISO-3166 alpha-2; empty = worldwide. */
  countries: string[];
  min_tier: PartnerOfferTier;
  active: boolean;
  sort_order: number;
  starts_at: string | null;
  ends_at: string | null;
  clicks_total: number;
  clicks_30d: number;
  created_at: string;
  updated_at: string;
  /** Detail page text (supabase-migration-partner-offers-details.sql). */
  description: string | null;
  /** Detail page conditions. */
  terms: string | null;
  translations: PartnerOfferTranslations;
};

export type PartnerOfferInput = {
  id: string | null;
  slug: string;
  provider: string;
  title: string;
  subtitle: string | null;
  badge: string | null;
  image_url: string | null;
  affiliate_url: string;
  promo_code: string | null;
  countries: string[];
  min_tier: PartnerOfferTier;
  active: boolean;
  sort_order: number;
  starts_at: string | null;
  ends_at: string | null;
  description: string | null;
  terms: string | null;
  translations: PartnerOfferTranslations;
};

function normalisePartnerOffer(r: Loose): PartnerOfferRow {
  return {
    id: String(r.id ?? ''),
    slug: String(r.slug ?? ''),
    provider: String(r.provider ?? ''),
    title: String(r.title ?? ''),
    subtitle: str(r.subtitle),
    badge: str(r.badge),
    image_url: str(r.image_url),
    affiliate_url: String(r.affiliate_url ?? ''),
    promo_code: str(r.promo_code),
    countries: Array.isArray(r.countries) ? (r.countries as unknown[]).map(String) : [],
    min_tier: r.min_tier === 'premium' ? 'premium' : 'free',
    active: r.active === true,
    sort_order: num(r.sort_order),
    starts_at: str(r.starts_at),
    ends_at: str(r.ends_at),
    clicks_total: num(r.clicks_total),
    clicks_30d: num(r.clicks_30d),
    created_at: String(r.created_at ?? ''),
    updated_at: String(r.updated_at ?? ''),
    description: str(r.description),
    terms: str(r.terms),
    translations: normaliseTranslations(r.translations),
  };
}

/** Raises 'not_authorized' unless the caller is an admin at AAL2. */
export async function listPartnerOffersAdmin(): Promise<PartnerOfferRow[]> {
  const { data, error } = await supabase.rpc('admin_list_partner_offers');
  if (error) throw error;
  return ((data ?? []) as Loose[]).map(normalisePartnerOffer);
}

/**
 * UNGATED — UI callers must use {@link upsertPartnerOfferWithReauth}.
 * Throws Error(code) with the RPC's error code (invalid_url, slug_taken, …).
 */
export async function upsertPartnerOffer_unsafe(input: PartnerOfferInput): Promise<string> {
  const { data, error } = await supabase.rpc('admin_upsert_partner_offer', {
    p_id: input.id,
    p_slug: input.slug,
    p_provider: input.provider,
    p_title: input.title,
    p_subtitle: input.subtitle,
    p_badge: input.badge,
    p_image_url: input.image_url,
    p_affiliate_url: input.affiliate_url,
    p_promo_code: input.promo_code,
    p_countries: input.countries,
    p_min_tier: input.min_tier,
    p_active: input.active,
    p_sort_order: input.sort_order,
    p_starts_at: input.starts_at,
    p_ends_at: input.ends_at,
    // '' clears; the RPC treats NULL as "keep what is stored".
    p_description: input.description ?? '',
    p_terms: input.terms ?? '',
    // Always the full set: the RPC keeps only en/de/es/fr/pt and drops blanks.
    p_translations: input.translations,
  });
  if (error) throw error;
  const r = (data ?? {}) as { ok?: boolean; id?: string; error?: string };
  if (r.ok === false) throw new Error(r.error ?? 'upsert_failed');
  return String(r.id ?? input.id ?? '');
}

// ════════════════════════════════════════════════════════════════════════
// Admin auth hardening (T10 / T11 / JWT) — added by spec 04.
// Don't refactor or reorder these against the rest of the file; that's
// the architecture agent's lane. New helpers go HERE.
// ════════════════════════════════════════════════════════════════════════

// ── Server-side admin verification via RPC ─────────────────────────────────
// AdminGuard calls this in addition to the cheap profiles.is_admin SELECT.
// The RPC enforces SECURITY DEFINER + STABLE, so a revoked JWT or a
// recently-cleared is_admin flag is detected on the server side.

export async function isCallerAdminViaRpc(): Promise<boolean> {
  try {
    const { data, error } = await supabase.rpc('is_caller_admin');
    if (error) return false;
    return Boolean(data);
  } catch {
    return false;
  }
}

// ── Login rate limiting (RPC-based; no edge function deploy pipeline) ──────

export type LoginGateResult = {
  ok: boolean;
  error?: 'rate_limited' | 'locked' | string;
  retry_after_seconds?: number;
  attempts_in_window?: number;
};

export async function checkAdminLoginAllowed(email: string): Promise<LoginGateResult> {
  const { data, error } = await supabase.rpc('check_admin_login_allowed', { p_email: email });
  if (error) {
    // RPC missing means the rate-limit migration isn't deployed yet. Fail
    // OPEN here -- we don't want a missing migration to make the panel
    // unusable -- but log loudly so an operator notices in the console.
    if ((error.message || '').toLowerCase().includes('does not exist') ||
        (error.message || '').includes('schema cache') ||
        error.code === 'PGRST202') {
      console.warn('[adminApi] check_admin_login_allowed RPC missing -- migration not applied?');
      return { ok: true };
    }
    return { ok: false, error: error.message };
  }
  return data as LoginGateResult;
}

export async function recordAdminLoginFailure(email: string): Promise<void> {
  // Hash a simple device fingerprint so we don't write raw IPs (the DB
  // can't see the IP anyway -- this is a hash of UA + screen size for
  // correlating attacks across login attempts on the same browser).
  let fpHash: string | null = null;
  try {
    if (typeof window !== 'undefined' && typeof crypto !== 'undefined' && crypto.subtle) {
      const fp = `${navigator.userAgent}|${window.screen?.width}x${window.screen?.height}`;
      const buf = new TextEncoder().encode(fp);
      const digest = await crypto.subtle.digest('SHA-256', buf);
      fpHash = Array.from(new Uint8Array(digest))
        .slice(0, 8)
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // browser without subtle crypto -- skip fingerprint
  }
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 200) : null;
  await supabase.rpc('record_admin_login_failure', {
    p_email: email,
    p_source_ip_hash: fpHash,
    p_user_agent: ua,
  });
}

// ── Password policy ────────────────────────────────────────────────────────
// Minimum 12 chars, at least one digit, one upper, one lower, one symbol,
// not in the embedded common-password list. The spec says "force a reset
// on next login if the current password fails the check"; in this app the
// only password-set flow is admin sign-up via the Supabase dashboard
// (handled outside the React app), so we only validate on the admin-side
// "change password" flow. signInAdmin does NOT validate -- existing weak
// passwords still work, the migration to a stronger policy happens in the
// Supabase dashboard's password reset.

const COMMON_PASSWORDS = new Set([
  'password',
  'password1',
  'password123',
  'password!',
  'p@ssword',
  'pa55word',
  'qwerty',
  'qwerty123',
  '123456',
  '123456789',
  '12345678',
  '1234567890',
  'abc123',
  'admin',
  'admin123',
  'admin1234',
  'root',
  'rootroot',
  'letmein',
  'welcome',
  'welcome123',
  'iloveyou',
  'dragon',
  'master',
  'monkey',
  'sunshine',
  'football',
  'baseball',
  'princess',
  'shadow',
  'superman',
  'batman',
  'trustno1',
  'hello123',
  'helloworld',
  'changeme',
  'changeme123',
  'temppass',
  'tempPass1!',
  'libo',
  'liboapp',
  'libofitness',
  'libo123',
  'libo1234',
  'libo!2024',
  'libo!2025',
  'libo!2026',
  'fitness1',
  'workout1',
  'gymrat',
  'gymrat1!',
]);

export type PasswordPolicyResult = { ok: true } | { ok: false; errors: string[] };

export function validatePasswordPolicy(password: string): PasswordPolicyResult {
  const errors: string[] = [];
  if (password.length < 12) {
    errors.push('Password must be at least 12 characters.');
  }
  if (!/[a-z]/.test(password)) {
    errors.push('Password must contain a lowercase letter.');
  }
  if (!/[A-Z]/.test(password)) {
    errors.push('Password must contain an uppercase letter.');
  }
  if (!/[0-9]/.test(password)) {
    errors.push('Password must contain a digit.');
  }
  if (!/[^a-zA-Z0-9]/.test(password)) {
    errors.push('Password must contain a symbol.');
  }
  if (COMMON_PASSWORDS.has(password.toLowerCase())) {
    errors.push('That password is on a public list of common passwords.');
  }
  // Catch passwords that are JUST a common pwd with a single char appended/prepended.
  const trimmed = password.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (trimmed.length > 0 && COMMON_PASSWORDS.has(trimmed.replace(/[0-9]+$/, ''))) {
    errors.push('Password is a common password with trailing digits. Pick something less guessable.');
  }
  return errors.length === 0 ? { ok: true } : { ok: false, errors };
}

// ── Re-auth for sensitive ops ─────────────────────────────────────────────
// Spec part 6: wrap markPayoutPaid, setSubscriptionTier, setUserAdminFlag,
// grantTickets, adjustPoints with a "require recent re-auth" check. If the
// session is older than 30 min, prompt for a 6-digit TOTP code and step the
// session up to AAL2 before proceeding (never signInWithPassword).
//
// We track recent-re-auth in module-scoped memory only -- a full reload
// resets it (which is a feature: an admin walking away from their machine
// shouldn't keep "recently auth'd" status across a browser restart).

const REAUTH_VALIDITY_MS = 30 * 60 * 1000;
let lastReauthAt: number | null = null;

/**
 * The React layer registers a callback that will SHOW a 6-digit TOTP prompt
 * (modal). The wrapper functions below call requireRecentAuth(), which
 * either returns immediately (re-auth still valid) or awaits the prompt.
 */
export function registerReauthPrompt(prompt: (resolve: (code: string | null) => void) => void): () => void {
  // The prompt callback receives a `resolve` it must invoke with either
  // the entered 6-digit code or null (cancelled). requireRecentAuth() awaits
  // the prompt via reauthPromptHandler below.
  const adapted = (resolve: (code: string | null) => void) => {
    prompt(resolve);
  };
  // Stash the adapted version where requireRecentAuth() reaches it.
  reauthPromptHandler = adapted;
  return () => {
    reauthPromptHandler = null;
  };
}

let reauthPromptHandler: ((resolve: (code: string | null) => void) => void) | null = null;

function isRecentlyAuthenticated(): boolean {
  return lastReauthAt !== null && (Date.now() - lastReauthAt) < REAUTH_VALIDITY_MS;
}

async function getSessionAgeMs(): Promise<number | null> {
  const { data } = await supabase.auth.getSession();
  if (!data.session) return null;
  // Supabase JWT iat is the issue time. expires_at - 3600 ≈ iat for a 1h
  // token. Use that to estimate session age.
  const expiresAt = data.session.expires_at;
  if (!expiresAt) return null;
  // expires_at is a unix timestamp in seconds
  const issuedAtMs = expiresAt * 1000 - 3600_000;
  return Date.now() - issuedAtMs;
}

/**
 * Verifies that the session has been re-authenticated within the last 30 min.
 * If not, prompts the user via the registered ReauthPrompt for a 6-digit TOTP
 * code and elevates the session to AAL2 (see {@link stepUpToAal2}).
 *
 * CRITICAL: this NEVER calls supabase.auth.signInWithPassword. That primitive
 * yields an AAL1 session and, worse, RESETS an already-AAL2 session down to
 * AAL1 — which is incompatible with the DB's is_admin_aal2() enforcement.
 *
 * Throws if the step-up fails or is cancelled.
 */
export async function requireRecentAuth(): Promise<void> {
  if (isRecentlyAuthenticated()) return;

  const sessionAge = await getSessionAgeMs();
  if (sessionAge !== null && sessionAge < REAUTH_VALIDITY_MS) {
    // The session itself is fresh enough; treat as recently authenticated.
    lastReauthAt = Date.now() - sessionAge;
    return;
  }

  if (!reauthPromptHandler) {
    // No prompt registered -- the layout component didn't mount the modal.
    // Refuse the action rather than silently bypassing the guard.
    throw new Error('Re-authentication required. Reload the admin panel.');
  }

  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData.session?.user) {
    throw new Error('Not signed in.');
  }

  // Elevate to AAL2 via the TOTP challenge/verify path. If the session is
  // already AAL2 this returns true immediately without prompting (AAL2
  // persists across token refreshes, so this typically prompts once per
  // sign-in). Cancel or a bad code returns false.
  const elevated = await stepUpToAal2(
    () =>
      new Promise<string | null>((resolve) => {
        reauthPromptHandler!(resolve);
      }),
  );
  if (!elevated) {
    throw new Error('Re-authentication failed. A valid 6-digit code is required.');
  }
  lastReauthAt = Date.now();
}

/**
 * Wrapper: every sensitive admin op should be funnelled through this.
 * If reauth is required and the user cancels, the wrapper throws and the
 * caller's UI shows the error.
 */
export async function withRecentAuth<T>(op: () => Promise<T>): Promise<T> {
  await requireRecentAuth();
  return op();
}

// ── MFA scaffolding ────────────────────────────────────────────────────────
// Minimal TOTP enrolment helpers. Production-ready MFA needs:
//   - recovery codes (single-use bypass, generated and shown ONCE)
//   - device-trust ("don't ask again on this browser for 30 days")
//   - per-action step-up (some ops require fresh TOTP, not just AAL2 session)
//   - SMS / push fallback (TOTP only is fragile if the user loses the device)
//   - audit log of factor enrol / unenrol / verify events
//   - operator override (DBA can clear factors after support verification)
// This scaffold ships the bare minimum: enrol + verify + check current AAL.

export type MfaEnrolmentChallenge = {
  factorId: string;
  qrSvg: string;
  secret: string;
};

/**
 * Start TOTP enrolment. Returns the QR SVG for the user to scan and the
 * factor id to use in confirmTotpEnrolment(code). The user scans the QR
 * with Google Authenticator / Authy / 1Password / etc.
 */
export async function startTotpEnrolment(): Promise<MfaEnrolmentChallenge> {
  const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp' });
  if (error) throw error;
  return {
    factorId: data.id,
    qrSvg: data.totp.qr_code,
    secret: data.totp.secret,
  };
}

export async function confirmTotpEnrolment(factorId: string, code: string): Promise<void> {
  // Challenge + verify in one go. If the code is right, Supabase marks the
  // factor as 'verified' and the user's AAL becomes aal2 going forward.
  const { data: challengeData, error: challengeErr } = await supabase.auth.mfa.challenge({ factorId });
  if (challengeErr) throw challengeErr;
  const { error: verifyErr } = await supabase.auth.mfa.verify({
    factorId,
    challengeId: challengeData.id,
    code,
  });
  if (verifyErr) throw verifyErr;
  // Stamp the profile so admin layout knows the user satisfies the policy.
  // Best-effort: a failure here doesn't undo the verified factor.
  try {
    await supabase.rpc('confirm_my_mfa_enrolment');
  } catch {
    // Intentionally swallowed.
  }
}

export type AdminMfaStatus = {
  is_admin: boolean;
  mfa_enrolled?: boolean;
  enrolled_at?: string;
  admin_granted_at?: string;
  grace_days_remaining?: number;
  must_enrol?: boolean;
};

export async function getAdminMfaStatus(): Promise<AdminMfaStatus> {
  const { data, error } = await supabase.rpc('my_admin_mfa_status');
  if (error) throw error;
  return data as AdminMfaStatus;
}

/**
 * Shared AAL2 step-up primitive. If the session is already aal2, resolves true
 * immediately (no prompt). Otherwise, if the admin has a verified TOTP factor,
 * it asks `promptCode` for a 6-digit code and elevates the session via
 * challenge + verify. Returns true on success, false if there is no verified
 * factor, the prompt is cancelled, or the code is wrong.
 *
 * NEVER calls signInWithPassword — that would drop the session to aal1.
 */
async function stepUpToAal2(promptCode: () => Promise<string | null>): Promise<boolean> {
  const { data: aalData, error: aalErr } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aalErr) return false;
  if (aalData?.currentLevel === 'aal2') return true;

  const { data: factors } = await supabase.auth.mfa.listFactors();
  const totp = factors?.totp?.find((f) => f.status === 'verified');
  if (!totp) return false;

  const code = await promptCode();
  if (!code) return false;

  const { data: ch, error: chErr } = await supabase.auth.mfa.challenge({ factorId: totp.id });
  if (chErr) return false;
  const { error: verErr } = await supabase.auth.mfa.verify({
    factorId: totp.id,
    challengeId: ch.id,
    code,
  });
  return !verErr;
}

/**
 * If the panel session is currently aal1 but the admin has aal2 factors
 * enrolled, this prompts for a TOTP code and elevates the session to aal2.
 * Returns true if elevated, false if no factors exist or if cancelled.
 */
export async function ensureAal2(promptCode: () => Promise<string | null>): Promise<boolean> {
  return stepUpToAal2(promptCode);
}

export type SessionAalInfo = {
  // Current assurance level, or null when it could NOT be determined (error).
  level: 'aal1' | 'aal2' | null;
  hasVerifiedFactor: boolean;
  // True when getAuthenticatorAssuranceLevel / listFactors threw or errored.
  // Callers must fail CLOSED on this: treat as not-verified, never wave through.
  error: boolean;
};

/**
 * Reads the current session's AAL and whether a verified TOTP factor exists.
 * Used by AdminGuard to decide between "allow", "step up", and "enrol". On any
 * failure it reports `error: true` with `level: null` so the guard fails CLOSED.
 */
export async function getSessionAal(): Promise<SessionAalInfo> {
  try {
    const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (error || !data) {
      return { level: null, hasVerifiedFactor: false, error: true };
    }
    let hasVerifiedFactor = false;
    try {
      const { data: factors, error: factorsErr } = await supabase.auth.mfa.listFactors();
      if (factorsErr) {
        return { level: null, hasVerifiedFactor: false, error: true };
      }
      hasVerifiedFactor = Boolean(factors?.totp?.some((f) => f.status === 'verified'));
    } catch {
      return { level: null, hasVerifiedFactor: false, error: true };
    }
    return {
      level: (data.currentLevel as 'aal1' | 'aal2' | null) ?? null,
      hasVerifiedFactor,
      error: false,
    };
  } catch {
    return { level: null, hasVerifiedFactor: false, error: true };
  }
}

/**
 * Elevate the current admin session to aal2 by prompting for a TOTP code via
 * the registered ReauthModal. Used by AdminGuard on panel entry. Returns true
 * if the session is (now) aal2, false if there is no prompt handler, no
 * verified factor, or the user cancelled / entered a bad code. On success it
 * also refreshes the recent-auth window so sensitive ops aren't re-prompted
 * immediately. NEVER uses signInWithPassword.
 */
export async function stepUpAdminSessionToAal2(): Promise<boolean> {
  if (!reauthPromptHandler) return false;
  const elevated = await stepUpToAal2(
    () =>
      new Promise<string | null>((resolve) => {
        reauthPromptHandler!(resolve);
      }),
  );
  if (elevated) lastReauthAt = Date.now();
  return elevated;
}

// ── Wrapped sensitive admin ops ────────────────────────────────────────────
// PUBLIC API for sensitive admin mutations. UI callers import these
// *WithReauth wrappers so requireRecentAuth() can challenge the operator
// before the mutation hits the DB. The underlying ungated versions are
// named with an explicit `_unsafe` suffix and exist only for unit tests
// that assert RPC shape.

export async function grantTicketsWithReauth(userId: string, amount: number, note?: string) {
  return withRecentAuth(() => grantTickets_unsafe(userId, amount, note));
}

export async function adjustPointsWithReauth(userId: string, amount: number, note?: string) {
  return withRecentAuth(() => adjustPoints_unsafe(userId, amount, note));
}

export async function setSubscriptionTierWithReauth(
  userId: string,
  tier: 'free' | 'training' | 'pro' | 'elite',
  expiresAt?: string | null,
) {
  return withRecentAuth(() => setSubscriptionTier_unsafe(userId, tier, expiresAt));
}

/** Opens (or closes) challenges that pay real money, so it is challenged like the other grants. */
export async function setCashChallengeAccessWithReauth(userId: string, allowed: boolean, reason?: string) {
  return withRecentAuth(() => setCashChallengeAccess_unsafe(userId, allowed, reason));
}

export async function setUserAdminFlagWithReauth(userId: string, isAdmin: boolean) {
  return withRecentAuth(() => setUserAdminFlag_unsafe(userId, isAdmin));
}

export async function setUserBannedWithReauth(userId: string, banned: boolean) {
  return withRecentAuth(() => setUserBanned_unsafe(userId, banned));
}

export async function deleteUserWithReauth(userId: string) {
  return withRecentAuth(() => deleteUser_unsafe(userId));
}

export async function markPayoutPaidWithReauth(payoutId: string, input: MarkPayoutPaidInput) {
  return withRecentAuth(() => markPayoutPaid_unsafe(payoutId, input));
}

/** Mark a reward redemption sent (member is emailed) or rejected (points refunded). */
export async function resolveRedemptionWithReauth(
  id: string,
  status: 'sent' | 'rejected',
  codeOrTxn: string | null,
  note: string | null,
) {
  return withRecentAuth(() => resolveRedemption_unsafe(id, status, codeOrTxn, note));
}

/** Prices and stock move real money, so catalogue edits are challenged too. */
export async function upsertRewardCatalogWithReauth(input: RewardCatalogInput) {
  return withRecentAuth(() => upsertRewardCatalog_unsafe(input));
}

/** Affiliate links route member clicks (and Libo's commission), so edits are challenged too. */
export async function upsertPartnerOfferWithReauth(input: PartnerOfferInput) {
  return withRecentAuth(() => upsertPartnerOffer_unsafe(input));
}

/**
 * Record that a person checked the payee's photo ID and age (and, for an
 * under-18 giveaway winner, the parent/guardian's ID and the link). A
 * giveaway payout cannot be marked paid until this is recorded — enforced by
 * a trigger in supabase-migration-giveaway-claims.sql.
 */
export async function verifyPayoutIdentityWithReauth(payoutId: string, note: string | null) {
  return withRecentAuth(async () => {
    const { data, error } = await supabase.rpc('admin_verify_payout_identity', {
      p_payout_id: payoutId,
      p_note: note,
    });
    if (error) throw error;
    const r = data as { ok: boolean; error?: string };
    if (!r.ok) throw new Error(r.error ?? 'verify_failed');
  });
}

export type GiveawayForfeitReason = 'failed_verification' | 'ineligible' | 'declined';

/**
 * Forfeit a giveaway winner (failed ID/age check, ineligible, declined),
 * cancel their unpaid payout and draw a replacement from the same round's
 * entries at once. Irreversible.
 */
export async function forfeitGiveawayWinnerWithReauth(winnerId: string, reason: GiveawayForfeitReason) {
  return withRecentAuth(async () => {
    const { data, error } = await supabase.rpc('admin_forfeit_giveaway_winner', {
      p_winner_id: winnerId,
      p_reason: reason,
    });
    if (error) throw error;
    const r = data as { ok: boolean; error?: string; redraw?: { redrawn: number; no_entrants_left: number } };
    if (!r.ok) throw new Error(r.error ?? 'forfeit_failed');
    return r.redraw ?? { redrawn: 0, no_entrants_left: 0 };
  });
}

// Destructive content + drawing ops — all gated through requireRecentAuth().
// Deletes are irreversible (RLS-scoped) and winner draws are irreversible
// (writes ledger rows + flips state), so each needs an operator challenge
// before the mutation is committed.

export async function deleteGiveawayWithReauth(id: string) {
  return withRecentAuth(() => deleteGiveaway_unsafe(id));
}

export async function drawGiveawayWinnersWithReauth(giveawayId: string): Promise<number> {
  return withRecentAuth(() => drawGiveawayWinners_unsafe(giveawayId));
}

/**
 * Send (or resend) the winner email. The edge function checks
 * is_admin_aal2(), so if it answers not_admin while the panel session is
 * still aal1, step up once with the TOTP prompt and retry.
 */
export async function sendGiveawayWinnerEmailWithReauth(
  winnerId: string,
  resend = false,
): Promise<GiveawayWinnerEmailResult> {
  return withRecentAuth(async () => {
    try {
      return await sendGiveawayWinnerEmail_unsafe(winnerId, resend);
    } catch (err) {
      if (!(err instanceof GiveawayWinnerEmailError) || err.code !== 'not_admin') throw err;
      const aal = await getSessionAal();
      if (aal.level === 'aal2') throw err;
      if (!(await stepUpAdminSessionToAal2())) throw err;
      return sendGiveawayWinnerEmail_unsafe(winnerId, resend);
    }
  });
}

export async function deleteExerciseWithReauth(
  id: string,
): Promise<CanonicalMutationResult<ExerciseRow>> {
  return withRecentAuth(() => deleteExercise_unsafe(id));
}

export async function deleteWorkoutWithReauth(
  id: string,
): Promise<CanonicalMutationResult<WorkoutRow>> {
  return withRecentAuth(() => deleteWorkout_unsafe(id));
}

export async function deleteProgramWithReauth(
  id: string,
): Promise<CanonicalMutationResult<ProgramRow>> {
  return withRecentAuth(() => deleteProgram_unsafe(id));
}

export async function deleteMoneyChallengeWithReauth(id: string) {
  return withRecentAuth(() => deleteMoneyChallenge_unsafe(id));
}

export async function deleteGiveawayTemplateWithReauth(id: string) {
  return withRecentAuth(() => deleteGiveawayTemplate_unsafe(id));
}

export async function deleteReferralCodeWithReauth(id: string) {
  return withRecentAuth(() => deleteReferralCode_unsafe(id));
}

export async function deleteExerciseOverrideWithReauth(id: string) {
  return withRecentAuth(() => deleteExerciseOverride_unsafe(id));
}

export async function deleteWorkoutOverrideWithReauth(id: string) {
  return withRecentAuth(() => deleteWorkoutOverride_unsafe(id));
}

// ─── Media jobs (video processing + voiceover generation) ───────────────────
export type MediaJobStatus = 'pending' | 'processing' | 'done' | 'error';
export type MediaJobType = 'process_video' | 'generate_voiceover' | 'delete_video';
/**
 * Routes process_video / delete_video jobs to either the primary `video_url`
 * slot (default) or the alternate-angle `video_url_alt` slot (side-view clip
 * rendered as the PiP swap on the public site).
 */
export type MediaJobTarget = 'primary' | 'alt';

export type MediaJobRow = {
  id: number;
  exercise_id: string | null;
  job_type: MediaJobType;
  storage_path: string | null;
  voice: string | null;
  target: MediaJobTarget;
  status: MediaJobStatus;
  progress_message: string | null;
  error_message: string | null;
  output_url: string | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
  created_by: string | null;
  // New columns added in the lang+source_text migration. Optional in TS so
  // older rows (or non-voiceover jobs) without these fields stay typed.
  lang?: string | null;
  source_text?: string | null;
};

const RAW_VIDEO_BUCKET = 'exercise-videos-raw';

/**
 * Upload a raw MP4 to the private `exercise-videos-raw` bucket.
 * Returns the storage path that downstream jobs use to look up the file.
 */
export async function uploadExerciseVideoRaw(
  file: File,
  intendedSlug: string,
): Promise<{ storage_path: string }> {
  const safeSlug = intendedSlug.replace(/[^a-z0-9_-]+/gi, '_').toLowerCase() || 'exercise';
  const path = `${safeSlug}-${Date.now()}.mp4`;
  const { error } = await supabase.storage.from(RAW_VIDEO_BUCKET).upload(path, file, {
    contentType: 'video/mp4',
    upsert: false,
    // No `cacheControl` on purpose. This bucket is PRIVATE and write-once /
    // read-once: media-worker downloads the object with the service key, then
    // the ingest scripts delete it. Nothing is ever served to a browser or a
    // CDN from here, so Supabase's `no-cache` default costs nothing and a long
    // lifetime would buy nothing. Contrast with the public buckets above.
  });
  if (error) throw new Error(`upload failed: ${error.message}`);
  return { storage_path: path };
}

export async function createMediaJob(
  exercise_id: string,
  job_type: MediaJobType,
  storage_path: string | null = null,
  voice: string | null = null,
  target: MediaJobTarget = 'primary',
  lang?: string,
  source_text?: string,
): Promise<{ ok: boolean; job?: MediaJobRow; error?: string }> {
  const params: Record<string, unknown> = {
    p_exercise_id: exercise_id,
    p_job_type: job_type,
    p_storage_path: storage_path,
    p_voice: voice,
    p_target: target,
  };
  if (lang !== undefined) params.p_lang = lang;
  if (source_text !== undefined) params.p_source_text = source_text;
  const { data, error } = await supabase.rpc('admin_create_media_job', params);
  if (error) return { ok: false, error: error.message };
  return data as { ok: boolean; job?: MediaJobRow; error?: string };
}

export async function listMediaJobs(
  exercise_id: string | null = null,
  status: MediaJobStatus | null = null,
  limit = 50,
): Promise<MediaJobRow[]> {
  const { data, error } = await supabase.rpc('admin_list_media_jobs', {
    p_exercise_id: exercise_id,
    p_status: status,
    p_limit: limit,
  });
  if (error) throw error;
  return (data ?? []) as MediaJobRow[];
}

export async function getMediaJob(id: number): Promise<MediaJobRow | null> {
  const { data, error } = await supabase.rpc('admin_get_media_job', { p_id: id });
  if (error) throw error;
  const r = data as { ok: boolean; job?: MediaJobRow };
  return r.ok && r.job ? r.job : null;
}

/**
 * Subscribe to status updates for a single media_jobs row via Supabase Realtime.
 * Falls back to a 3s polling loop if realtime fails to connect within 2s.
 * Returns an unsubscribe function.
 */
export function subscribeToMediaJob(
  jobId: number,
  onUpdate: (job: MediaJobRow) => void,
): () => void {
  let cancelled = false;
  let pollTimer: ReturnType<typeof setInterval> | null = null;
  const channel = supabase
    .channel(`media-job-${jobId}`)
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'media_jobs',
        filter: `id=eq.${jobId}`,
      },
      (payload) => {
        if (!cancelled) onUpdate(payload.new as MediaJobRow);
      },
    )
    .subscribe();

  const startPolling = () => {
    if (pollTimer) return;
    pollTimer = setInterval(async () => {
      if (cancelled) return;
      try {
        const j = await getMediaJob(jobId);
        if (j && !cancelled) onUpdate(j);
      } catch {
        // ignore — next tick will retry
      }
    }, 3000);
  };

  // Fallback: if realtime hasn't subscribed in 2s, start polling.
  const fallback = setTimeout(() => {
    if (channel.state !== 'joined') startPolling();
  }, 2000);

  return () => {
    cancelled = true;
    clearTimeout(fallback);
    if (pollTimer) clearInterval(pollTimer);
    void supabase.removeChannel(channel);
  };
}

// ── AI coach usage ─────────────────────────────────────────────────────────
//
// Backed by `admin_ai_coach_usage(p_days)` — see
// libo-app-v2/supabase-migration-ai-coach-admin-rpc.sql. That RPC returns
// COUNTS AND SUMS ONLY, never rows of member content, and the shape of its
// return value is the guarantee: the coach stores no transcript on purpose,
// and there is no field here that could carry one. Do not "upgrade" this to a
// table read — the reasoning is in the migration's header and it is a product
// decision, not a technical one.

/** One day of the bounded window. Token counts, never content. */
export type AiCoachDay = {
  /** UTC date (the billing window key, not the app's 06:00-local day). */
  period_start: string;
  /** Members with at least one message that day. */
  members: number;
  messages: number;
  /** input + cache_write — the runbook's "billed input". */
  billed_input: number;
  /** Fresh input tokens alone. Priced lower than a cache write. */
  input: number;
  cache_write: number;
  /** cache_read — should be MOST of the input. See cacheHitRate(). */
  cached_input: number;
  output: number;
};

export type AiCoachTotals = Omit<AiCoachDay, 'period_start'>;

/**
 * A member at or near today's cap. `member_ref` is the first 8 hex characters
 * of their UUID — enough to paste into the Users page search, and deliberately
 * not a name, an email, or anything they said to the coach.
 */
export type AiCoachCapRow = {
  member_ref: string;
  messages: number;
  tokens: number;
  /** True when this is an admin's own usage, which today is most of it. */
  is_admin: boolean;
  max_tool_calls: number;
  /** Null until at least one request that day has settled. */
  avg_tool_calls: number | null;
};

/**
 * A recent upstream failure. `error_detail` is written and already redacted by
 * the Edge Function (`describeUpstreamError` scrubs any `sk-ant-` substring);
 * it is an API failure reason, not a member's message, and nothing is stripped
 * again on this side — that text is the whole point of the column.
 */
export type AiCoachFailure = {
  created_at: string;
  member_ref: string;
  error_detail: string;
  tool_calls: number;
};

export type AiCoachUsage = {
  /** Clamped server-side to 1..90 — the panel cannot ask for everything. */
  window_days: number;
  window_from: string;
  generated_at: string;
  /** DAILY_MESSAGE_LIMIT from supabase/functions/ai_coach/index.ts. */
  daily_message_limit: number;
  near_cap_threshold: number;
  /** MAX_TOOL_ITERATIONS. Persistently here means the model is hunting. */
  tool_call_ceiling: number;
  /**
   * Lifetime, NOT windowed — "has anyone ever used this" must not quietly
   * become "in the last 14 days". `non_admin_*` is the signal that matters:
   * every request on record today is the owner's own, so total usage and real
   * member usage are different facts.
   */
  ever: {
    member_days: number;
    members: number;
    non_admin_members: number;
    messages: number;
    non_admin_messages: number;
    first_day: string | null;
    last_day: string | null;
    non_admin_first_day: string | null;
  };
  today: AiCoachTotals;
  window_totals: AiCoachTotals;
  daily: AiCoachDay[];
  at_cap_count: number;
  near_cap_count: number;
  at_cap: AiCoachCapRow[];
  /** True when `at_cap` hit its 50-row ceiling and is not the whole list. */
  at_cap_truncated: boolean;
  tool_calls: { requests: number; avg: number; max: number; at_ceiling: number };
  /** Requests still unsettled after an hour. Rising = settle is failing. */
  unsettled_over_1h: number;
  failures: AiCoachFailure[];
};

/**
 * Anthropic list prices for the model the coach actually runs — `MODEL` in
 * `libo-app-v2/supabase/functions/ai_coach/index.ts` is `claude-sonnet-5-5`.
 * USD per million tokens, from Anthropic's published pricing (checked
 * 14 Oct 2026): Sonnet 5.5 input $2.00, output $10.00, cache read $0.20.
 * A cache WRITE is 1.25x input, hence $2.50.
 *
 * THIS IS THE ONE PLACE A PRICE CHANGE HAS TO LAND. It is here rather than in
 * the RPC so that re-pricing is a web deploy, not a migration — and so that
 * someone grepping for a dollar figure finds exactly one. Cross-check:
 * docs/RUNBOOK-ai-coach-costs.md quotes ~$0.018 per message with the system
 * prompt cached, which is roughly what these rates give for one cached-prefix
 * turn; if the panel's cost-per-message drifts far from that, either the cache
 * stopped hitting or the model changed.
 *
 * If `MODEL` in the Edge Function changes, change these. There is no shared
 * source of truth for it, and nothing will fail loudly if they disagree — the
 * panel will just quietly report the wrong bill.
 */
export const AI_COACH_RATES_USD_PER_MTOK = {
  input: 2.0,
  cacheWrite: 2.5,
  cacheRead: 0.2,
  output: 10.0,
} as const;

/** USD for one bucket of token counters, at the rates above. */
export function aiCoachCostUsd(t: AiCoachTotals): number {
  const r = AI_COACH_RATES_USD_PER_MTOK;
  return (
    (t.input * r.input +
      t.cache_write * r.cacheWrite +
      t.cached_input * r.cacheRead +
      t.output * r.output) /
    1_000_000
  );
}

/**
 * Share of input tokens served from the prompt cache, 0..1, or null when there
 * is no input at all to divide by (which is the honest answer at zero usage —
 * NOT 0, which would read as "the cache is broken").
 *
 * The runbook's first weekly check: this should be MOST of the input. Near
 * zero means the system-prompt cache is not being hit and the bill is several
 * times what it should be, usually because the system prompt changed between
 * requests.
 */
export function aiCoachCacheHitRate(t: AiCoachTotals): number | null {
  const total = t.cached_input + t.billed_input;
  if (total <= 0) return null;
  return t.cached_input / total;
}

export async function fetchAiCoachUsage(days = 14): Promise<AiCoachUsage> {
  const { data, error } = await supabase.rpc('admin_ai_coach_usage', { p_days: days });
  if (error) throw error;
  return data as AiCoachUsage;
}

// ── App version gate (supabase-migration-app-version-rules.sql in libo-app-v2) ──
// One row per platform. The mobile app compares the INSTALLED store binary to
// these: below min_version = blocking "update to carry on" screen, below
// latest_version = dismissible nudge. Empty = nothing shows.

export type AppVersionRule = {
  platform: 'ios' | 'android';
  min_version: string | null;
  latest_version: string | null;
  store_url: string | null;
  updated_at: string;
};

export const APP_VERSION_PATTERN = /^\d+(\.\d+){0,3}$/;

export async function fetchAppVersionRules(): Promise<AppVersionRule[]> {
  const { data, error } = await supabase
    .from('app_version_rules')
    .select('platform, min_version, latest_version, store_url, updated_at')
    .order('platform');
  if (error) throw error;
  return (data ?? []) as AppVersionRule[];
}

export async function updateAppVersionRule(
  platform: AppVersionRule['platform'],
  patch: Pick<AppVersionRule, 'min_version' | 'latest_version' | 'store_url'>,
): Promise<void> {
  const { data, error } = await supabase
    .from('app_version_rules')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('platform', platform)
    .select('platform');
  if (error) throw error;
  // RLS turns a forbidden update into "0 rows", not an error.
  if (!data || data.length === 0) throw new Error('Not saved: no permission (sign in again with MFA).');
}

// ── Reported foods (food catalogue, libo-app-v2 supabase-migration-*food*) ──
// Members can report a food in the calorie tracker (wrong kcal, wrong product,
// wrong portion). Reported rows land here; enough reports hide a row until an
// admin restores, corrects or deletes it. Authorization is server-side
// (is_admin, same as the other admin RPCs).

export type ReportedFoodReasons = { kcal?: number; product?: number; portion?: number };

export type ReportedFood = {
  id: number;
  kind: 'generic' | 'product';
  name: string;
  brand: string | null;
  barcode: string | null;
  kcal100: number | null;
  p100: number | null;
  c100: number | null;
  f100: number | null;
  serving_g: number | null;
  report_count: number;
  reasons: ReportedFoodReasons | null;
  hidden_at: string | null;
  last_reported_at: string | null;
};

export type ResolveFoodAction = 'restore' | 'update' | 'delete';

export type ResolveFoodValues = {
  name: string;
  brand: string | null;
  kcal100: number;
  p100: number;
  c100: number;
  f100: number;
  serving_g: number | null;
};

/** True when PostgREST says the function is not on this database (migration not applied yet). */
export function isMissingRpcError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  const msg = (error.message || '').toLowerCase();
  return error.code === 'PGRST202' || error.code === '42883' || msg.includes('does not exist') || msg.includes('schema cache');
}

const toNum = (v: unknown): number | null => (v === null || v === undefined || v === '' ? null : Number(v));

export async function listReportedFoods(): Promise<ReportedFood[]> {
  const { data, error } = await supabase.rpc('admin_list_reported_foods');
  if (error) {
    if (isMissingRpcError(error)) {
      throw new Error(
        'admin_list_reported_foods is not on this database yet. The reported-foods backend migration has to be applied first.',
      );
    }
    throw error;
  }
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    id: Number(r.id),
    kind: r.kind === 'generic' ? 'generic' : 'product',
    name: String(r.name ?? ''),
    brand: (r.brand as string | null) ?? null,
    barcode: (r.barcode as string | null) ?? null,
    kcal100: toNum(r.kcal100),
    p100: toNum(r.p100),
    c100: toNum(r.c100),
    f100: toNum(r.f100),
    serving_g: toNum(r.serving_g),
    report_count: Number(r.report_count ?? 0),
    reasons: (r.reasons as ReportedFoodReasons | null) ?? null,
    hidden_at: (r.hidden_at as string | null) ?? null,
    last_reported_at: (r.last_reported_at as string | null) ?? null,
  }));
}

/**
 * Restore, correct or delete a reported food. Returns the RPC's result text:
 * 'ok', 'not_allowed' (deleting a generic BLS food), 'invalid' (values
 * rejected) or another server message. Throws on transport / missing RPC.
 */
export async function resolveReportedFood(
  id: number,
  action: ResolveFoodAction,
  values?: ResolveFoodValues,
): Promise<string> {
  const { data, error } = await supabase.rpc('admin_resolve_food', {
    p_id: id,
    p_action: action,
    p_name: values?.name ?? null,
    p_brand: values?.brand ?? null,
    p_kcal100: values?.kcal100 ?? null,
    p_p100: values?.p100 ?? null,
    p_c100: values?.c100 ?? null,
    p_f100: values?.f100 ?? null,
    p_serving_g: values?.serving_g ?? null,
  });
  if (error) {
    if (isMissingRpcError(error)) {
      throw new Error('admin_resolve_food is not on this database yet. The reported-foods backend migration has to be applied first.');
    }
    throw error;
  }
  return typeof data === 'string' ? data : String(data ?? '');
}

// ── Movement choice: push-ups vs squats ───────────────────────────────────
// Read-only admin RPCs from libo-app-v2/supabase-migration-admin-first-reps-exercise.sql.
// Every fetcher here returns null when the RPC fails (most often: migration
// not applied on this database yet) so the page hides the extra info instead
// of failing. first_reps_claims.exercise uses 'push_up' / 'squat';
// challenge_completions.exercises uses option ids 'pushups' / 'squats'.

/** Display label for a movement id from either table. Unknown ids pass through. */
export function movementLabel(id: string | null | undefined): string {
  if (id === 'push_up' || id === 'pushups') return 'Push-ups';
  if (id === 'squat' || id === 'squats') return 'Squats';
  if (!id || id === 'unknown') return 'Unknown';
  return id;
}

/** Challenge days per movement. A day with both counts in pushups, squats and both. */
export type MovementDays = {
  pushups_days: number;
  squats_days: number;
  both_days: number;
  unknown_days: number;
};

/** "Push-ups 12 · Squats 5 · Unknown 30" (zero parts left out; '-' when empty). */
export function formatMovementDays(d: MovementDays | null | undefined): string {
  if (!d) return '-';
  const parts: string[] = [];
  if (d.pushups_days) parts.push(`Push-ups ${d.pushups_days}`);
  if (d.squats_days) parts.push(`Squats ${d.squats_days}`);
  if (d.both_days) parts.push(`Both ${d.both_days}`);
  if (d.unknown_days) parts.push(`Unknown ${d.unknown_days}`);
  return parts.length ? parts.join(' · ') : '-';
}

function toMovementMap(rows: unknown, key: string): Record<string, MovementDays> {
  const out: Record<string, MovementDays> = {};
  for (const r of (rows ?? []) as Record<string, unknown>[]) {
    out[String(r[key])] = {
      pushups_days: Number(r.pushups_days ?? 0),
      squats_days: Number(r.squats_days ?? 0),
      both_days: Number(r.both_days ?? 0),
      unknown_days: Number(r.unknown_days ?? 0),
    };
  }
  return out;
}

export type FirstRepsSplitRow = { exercise: string; claims: number };

/** First 5 reps claims per exercise, or null if unavailable. */
export async function fetchFirstRepsSplit(): Promise<FirstRepsSplitRow[] | null> {
  const { data, error } = await supabase.rpc('admin_first_reps_split');
  if (error) return null;
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    exercise: String(r.exercise ?? 'unknown'),
    claims: Number(r.claims ?? 0),
  }));
}

export type UserFirstReps = { exercise: string | null; claimed_at: string | null };

/**
 * One member's First 5 reps claim. Resolves to { claim: null } when they never
 * claimed, and to null when the info is unavailable.
 */
export async function fetchUserFirstReps(userId: string): Promise<{ claim: UserFirstReps | null } | null> {
  const { data, error } = await supabase.rpc('admin_user_first_reps', { p_user_id: userId });
  if (error) return null;
  const row = ((data ?? []) as Record<string, unknown>[])[0];
  if (!row) return { claim: null };
  return {
    claim: {
      exercise: (row.exercise as string | null) ?? null,
      claimed_at: (row.claimed_at as string | null) ?? null,
    },
  };
}

/** Money challenge days per movement, keyed by challenge id, or null if unavailable. */
export async function fetchChallengeExerciseSplit(): Promise<Record<string, MovementDays> | null> {
  const { data, error } = await supabase.rpc('admin_challenge_exercise_split');
  if (error) return null;
  return toMovementMap(data, 'challenge_id');
}

/** One cycle's challenge days per movement, keyed by user id, or null if unavailable. */
export async function fetchCycleExerciseSplit(cycleId: string): Promise<Record<string, MovementDays> | null> {
  const { data, error } = await supabase.rpc('admin_cycle_exercise_split', { p_cycle_id: cycleId });
  if (error) return null;
  return toMovementMap(data, 'user_id');
}

/** One member's challenge days per movement, keyed by enrollment id, or null if unavailable. */
export async function fetchUserEnrollmentExercises(userId: string): Promise<Record<string, MovementDays> | null> {
  const { data, error } = await supabase.rpc('admin_user_enrollment_exercises', { p_user_id: userId });
  if (error) return null;
  return toMovementMap(data, 'enrollment_id');
}

// ── Training styles ("What do you like to train?") ─────────────────────────
// RPC from supabase/migrations-pending/supabase-migration-admin-training-styles.sql.

/**
 * Aggregated training-style picks for members created in the last `days`
 * days (null = all time). Resolves to 'unavailable' when the RPC is not on
 * this database yet, so the card can say so quietly instead of failing.
 */
export async function fetchTrainingStylesSummary(days: number | null): Promise<TrainingStylesSummary | 'unavailable'> {
  const { data, error } = await supabase.rpc('admin_training_styles_summary', { p_days: days });
  if (error) {
    if (isMissingRpcError(error)) return 'unavailable';
    throw error;
  }
  return parseTrainingStylesSummary(data);
}

/**
 * One member's picks and places. training_styles is null when never asked.
 * Resolves to null when the column is not on this database yet.
 */
export async function fetchUserTrainingStyles(
  userId: string,
): Promise<{ training_styles: string[] | null; locations: string[] | null } | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select('training_styles, locations')
    .eq('id', userId)
    .maybeSingle();
  if (error) return null;
  const row = (data ?? {}) as { training_styles?: string[] | null; locations?: string[] | null };
  return { training_styles: row.training_styles ?? null, locations: row.locations ?? null };
}

// ── Member training plans (admin member page) ──────────────────────────────
//
// Reads plans / plan_sessions / plan_session_items directly as the signed-in
// admin. Needs the "Admins can view all plans|plan sessions|plan session items"
// SELECT policies (libo-app-v2/supabase-migration-admin-read-plans.sql);
// without them RLS returns zero rows and the section shows the empty state.
//
// plans is read with select('*') so the optional `source` column (onboarding |
// generator | manual | ...) is picked up where it exists and does not 400
// where it does not (NULL / missing = origin unknown, older plans).

export type AdminPlanItem = {
  id: string;
  plan_session_id: string;
  /** Mobile writes the bundled exercises.json id, which is the slug. */
  exercise_id: string;
  sets: number | null;
  reps: number | null;
  reps_unit: string | null;
  rest_seconds: number | null;
  order_index: number | null;
  notes: string | null;
  phase: string | null;
};

export type AdminPlanSession = {
  id: string;
  plan_id: string;
  session_index: number | null;
  label: string | null;
  focus_muscles: string[] | null;
  created_at: string | null;
  items: AdminPlanItem[];
};

export type AdminPlan = {
  id: string;
  user_id: string;
  name: string | null;
  goal: string | null;
  experience: string | null;
  equipment: string | null;
  duration_weeks: number | null;
  frequency: number | null;
  split_type: string | null;
  focus_muscles: string[] | null;
  neglect_muscles: string[] | null;
  status: string | null;
  completed_session_count: number | null;
  created_at: string | null;
  activated_at: string | null;
  archived_at: string | null;
  progressive_overload: boolean | null;
  /** Optional column; undefined when the database does not have it yet. */
  source?: string | null;
  sessions: AdminPlanSession[];
};

export async function fetchUserPlans(userId: string): Promise<AdminPlan[]> {
  const { data: planRows, error: planErr } = await supabase
    .from('plans')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });
  if (planErr) throw planErr;
  const plans = (planRows ?? []) as Omit<AdminPlan, 'sessions'>[];
  if (plans.length === 0) return [];

  const { data: sessionRows, error: sessErr } = await supabase
    .from('plan_sessions')
    .select('*')
    .in('plan_id', plans.map((p) => p.id))
    .order('session_index', { ascending: true });
  if (sessErr) throw sessErr;
  const sessions = (sessionRows ?? []) as Omit<AdminPlanSession, 'items'>[];

  let items: AdminPlanItem[] = [];
  if (sessions.length > 0) {
    const { data: itemRows, error: itemErr } = await supabase
      .from('plan_session_items')
      .select('*')
      .in('plan_session_id', sessions.map((s) => s.id))
      .order('order_index', { ascending: true });
    if (itemErr) throw itemErr;
    items = (itemRows ?? []) as AdminPlanItem[];
  }

  const itemsBySession = new Map<string, AdminPlanItem[]>();
  for (const it of items) {
    const list = itemsBySession.get(it.plan_session_id) ?? [];
    list.push(it);
    itemsBySession.set(it.plan_session_id, list);
  }
  const sessionsByPlan = new Map<string, AdminPlanSession[]>();
  for (const s of sessions) {
    const list = sessionsByPlan.get(s.plan_id) ?? [];
    list.push({ ...s, items: itemsBySession.get(s.id) ?? [] });
    sessionsByPlan.set(s.plan_id, list);
  }
  return plans.map((p) => ({ ...p, sessions: sessionsByPlan.get(p.id) ?? [] }));
}
