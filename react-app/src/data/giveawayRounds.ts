/**
 * Giveaway rounds. Single source of truth for the public Official Giveaway
 * Rules page (/giveaway-rules).
 *
 * Model decided by Noah on 10 Nov 2026 — canon LEGAL-COMPETITIONS.md §4b/§5/§8
 * and REWARDS-ECONOMY-RULES.md §8.1/§8.4. One open draw per round, every
 * eligible paying member entered automatically (Free 0 since 21 Dec 2026, Premium 3, Elite 9
 * — Elite added 19 Nov 2026 — plus the same again per loyalty month — Noah,
 * 13 Nov 2026), entries activate on one completed workout while the round
 * is open.
 *
 * Adding a round is a one-line change: append an object below. Dates are
 * calendar dates in Berlin time (Europe/Berlin); a round opens at 00:00 on
 * `opens` and closes at 23:59 on `closes`. The draw is started and checked by a
 * person at the close (since 27 Dec 2026); the winner is announced the following day.
 *
 * 14 Nov 2026 (Noah): one big giveaway a month, promoted for its whole run,
 * instead of four weekly EUR 150 rounds. Rounds can differ in length and more
 * than one can be open at a time. Must match the `giveaways` rows on the server.
 */

export type GiveawayRound = {
  /** Round number, rendered as "Round {n}". */
  n: number;
  /** First day of the round, YYYY-MM-DD, Berlin time. Opens 00:00. */
  opens: string;
  /** Last day of the round, YYYY-MM-DD, Berlin time. Closes 23:59. */
  closes: string;
  /** Round name, as in the app. */
  title: string;
  /** The prize, as written in the rules table. */
  prize: string;
  /** Number of winners drawn in this round. */
  winners: number;
  /** Short prize name for the /giveaway page headline. */
  prizeName: string;
  /** Cash alternative in euros (80% of the item's price, Noah 15 Nov 2026). */
  cashEur: number;
  /** Prop render under /props used as the /giveaway hero. */
  prop: string;
  /** Optional transparent Blender loop under /loops (replaces the prop in the hero). */
  loop?: string;
};

export const GIVEAWAY_ROUNDS: GiveawayRound[] = [
  {
    n: 1,
    title: 'PlayStation 5 Giveaway',
    opens: '2026-11-23',
    closes: '2026-12-20',
    prize: 'A PlayStation 5, or €400 cash instead',
    winners: 1,
    prizeName: 'PlayStation 5',
    cashEur: 400,
    prop: 'ps5-slim',
    loop: 'ps5',
  },
];

/**
 * Entries per member per round, by plan. Same activation rule for every plan.
 * Free is 0 since 21 Dec 2026 (Noah): the monthly draw is for paying members
 * only, plus the free postal route (the server's entry function returns 0 for
 * Free). Was free: 1. The postal cap below is derived, so letters still reach
 * Elite parity: 9 base + 9 per loyalty month on Free.
 */
export const GIVEAWAY_ENTRIES = { free: 0, premium: 3, elite: 9 } as const;

/**
 * Loyalty entries (Noah, 10 Nov 2026; computed server-side). For every
 * calendar month in a row before the round's month in which the member
 * completed at least one workout of LOYALTY_MIN_WORKOUT_MINUTES or more, they
 * get LOYALTY_PER_MONTH extra entries, counting up to LOYALTY_MAX_MONTHS
 * months. A month without such a workout restarts the count. Must match the
 * server, which is the one that actually assigns entries.
 */
/** Equal to the plan's base entries: entries accumulate per month (Noah, 13 Nov 2026). */
export const LOYALTY_PER_MONTH = {
  free: GIVEAWAY_ENTRIES.free,
  premium: GIVEAWAY_ENTRIES.premium,
  elite: GIVEAWAY_ENTRIES.elite,
} as const;
export const LOYALTY_MAX_MONTHS = 12;
export const LOYALTY_MIN_WORKOUT_MINUTES = 3;

/** Most entries a member can hold in one round: base + a full loyalty streak. */
export const GIVEAWAY_MAX_ENTRIES = {
  free: GIVEAWAY_ENTRIES.free + LOYALTY_PER_MONTH.free * LOYALTY_MAX_MONTHS,
  premium: GIVEAWAY_ENTRIES.premium + LOYALTY_PER_MONTH.premium * LOYALTY_MAX_MONTHS,
  elite: GIVEAWAY_ENTRIES.elite + LOYALTY_PER_MONTH.elite * LOYALTY_MAX_MONTHS,
} as const;

/**
 * Free entry by post (Noah, 13 Nov 2026; parity raised to Elite 19 Nov 2026).
 * One letter = one entry. Letters let a member reach exactly what an Elite
 * member with the same loyalty months holds, never more: on Free that is
 * 8 + 8 per loyalty month (max 104). A Premium member can top up to the same
 * Elite figure; an Elite member already holds it, so letters add nothing. It
 * must arrive before the round closes, and the member still needs one workout
 * in the round. Must match the server
 * (libo-app-v2/supabase-migration-giveaway-postal-entries.sql).
 */
export const POSTAL_BASE_LETTERS = GIVEAWAY_ENTRIES.elite - GIVEAWAY_ENTRIES.free;
export const POSTAL_LETTERS_PER_LOYALTY_MONTH = LOYALTY_PER_MONTH.elite - LOYALTY_PER_MONTH.free;
export const POSTAL_MAX_LETTERS = POSTAL_BASE_LETTERS + POSTAL_LETTERS_PER_LOYALTY_MONTH * LOYALTY_MAX_MONTHS;

/**
 * Where letters go (Noah, 14 Nov 2026): his mother's business office in
 * Andernach, which logs each letter's arrival date and sends Noah a photo the
 * same day. Addressed c/o the business so the post delivers it.
 */
export const POSTAL_ENTRY_ADDRESS: readonly string[] | null = [
  'Libo Giveaway',
  'c/o Fornicher Hof',
  'Fornicher Weg 3',
  '56626 Andernach',
  'Germany',
];

/** Days a winner has to claim before a new winner is drawn. */
export const GIVEAWAY_CLAIM_DAYS = 7;

/** Minimum age to be entered. */
export const GIVEAWAY_MIN_AGE = 16;

/**
 * Excluded places, in addition to anywhere local law prohibits the giveaway.
 * Noah, 10 Nov 2026. Quebec is NOT on this list (removed 10 Nov 2026) — it
 * stays excluded from cash challenges only (Terms §Governing Law).
 * India, Nigeria, Ghana and Kenya opened 23 Dec 2026 (Noah). Keep in sync with
 * the 'giveaway' rows in the restricted_regions table.
 */
export const GIVEAWAY_EXCLUDED = [
  'mainland China',
  'Cuba',
  'Iran',
  'North Korea',
  'Syria',
];

/**
 * Formats a YYYY-MM-DD date as e.g. "Mon 23 Nov 2026". Parsed and formatted in
 * UTC so the calendar date never shifts with the reader's own timezone.
 */
export function formatRoundDate(iso: string, offsetDays = 0): string {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + offsetDays));
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

/**
 * The round to feature on /giveaway: the open one if any, otherwise the next
 * to open, otherwise the most recent. Dates are compared in Berlin time by
 * comparing YYYY-MM-DD strings, which is what the rounds are written in.
 */
export function featuredRound(now: Date = new Date()): GiveawayRound | undefined {
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now);
  const open = GIVEAWAY_ROUNDS.find((r) => r.opens <= today && today <= r.closes);
  if (open) return open;
  const upcoming = GIVEAWAY_ROUNDS.filter((r) => r.opens > today).sort((a, b) => a.opens.localeCompare(b.opens));
  if (upcoming.length) return upcoming[0];
  return [...GIVEAWAY_ROUNDS].sort((a, b) => b.closes.localeCompare(a.closes))[0];
}

/** Whether a round is open, upcoming or closed today (Berlin). */
export function roundStatus(r: GiveawayRound, now: Date = new Date()): 'open' | 'upcoming' | 'closed' {
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now);
  if (today < r.opens) return 'upcoming';
  if (today > r.closes) return 'closed';
  return 'open';
}

/** YYYY-MM-DD shifted by whole calendar days (UTC arithmetic, no TZ drift). */
export function addDays(ymd: string, days: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/**
 * Epoch ms of 00:00 Europe/Berlin on a YYYY-MM-DD date. Works out Berlin's UTC
 * offset for that day (CET/CEST) via Intl, so it is right in any reader's
 * timezone and across the DST switch.
 */
export function berlinMidnight(ymd: string): number {
  const [y, m, d] = ymd.split('-').map(Number);
  const guess = Date.UTC(y, m - 1, d);
  const offsetAt = (t: number) => {
    const p = Object.fromEntries(
      new Intl.DateTimeFormat('en-US', {
        timeZone: 'Europe/Berlin', hourCycle: 'h23',
        year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
      }).formatToParts(t).map((x) => [x.type, x.value]),
    );
    const wall = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
    return wall - t;
  };
  return guess - offsetAt(guess - offsetAt(guess));
}

/** When a round opens: 00:00 Berlin on `opens`. */
export function roundOpensAt(r: GiveawayRound): number {
  return berlinMidnight(r.opens);
}

/**
 * When a round closes: the end of 23:59 Berlin on `closes`, i.e. 00:00 the day
 * after, which is how the server stores `giveaways.ends_at` (it reads
 * `ends_at - 1 second` as the last moment of the round).
 */
export function roundClosesAt(r: GiveawayRound): number {
  return berlinMidnight(addDays(r.closes, 1));
}

/**
 * The day the winner is announced, YYYY-MM-DD. The rules (/giveaway-rules,
 * "The Draw") say the winner is drawn (started and checked by a person) when the round
 * closes and announced the day after, so this is derived from `closes`, never typed in.
 */
export function announceDate(r: GiveawayRound): string {
  return addDays(r.closes, 1);
}

/**
 * The next round to open after the featured one, if any: the earliest round
 * that opens later than today (Berlin) and is not `featured`. Undefined when
 * nothing else is scheduled.
 */
export function nextRound(featured: GiveawayRound | undefined, now: Date = new Date()): GiveawayRound | undefined {
  return GIVEAWAY_ROUNDS
    .filter((r) => r !== featured && roundStatus(r, now) === 'upcoming')
    .sort((a, b) => a.opens.localeCompare(b.opens))[0];
}

/**
 * What a round's countdown points at, at `now` (epoch ms): the opening before it
 * opens, then (unless `until` is 'open') the close; null once there is nothing
 * left to count to.
 */
export function countdownTarget(round: GiveawayRound, now: number, until: 'auto' | 'open' = 'auto'):
  { phase: 'opens' | 'closes'; target: number } | null {
  const opensAt = roundOpensAt(round);
  if (now < opensAt) return { phase: 'opens', target: opensAt };
  if (until === 'open') return null;
  const closesAt = roundClosesAt(round);
  if (now < closesAt) return { phase: 'closes', target: closesAt };
  return null;
}
