-- ─────────────────────────────────────────────────────────────────────────────
-- Migration: admin summary of "What do you like to train?" (26 Dec 2026)
--
-- Adds one read-only admin RPC for the admin panel (liboworld.com/admin,
-- Dashboard "Training styles" card):
--
--   admin_training_styles_summary(p_days int DEFAULT NULL) RETURNS jsonb
--
--   p_days NULL = all time, otherwise only profiles created in the last
--   p_days days. Aggregates only: no ids, names or emails leave the function.
--
--   {
--     "days": 30 | null,
--     "new_members": 120,        -- profiles in the window (asked or not)
--     "answered": 80,            -- training_styles IS NOT NULL
--     "show_everything": 12,     -- training_styles = '{}' ("Show me everything")
--     "by_style": { "strength": 30, "core": 22, ... },   -- members per style id
--     "by_location": { "gym_only": 40, "home_only": 20, "both": 15,
--                      "other": 3, "unknown": 2 },        -- among "answered"
--     "top_combos": [ { "styles": ["core","glutes_legs"], "count": 9 }, ... ]
--   }
--
--   by_location reads profiles.locations (falls back to the older single
--   profiles.location when the list is empty). "other" = only Outdoors /
--   Anywhere, "unknown" = nothing recorded.
--   top_combos: the 10 most common style sets (sorted, de-duplicated),
--   "Show me everything" left out (it has its own count).
--
-- Needs profiles.training_styles text[] (added by the app's own training
-- styles migration, apply that first). No existing
-- function is changed. The per-member picks in the user detail are read
-- straight from profiles under the existing "Admins can view all profiles"
-- policy, so no other RPC changes.
--
-- Copy to libo-app-v2/ to follow the migration convention. Apply with
-- `supabase db query --linked -f <file>`, staging first, printing the target
-- in the same command.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.admin_training_styles_summary(p_days integer DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_result jsonb;
BEGIN
  IF auth.role() <> 'service_role' AND NOT COALESCE(is_admin(), FALSE) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = 'P0001';
  END IF;

  IF p_days IS NOT NULL AND p_days < 1 THEN
    RAISE EXCEPTION 'p_days must be at least 1' USING ERRCODE = '22023';
  END IF;

  WITH windowed AS (
    SELECT p.training_styles, p.locations, p.location
    FROM profiles p
    WHERE p_days IS NULL
       OR p.created_at >= now() - make_interval(days => p_days)
  ),
  answered AS (
    SELECT
      ARRAY(
        SELECT DISTINCT s FROM unnest(w.training_styles) AS s
        WHERE s IS NOT NULL AND s <> ''
        ORDER BY s
      ) AS styles,
      ARRAY(
        SELECT lower(l) FROM unnest(
          CASE WHEN COALESCE(cardinality(w.locations), 0) > 0 THEN w.locations
               WHEN NULLIF(w.location, '') IS NOT NULL THEN ARRAY[w.location]
               ELSE ARRAY[]::text[] END
        ) AS l
      ) AS locs
    FROM windowed w
    WHERE w.training_styles IS NOT NULL
  ),
  located AS (
    SELECT
      a.styles,
      'gym'  = ANY(a.locs) AS gym,
      'home' = ANY(a.locs) AS home,
      cardinality(a.locs) > 0 AS any_loc
    FROM answered a
  ),
  combos AS (
    SELECT styles, COUNT(*)::int AS n
    FROM answered
    WHERE cardinality(styles) > 0
    GROUP BY styles
    ORDER BY n DESC, array_to_string(styles, ',')
    LIMIT 10
  )
  SELECT jsonb_build_object(
    'days', p_days,
    'new_members', (SELECT COUNT(*)::int FROM windowed),
    'answered', (SELECT COUNT(*)::int FROM answered),
    'show_everything', (SELECT COUNT(*)::int FROM answered WHERE cardinality(styles) = 0),
    'by_style', COALESCE((
      SELECT jsonb_object_agg(s, n)
      FROM (
        SELECT s, COUNT(*)::int AS n
        FROM answered, unnest(answered.styles) AS s
        GROUP BY s
      ) x
    ), '{}'::jsonb),
    'by_location', jsonb_build_object(
      'gym_only',  (SELECT COUNT(*)::int FROM located WHERE gym AND NOT home),
      'home_only', (SELECT COUNT(*)::int FROM located WHERE home AND NOT gym),
      'both',      (SELECT COUNT(*)::int FROM located WHERE gym AND home),
      'other',     (SELECT COUNT(*)::int FROM located WHERE any_loc AND NOT gym AND NOT home),
      'unknown',   (SELECT COUNT(*)::int FROM located WHERE NOT any_loc)
    ),
    'top_combos', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('styles', to_jsonb(c.styles), 'count', c.n)
                       ORDER BY c.n DESC, array_to_string(c.styles, ','))
      FROM combos c
    ), '[]'::jsonb)
  )
  INTO v_result;

  RETURN v_result;
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_training_styles_summary(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_training_styles_summary(integer) TO authenticated, service_role;
