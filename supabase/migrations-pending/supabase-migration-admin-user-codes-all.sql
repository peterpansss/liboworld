-- ─────────────────────────────────────────────────────────────────────────────
-- Migration: admin "Code used in app" shows every code + the points boost
-- (26 Dec 2026)
--
-- Why: the admin member modal said "Code used: None" for members whose ledger
-- showed a boosted multiplier (e.g. x3). admin_user_codes only read ONE row:
-- referral_conversions where the member is the referee. That misses:
--   1. creator codes redeemed as a SECOND code (apply_referral_code writes
--      them to creator_code_unlocks only, since 18 Dec 2026);
--   2. the boost a member gets when someone else uses THEIR code
--      (apply_referral_code boosts both sides, but the conversion row has the
--      member as referrer, not referee);
--   3. the signup welcome boost (on_auth_user_created_founding_boost, 2x for 14
--      days, no code at all; the trigger is a no-op since the 14-day starter
--      Premium, but running windows expire on their own). Trial Premium 2x +
--      this 2x boost = x3 in the ledger (award_points adds them: tier + boost - 1).
--
-- This migration rebuilds admin_user_codes from the LIVE definition (identical
-- on staging and production on 26 Dec 2026, md5 checked). The three existing
-- keys (referral, gift, store_offer) are unchanged, so the current admin build
-- keeps working. New keys:
--   codes_used  : every in-app code the member redeemed, oldest first, with
--                 type, offer kind, who owns it, date, and how (redeemed /
--                 unlock_only).
--   shared_code : the member's own code and how many members used it.
--   boost       : the points boost on subscriptions (multiplier, expiry,
--                 active) and where it most likely came from:
--                 'code' (a code they used), 'shared_code' (someone used their
--                 code), 'signup' (welcome boost), or 'unknown'.
--
-- Read-only, admin-only, idempotent (CREATE OR REPLACE). Safe to re-run.
-- Lives in libo-landing for review with the admin PR; copy to
-- libo-app-v2/supabase-migration-admin-user-codes-all.sql to follow the
-- migration convention. Apply with `supabase db query --linked -f <file>`,
-- staging first, print the target in the same command.
-- ─────────────────────────────────────────────────────────────────────────────

BEGIN;

CREATE OR REPLACE FUNCTION public.admin_user_codes(p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_referral jsonb;
  v_grant    jsonb;
  v_offer    jsonb;
  v_codes    jsonb;
  v_shared   jsonb;
  v_boost    jsonb;
  v_mult     real;
  v_expires  timestamptz;
  v_signup   timestamptz;
  v_source   text;
  v_src_code text;
BEGIN
  IF NOT is_admin() THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  SELECT jsonb_build_object(
           'code',          rc.code,
           'code_type',     c.code_type,
           'offer_kind',    c.offer_kind,
           'referrer_name', p.name,
           'converted_at',  rc.converted_at)
    INTO v_referral
    FROM referral_conversions rc
    LEFT JOIN referral_codes c ON c.code = rc.code
    LEFT JOIN profiles p       ON p.id = rc.referrer_user_id
   WHERE rc.referee_user_id = p_user_id;

  SELECT jsonb_build_object(
           'code',       g.code,
           'tier',       g.tier,
           'days',       g.days,
           'status',     g.status,
           'expires_at', g.expires_at)
    INTO v_grant
    FROM creator_premium_grants g
   WHERE g.user_id = p_user_id;

  -- Latest purchase event that carried a store offer code.
  SELECT jsonb_build_object(
           'code',        e.offer_code,
           'product_id',  e.product_id,
           'period_type', e.period_type,
           'store',       e.store,
           'event_at',    e.event_at)
    INTO v_offer
    FROM revenuecat_processed_events e
   WHERE e.user_id = p_user_id
     AND e.offer_code IS NOT NULL
   ORDER BY e.event_at DESC NULLS LAST
   LIMIT 1;

  -- Every in-app code the member used: the one conversion (points, boost,
  -- referrer bonus) plus any unlock-only creator codes after it.
  SELECT COALESCE(jsonb_agg(x.j ORDER BY x.used_at), '[]'::jsonb)
    INTO v_codes
    FROM (
      SELECT rc.converted_at AS used_at,
             jsonb_build_object(
               'code',          rc.code,
               'code_type',     c.code_type,
               'offer_kind',    c.offer_kind,
               'referrer_name', p.name,
               'used_at',       rc.converted_at,
               'how',           'redeemed',
               'boost_multiplier', rc.boost_multiplier_applied,
               'boost_days',       rc.boost_days_applied) AS j
        FROM referral_conversions rc
        LEFT JOIN referral_codes c ON c.code = rc.code
        LEFT JOIN profiles p       ON p.id = rc.referrer_user_id
       WHERE rc.referee_user_id = p_user_id
      UNION ALL
      SELECT u.unlocked_at,
             jsonb_build_object(
               'code',          u.code,
               'code_type',     c.code_type,
               'offer_kind',    c.offer_kind,
               'referrer_name', NULL,
               'used_at',       u.unlocked_at,
               'how',           'unlock_only',
               'boost_multiplier', NULL,
               'boost_days',       NULL)
        FROM creator_code_unlocks u
        LEFT JOIN referral_codes c ON lower(c.code) = lower(u.code)
       WHERE u.user_id = p_user_id
    ) x;

  -- The member's own code (member codes only) and how often it was used.
  SELECT jsonb_build_object(
           'code', c.code,
           'uses', (SELECT count(*) FROM referral_conversions rc
                     WHERE rc.referrer_user_id = p_user_id))
    INTO v_shared
    FROM referral_codes c
   WHERE c.owner_user_id = p_user_id
   ORDER BY c.created_at
   LIMIT 1;

  -- Points boost. award_points applies it while expires_at is in the future.
  SELECT s.referral_boost_multiplier, s.referral_boost_expires_at
    INTO v_mult, v_expires
    FROM subscriptions s
   WHERE s.user_id = p_user_id
   LIMIT 1;

  IF v_mult IS NOT NULL AND v_mult > 1.0 AND v_expires IS NOT NULL THEN
    -- Which grant set this expiry? Each writes NOW() + N days, so the
    -- matching one lands within minutes of the stored expiry. A later code
    -- can only push the expiry out (GREATEST), so the latest match wins.
    SELECT 'code', rc.code
      INTO v_source, v_src_code
      FROM referral_conversions rc
     WHERE rc.referee_user_id = p_user_id
       AND rc.boost_days_applied > 0
       AND abs(extract(epoch FROM (rc.converted_at
             + rc.boost_days_applied * interval '1 day') - v_expires)) < 600
     ORDER BY rc.converted_at DESC
     LIMIT 1;

    IF v_source IS NULL THEN
      SELECT 'shared_code', rc.code
        INTO v_source, v_src_code
        FROM referral_conversions rc
       WHERE rc.referrer_user_id = p_user_id
         AND rc.boost_days_applied > 0
         AND abs(extract(epoch FROM (rc.converted_at
               + rc.boost_days_applied * interval '1 day') - v_expires)) < 600
       ORDER BY rc.converted_at DESC
       LIMIT 1;
    END IF;

    IF v_source IS NULL THEN
      SELECT u.created_at INTO v_signup FROM auth.users u WHERE u.id = p_user_id;
      IF v_signup IS NOT NULL
         AND abs(extract(epoch FROM (v_signup + interval '14 days') - v_expires)) < 600 THEN
        v_source := 'signup';
      END IF;
    END IF;

    v_boost := jsonb_build_object(
      'multiplier', v_mult,
      'expires_at', v_expires,
      'active',     v_expires > now(),
      'source',     COALESCE(v_source, 'unknown'),
      'source_code', v_src_code);
  END IF;

  RETURN jsonb_build_object(
    'referral',    v_referral,
    'gift',        v_grant,
    'store_offer', v_offer,
    'codes_used',  v_codes,
    'shared_code', v_shared,
    'boost',       v_boost);
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_user_codes(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_user_codes(uuid) TO authenticated;

COMMIT;
