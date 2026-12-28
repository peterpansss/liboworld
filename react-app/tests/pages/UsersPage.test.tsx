/**
 * Tests for src/pages/admin/UsersPage.tsx.
 *
 * The Users page exposes four sensitive actions: grantTickets, adjustPoints,
 * setSubscriptionTier, setUserAdminFlag. These MUST be invoked through the
 * *WithReauth wrappers in lib/adminApi so that requireRecentAuth() can
 * challenge the operator before the mutation hits the database.
 *
 * The mock below provides BOTH the un-wrapped and the wrapped variants. The
 * wrapped variants forward to a tiny shim that also calls a spy on
 * `requireRecentAuth`, so each test can assert:
 *   1. The wrapped variant was invoked (i.e. UsersPage imported the gated name)
 *   2. The re-auth gate spy fired before the underlying RPC ran
 *
 * If a future refactor accidentally drops the `*WithReauth as foo` rename in
 * UsersPage.tsx, every assertion in the "re-auth gate" describe block fails.
 */
/// <reference types="@testing-library/jest-dom" />
import * as React from 'react';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent, act } from '@testing-library/react';

void React;

const USER_FIXTURE = {
  id: 'u_alice',
  email: 'alice@example.com',
  signup_at: '2024-01-01T00:00:00Z',
  last_sign_in_at: null,
  name: 'Alice',
  goal: null,
  activity_level: null,
  experience: null,
  days_per_week: null,
  is_admin: false,
  profile_created_at: null,
  profile_updated_at: null,
  tier: 'free',
  subscription_status: null,
  subscription_expires_at: null,
  points: 100,
  tickets: 5,
  workout_count: 3,
  last_workout_at: '2024-01-15T00:00:00Z',
};

vi.mock('../../src/lib/adminApi', async () => {
  const actual = await vi.importActual<typeof import('../../src/lib/adminApi')>('../../src/lib/adminApi');
  const requireRecentAuthSpy = vi.fn(async () => {});
  const grantTicketsSpy = vi.fn(async () => {});
  const adjustPointsSpy = vi.fn(async () => {});
  const setSubscriptionTierSpy = vi.fn(async () => {});
  const setUserAdminFlagSpy = vi.fn(async () => {});
  const setCashChallengeAccessSpy = vi.fn(async (..._args: unknown[]) => {});

  const grantTicketsWithReauthSpy = vi.fn(async (...args: unknown[]) => {
    await requireRecentAuthSpy();
    return grantTicketsSpy(...args);
  });
  const adjustPointsWithReauthSpy = vi.fn(async (...args: unknown[]) => {
    await requireRecentAuthSpy();
    return adjustPointsSpy(...args);
  });
  const setSubscriptionTierWithReauthSpy = vi.fn(async (...args: unknown[]) => {
    await requireRecentAuthSpy();
    return setSubscriptionTierSpy(...args);
  });
  const setUserAdminFlagWithReauthSpy = vi.fn(async (...args: unknown[]) => {
    await requireRecentAuthSpy();
    return setUserAdminFlagSpy(...args);
  });

  return {
    listUsers: vi.fn(async () => [USER_FIXTURE]),
    fetchUserTopWorkouts: vi.fn(async () => []),
    fetchUserCodes: vi.fn(async () => ({ referral: null, gift: null, store_offer: null })),
    fetchCashChallengeAccess: vi.fn(async () => ({ allowed: false, reason: null, created_at: null, can_enter: false })),
    setCashChallengeAccess_unsafe: setCashChallengeAccessSpy,
    setCashChallengeAccessWithReauth: vi.fn(async (...args: unknown[]) => {
      await requireRecentAuthSpy();
      return setCashChallengeAccessSpy(...args);
    }),
    fetchUserRecentWorkouts: vi.fn(async () => []),
    fetchUserPointsLedger: vi.fn(async () => []),
    fetchLeaderboard: vi.fn(async () => []),
    fetchUserFirstReps: vi.fn(async () => ({ claim: { exercise: 'squat', claimed_at: '2026-12-20T10:00:00Z' } })),
    fetchUserTrainingStyles: vi.fn(async () => ({ training_styles: ['core', 'glutes_legs'], locations: ['Home'] })),
    fetchUserEnrollmentExercises: vi.fn(async () => null),
    fetchUserPlans: vi.fn(async () => []),
    listExercises: vi.fn(async () => [{ id: 'gym_162', slug: 'zercher_squat', name: 'Zercher Squat' }]),
    formatMovementDays: actual.formatMovementDays,
    movementLabel: actual.movementLabel,
    // Sensitive ops: BOTH variants exposed for the mock so the page can be
    // refactored in either direction without breaking the suite.
    grantTickets: grantTicketsSpy,
    adjustPoints: adjustPointsSpy,
    setSubscriptionTier: setSubscriptionTierSpy,
    setUserAdminFlag: setUserAdminFlagSpy,
    grantTicketsWithReauth: grantTicketsWithReauthSpy,
    adjustPointsWithReauth: adjustPointsWithReauthSpy,
    setSubscriptionTierWithReauth: setSubscriptionTierWithReauthSpy,
    setUserAdminFlagWithReauth: setUserAdminFlagWithReauthSpy,
    // Reauth machinery
    requireRecentAuth: requireRecentAuthSpy,
  };
});

import * as adminApi from '../../src/lib/adminApi';
import { UsersPage } from '../../src/pages/admin/UsersPage';

// Pull typed handles to the mocked spies, so the test bodies get autocompletion.
const mocked = adminApi as unknown as {
  listUsers: ReturnType<typeof vi.fn>;
  fetchUserTopWorkouts: ReturnType<typeof vi.fn>;
  fetchUserRecentWorkouts: ReturnType<typeof vi.fn>;
  fetchUserPointsLedger: ReturnType<typeof vi.fn>;
  fetchLeaderboard: ReturnType<typeof vi.fn>;
  fetchUserFirstReps: ReturnType<typeof vi.fn>;
  fetchUserTrainingStyles: ReturnType<typeof vi.fn>;
  fetchUserPlans: ReturnType<typeof vi.fn>;
  fetchCashChallengeAccess: ReturnType<typeof vi.fn>;
  setCashChallengeAccess_unsafe: ReturnType<typeof vi.fn>;
  grantTickets: ReturnType<typeof vi.fn>;
  adjustPoints: ReturnType<typeof vi.fn>;
  setSubscriptionTier: ReturnType<typeof vi.fn>;
  setUserAdminFlag: ReturnType<typeof vi.fn>;
  grantTicketsWithReauth: ReturnType<typeof vi.fn>;
  adjustPointsWithReauth: ReturnType<typeof vi.fn>;
  setSubscriptionTierWithReauth: ReturnType<typeof vi.fn>;
  setUserAdminFlagWithReauth: ReturnType<typeof vi.fn>;
  requireRecentAuth: ReturnType<typeof vi.fn>;
};

beforeEach(() => {
  mocked.listUsers.mockClear();
  mocked.listUsers.mockImplementation(async () => [USER_FIXTURE]);
  mocked.fetchUserTopWorkouts.mockClear();
  mocked.fetchUserRecentWorkouts.mockClear();
  mocked.fetchUserPointsLedger.mockClear();
  mocked.fetchLeaderboard.mockClear();
  mocked.grantTickets.mockClear();
  mocked.adjustPoints.mockClear();
  mocked.setSubscriptionTier.mockClear();
  mocked.setUserAdminFlag.mockClear();
  mocked.grantTicketsWithReauth.mockClear();
  mocked.adjustPointsWithReauth.mockClear();
  mocked.setSubscriptionTierWithReauth.mockClear();
  mocked.setUserAdminFlagWithReauth.mockClear();
  mocked.requireRecentAuth.mockClear();
  mocked.requireRecentAuth.mockImplementation(async () => {});
});

async function openUserModal() {
  render(<UsersPage />);
  await waitFor(() => expect(mocked.listUsers).toHaveBeenCalled());
  // Wait for the user row to appear, then click it.
  const aliceCell = await screen.findByText('Alice');
  fireEvent.click(aliceCell.closest('tr')!);
  // The modal lazily loads user details; wait for the loaders to fire so the
  // form fields are stable before the test interacts with them.
  await waitFor(() => expect(mocked.fetchUserTopWorkouts).toHaveBeenCalledWith('u_alice', 5));
}

describe('UsersPage - users tab', () => {
  it('loads and renders the users list', async () => {
    render(<UsersPage />);
    await waitFor(() => expect(mocked.listUsers).toHaveBeenCalled());
    expect(await screen.findByText('Alice')).toBeInTheDocument();
    expect(screen.getByText('alice@example.com')).toBeInTheDocument();
  });

  it('shows an error banner if listUsers throws', async () => {
    mocked.listUsers.mockRejectedValueOnce(new Error('rls denied'));
    render(<UsersPage />);
    expect(await screen.findByText(/rls denied/)).toBeInTheDocument();
  });
});

describe('UsersPage - First 5 reps choice', () => {
  it('shows the movement the member picked', async () => {
    await openUserModal();
    expect(await screen.findByTestId('first-reps-choice')).toHaveTextContent('First 5 reps: Squats');
  });

  it('shows None when they never claimed', async () => {
    mocked.fetchUserFirstReps.mockResolvedValueOnce({ claim: null });
    await openUserModal();
    expect(await screen.findByTestId('first-reps-choice')).toHaveTextContent('First 5 reps: None');
  });

  it('hides the line when the RPC is not available', async () => {
    mocked.fetchUserFirstReps.mockResolvedValueOnce(null);
    await openUserModal();
    await waitFor(() => expect(mocked.fetchUserFirstReps).toHaveBeenCalledWith('u_alice'));
    await waitFor(() => expect(screen.queryByTestId('first-reps-choice')).not.toBeInTheDocument());
  });
});

describe('UsersPage - training styles picks', () => {
  it('shows what the member likes to train and where', async () => {
    await openUserModal();
    expect(await screen.findByTestId('training-styles-picks')).toHaveTextContent(
      'Likes to train: Core and abs, Glutes and legs · trains at Home',
    );
  });

  it('shows Not asked yet for an older account', async () => {
    mocked.fetchUserTrainingStyles.mockResolvedValueOnce({ training_styles: null, locations: null });
    await openUserModal();
    expect(await screen.findByTestId('training-styles-picks')).toHaveTextContent('Likes to train: Not asked yet');
  });

  it('hides the line when the column is not on this database', async () => {
    mocked.fetchUserTrainingStyles.mockResolvedValueOnce(null);
    await openUserModal();
    await waitFor(() => expect(mocked.fetchUserTrainingStyles).toHaveBeenCalledWith('u_alice'));
    await waitFor(() => expect(screen.queryByTestId('training-styles-picks')).not.toBeInTheDocument());
  });
});

describe('UsersPage - training plans', () => {
  it('shows the empty state when the member has no plans', async () => {
    await openUserModal();
    expect(await screen.findByTestId('member-plans-empty')).toHaveTextContent('No training plans yet.');
  });

  it('lists a plan with origin, status and its sessions resolved by slug', async () => {
    mocked.fetchUserPlans.mockResolvedValueOnce([
      {
        id: 'p1', user_id: 'u_alice', name: 'Strength Base', goal: 'build_muscle', experience: 'beginner',
        equipment: 'full_gym', duration_weeks: 8, frequency: 3, split_type: 'full_body', focus_muscles: [],
        neglect_muscles: [], status: 'active', completed_session_count: 4, created_at: '2026-12-01T10:00:00Z',
        activated_at: '2026-12-02T10:00:00Z', archived_at: null, progressive_overload: true, source: 'generator',
        sessions: [{
          id: 's1', plan_id: 'p1', session_index: 0, label: 'Day A', focus_muscles: null, created_at: null,
          items: [{ id: 'i1', plan_session_id: 's1', exercise_id: 'zercher_squat', sets: 3, reps: 8,
            reps_unit: 'reps', rest_seconds: 90, order_index: 0, notes: null, phase: 'main' }],
        }],
      },
      {
        id: 'p2', user_id: 'u_alice', name: 'Old plan', goal: null, experience: null, equipment: null,
        duration_weeks: null, frequency: null, split_type: null, focus_muscles: null, neglect_muscles: null,
        status: 'archived', completed_session_count: 0, created_at: '2026-10-01T10:00:00Z', activated_at: null,
        archived_at: '2026-11-01T10:00:00Z', progressive_overload: null, sessions: [],
      },
    ]);
    await openUserModal();
    const box = await screen.findByTestId('member-plans');
    expect(box).toHaveTextContent('Strength Base');
    expect(box).toHaveTextContent('Generator');
    expect(box).toHaveTextContent('8 weeks x 3 days/week');
    // No source column / NULL reads as Unknown, never a guess.
    expect(box).toHaveTextContent('Unknown');
    fireEvent.click(screen.getByText('Show sessions (1)'));
    expect(await screen.findByText('Zercher Squat')).toBeInTheDocument();
    expect(screen.getByText('3 x 8 · 90s rest')).toBeInTheDocument();
  });
});

describe('UsersPage - leaderboard tab', () => {
  it('switches tabs and loads the leaderboard', async () => {
    render(<UsersPage />);
    await waitFor(() => expect(mocked.listUsers).toHaveBeenCalled());
    fireEvent.click(screen.getByText('Leaderboard'));
    await waitFor(() => expect(mocked.fetchLeaderboard).toHaveBeenCalled());
  });
});

describe('UsersPage - re-auth gate on sensitive actions', () => {
  it('grant tickets goes through grantTicketsWithReauth (re-auth fires)', async () => {
    await openUserModal();
    const ticketAmountInput = screen.getByPlaceholderText('e.g. 5');
    fireEvent.change(ticketAmountInput, { target: { value: '10' } });
    await act(async () => {
      fireEvent.click(screen.getByText('Grant'));
    });
    await waitFor(() => expect(mocked.grantTicketsWithReauth).toHaveBeenCalledTimes(1));
    expect(mocked.grantTicketsWithReauth).toHaveBeenCalledWith('u_alice', 10, undefined);
    expect(mocked.requireRecentAuth).toHaveBeenCalled();
    expect(mocked.grantTickets).toHaveBeenCalledTimes(1);
    // Verify the order of calls: requireRecentAuth before the underlying RPC.
    const reauthOrder = mocked.requireRecentAuth.mock.invocationCallOrder[0];
    const rpcOrder = mocked.grantTickets.mock.invocationCallOrder[0];
    expect(reauthOrder).toBeLessThan(rpcOrder);
  });

  it('adjust points goes through adjustPointsWithReauth (re-auth fires)', async () => {
    await openUserModal();
    const pointsAmountInput = screen.getByPlaceholderText('e.g. 100 or -50');
    fireEvent.change(pointsAmountInput, { target: { value: '50' } });
    await act(async () => {
      fireEvent.click(screen.getByText('Adjust'));
    });
    await waitFor(() => expect(mocked.adjustPointsWithReauth).toHaveBeenCalledTimes(1));
    expect(mocked.adjustPointsWithReauth).toHaveBeenCalledWith('u_alice', 50, undefined);
    expect(mocked.requireRecentAuth).toHaveBeenCalled();
  });

  it('change tier goes through setSubscriptionTierWithReauth (re-auth fires)', async () => {
    await openUserModal();
    // The tier select inside the modal defaults to 'free' for this user; pick
    // 'pro' and commit. The duration control is left alone, so this is the
    // pre-existing indefinite grant: p_expires_at === null.
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Tier'), { target: { value: 'pro' } });
    });
    await act(async () => {
      fireEvent.click(screen.getByText('Apply tier'));
    });
    await waitFor(() => expect(mocked.setSubscriptionTierWithReauth).toHaveBeenCalledTimes(1));
    expect(mocked.setSubscriptionTierWithReauth).toHaveBeenCalledWith('u_alice', 'pro', null);
    expect(mocked.requireRecentAuth).toHaveBeenCalled();
  });

  it('toggle admin goes through setUserAdminFlagWithReauth (re-auth fires)', async () => {
    await openUserModal();
    await act(async () => {
      fireEvent.click(screen.getByText('Grant admin'));
    });
    await waitFor(() => expect(mocked.setUserAdminFlagWithReauth).toHaveBeenCalledTimes(1));
    expect(mocked.setUserAdminFlagWithReauth).toHaveBeenCalledWith('u_alice', true);
    expect(mocked.requireRecentAuth).toHaveBeenCalled();
  });

  it('rejects the action and surfaces an error if the operator cancels re-auth', async () => {
    mocked.requireRecentAuth.mockRejectedValueOnce(new Error('Re-authentication cancelled.'));
    await openUserModal();
    const ticketAmountInput = screen.getByPlaceholderText('e.g. 5');
    fireEvent.change(ticketAmountInput, { target: { value: '10' } });
    await act(async () => {
      fireEvent.click(screen.getByText('Grant'));
    });
    await waitFor(() => expect(mocked.grantTicketsWithReauth).toHaveBeenCalled());
    // The underlying RPC must NOT have run.
    expect(mocked.grantTickets).not.toHaveBeenCalled();
    // The page surfaces the error message.
    expect(await screen.findByText(/Re-authentication cancelled/)).toBeInTheDocument();
  });
});

/**
 * Time-limited Premium grants.
 *
 * The RPC has always accepted `p_expires_at`; the UI always sent null, so every
 * comped account was indefinite and had to be revoked by hand. These tests pin
 * the three things that make the new duration control trustworthy: the default
 * still means "forever", a preset sends a real ISO instant, and giving someone
 * another month on top of a live grant adds to it instead of resetting it.
 *
 * Dates are constructed locally on both sides — the grant maths preserves local
 * wall-clock time, so hard-coded UTC literals would only pass in one timezone.
 */
describe('UsersPage - time-limited tier grants', () => {
  /** 21 Sep 2026, 12:00 local. */
  const NOW = new Date(2026, 8, 21, 12, 0, 0, 0);

  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  async function openModalFor(user: Record<string, unknown>) {
    mocked.listUsers.mockImplementation(async () => [user]);
    await openUserModal();
  }

  /**
   * The expiry the last grant sent, as epoch ms.
   *
   * Windows measured "from now" are asserted with a tolerance: the fake clock
   * runs with `shouldAdvanceTime`, so the real milliseconds spent inside the
   * awaited interactions land in the result. A window EXTENDED from a stored
   * expiry is deterministic and is asserted exactly.
   */
  function lastGrantExpiryMs(): number {
    const call = mocked.setSubscriptionTierWithReauth.mock.calls.at(-1)!;
    return new Date(call[2] as string).getTime();
  }

  it('defaults the duration control to Indefinite', async () => {
    await openUserModal();
    expect((screen.getByLabelText('Duration') as HTMLSelectElement).value).toBe('indefinite');
  });

  it('previews and sends a null expiry when the duration is left alone', async () => {
    await openUserModal();
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Tier'), { target: { value: 'pro' } });
    });
    expect(screen.getByText('Pro, no expiry')).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByText('Apply tier'));
    });
    await waitFor(() => expect(mocked.setSubscriptionTierWithReauth).toHaveBeenCalledTimes(1));
    expect(mocked.setSubscriptionTierWithReauth).toHaveBeenCalledWith('u_alice', 'pro', null);
  });

  it('sends the right ISO instant for a 1 month preset on a user with no subscription', async () => {
    await openUserModal();
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Tier'), { target: { value: 'pro' } });
    });
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Duration'), { target: { value: '1m' } });
    });
    const expected = new Date(2026, 9, 21, 12, 0, 0, 0).getTime();
    expect(screen.getByText(/^Pro until /)).toBeInTheDocument();
    expect(screen.getByText(/New window, counted from today/)).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByText('Apply tier'));
    });
    await waitFor(() => expect(mocked.setSubscriptionTierWithReauth).toHaveBeenCalledTimes(1));
    expect(mocked.setSubscriptionTierWithReauth).toHaveBeenCalledWith('u_alice', 'pro', expect.any(String));
    expect(lastGrantExpiryMs()).toBeCloseTo(expected, -4); // within ~10s of one month out
  });

  it('EXTENDS from an existing future expiry rather than restarting the clock', async () => {
    const existing = new Date(2026, 9, 15, 9, 30, 0, 0); // 15 Oct 2026
    await openModalFor({
      ...USER_FIXTURE,
      tier: 'pro',
      subscription_status: 'active',
      subscription_expires_at: existing.toISOString(),
    });
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Duration'), { target: { value: '1m' } });
    });
    expect(screen.getByText(/Extends the current grant/)).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByText('Apply tier'));
    });
    await waitFor(() => expect(mocked.setSubscriptionTierWithReauth).toHaveBeenCalledTimes(1));
    expect(mocked.setSubscriptionTierWithReauth).toHaveBeenCalledWith(
      'u_alice',
      'pro',
      new Date(2026, 10, 15, 9, 30, 0, 0).toISOString(),
    );
  });

  it('REPLACES (starts from today) when the existing grant has lapsed', async () => {
    await openModalFor({
      ...USER_FIXTURE,
      tier: 'pro',
      subscription_status: 'active',
      subscription_expires_at: new Date(2026, 7, 1, 9, 0, 0, 0).toISOString(), // 1 Aug, past
    });
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Duration'), { target: { value: '1m' } });
    });
    await act(async () => {
      fireEvent.click(screen.getByText('Apply tier'));
    });
    await waitFor(() => expect(mocked.setSubscriptionTierWithReauth).toHaveBeenCalledTimes(1));
    // Not extended from the lapsed 1 Aug expiry — a fresh month from today.
    expect(lastGrantExpiryMs()).toBeCloseTo(new Date(2026, 9, 21, 12, 0, 0, 0).getTime(), -4);
  });

  it('warns that a duration replaces an open-ended grant', async () => {
    await openModalFor({
      ...USER_FIXTURE,
      tier: 'pro',
      subscription_status: 'active',
      subscription_expires_at: null,
    });
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Duration'), { target: { value: '3m' } });
    });
    expect(screen.getByText(/REPLACES that open-ended grant/)).toBeInTheDocument();
  });

  it('blocks Apply until a custom date is filled in', async () => {
    await openUserModal();
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Tier'), { target: { value: 'pro' } });
    });
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Duration'), { target: { value: 'custom' } });
    });
    expect(screen.getByText('Apply tier')).toBeDisabled();
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Ends on'), { target: { value: '2026-11-22' } });
    });
    expect(screen.getByText('Apply tier')).not.toBeDisabled();
    await act(async () => {
      fireEvent.click(screen.getByText('Apply tier'));
    });
    await waitFor(() => expect(mocked.setSubscriptionTierWithReauth).toHaveBeenCalledTimes(1));
    expect(mocked.setSubscriptionTierWithReauth).toHaveBeenCalledWith(
      'u_alice',
      'pro',
      new Date(2026, 10, 22, 23, 59, 59, 999).toISOString(),
    );
  });

  it('never attaches an expiry to a free downgrade', async () => {
    await openModalFor({
      ...USER_FIXTURE,
      tier: 'pro',
      subscription_status: 'active',
      subscription_expires_at: new Date(2026, 9, 15, 9, 30, 0, 0).toISOString(),
    });
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Duration'), { target: { value: '6m' } });
    });
    await act(async () => {
      fireEvent.change(screen.getByLabelText('Tier'), { target: { value: 'free' } });
    });
    expect(screen.getByText('Free, paid access removed')).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByText('Apply tier'));
    });
    await waitFor(() => expect(mocked.setSubscriptionTierWithReauth).toHaveBeenCalledTimes(1));
    expect(mocked.setSubscriptionTierWithReauth).toHaveBeenCalledWith('u_alice', 'free', null);
  });
});

describe('UsersPage - cash challenge access', () => {
  const OFF = { allowed: false, reason: null, created_at: null, can_enter: false };
  const ON = { allowed: true, reason: 'Giveaway winner', created_at: '2026-12-17T18:00:00Z', can_enter: true };

  beforeEach(() => {
    mocked.setCashChallengeAccess_unsafe.mockClear();
    mocked.fetchCashChallengeAccess.mockReset();
    mocked.fetchCashChallengeAccess.mockResolvedValue(OFF);
  });

  it('needs a reason, goes through re-auth, then shows the new state', async () => {
    mocked.fetchCashChallengeAccess.mockResolvedValueOnce(OFF).mockResolvedValue(ON);
    await openUserModal();
    const button = await screen.findByRole('button', { name: 'Allow cash challenges' });
    expect(button).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Why (required)'), { target: { value: ' Giveaway winner ' } });
    expect(button).toBeEnabled();
    fireEvent.click(button);
    await waitFor(() =>
      expect(mocked.setCashChallengeAccess_unsafe).toHaveBeenCalledWith('u_alice', true, 'Giveaway winner'));
    expect(mocked.requireRecentAuth).toHaveBeenCalled();
    expect(await screen.findByRole('button', { name: 'Remove access' })).toBeInTheDocument();
  });

  it('removes access', async () => {
    mocked.fetchCashChallengeAccess.mockResolvedValue(ON);
    await openUserModal();
    fireEvent.click(await screen.findByRole('button', { name: 'Remove access' }));
    await waitFor(() =>
      expect(mocked.setCashChallengeAccess_unsafe).toHaveBeenCalledWith('u_alice', false, undefined));
  });

  it('warns when the exception has no effect without an active membership', async () => {
    mocked.fetchCashChallengeAccess.mockResolvedValue({ ...ON, can_enter: false });
    await openUserModal();
    expect(await screen.findByText(/No effect right now/)).toBeInTheDocument();
  });

  it('offers no button for members who pay themselves', async () => {
    mocked.fetchCashChallengeAccess.mockResolvedValue({ ...OFF, can_enter: true });
    await openUserModal();
    expect(await screen.findByText(/They pay for their membership/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Allow cash challenges' })).toBeNull();
  });
});
