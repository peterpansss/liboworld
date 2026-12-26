-- ─────────────────────────────────────────────────────────────────────────────
-- Migration: admin RPCs learn every app language (26 Dec 2026)
--
-- The name_<lang> / setup_notes_<lang> columns for zh, ru, it, nl, pl, tr, id,
-- ja, ko, hi and ar already exist (supabase-migration-<lang>-translations.sql),
-- but admin_create/update_exercise and admin_create/update_workout only knew
-- de/es/fr/pt. The admin panel now shows all 15 languages, so these RPCs must
-- accept the new keys or an admin edit would look saved and do nothing.
--
-- Rebuilt from the live definitions (identical on staging and production on
-- 26 Dec 2026, md5 checked). Only additions: one line per new key. Existing
-- keys keep their exact behaviour (setup_notes_de..pt are NOT nullif'd, as
-- before). New keys: '' is stored as NULL so the app falls back to English.
--
-- Patch-by-key-presence is unchanged: a save that omits a key leaves it alone.
--
-- Lives in libo-landing for review with the admin PR; copy to
-- libo-app-v2/supabase-migration-admin-all-languages.sql to follow the
-- migration convention. Apply with `supabase db query --linked -f <file>`,
-- staging first, print the target in the same command.
-- ─────────────────────────────────────────────────────────────────────────────

BEGIN;
CREATE OR REPLACE FUNCTION public.admin_create_exercise(p_row jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_id   TEXT;
  v_slug TEXT;
  v_row  exercises%ROWTYPE;
BEGIN
  IF NOT is_admin() THEN
    RETURN jsonb_build_object('ok', false, 'error', 'forbidden');
  END IF;

  v_slug := COALESCE(NULLIF(p_row->>'slug',''), slugify(p_row->>'name'));
  v_id   := COALESCE(NULLIF(p_row->>'id',''), v_slug);

  IF v_slug IS NULL OR v_slug = '' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'missing_name_or_slug');
  END IF;

  INSERT INTO exercises (
    id, slug, name, name_de, name_es, name_fr, name_pt,
    name_zh, name_ru, name_it, name_nl, name_pl, name_tr, name_id, name_ja, name_ko, name_hi, name_ar,
    cat, primary_cat, subcat, environment, body_focus,
    equipment, machine_required, diff, variation, emoji, setup_notes,
    setup_notes_de, setup_notes_es, setup_notes_fr, setup_notes_pt,
    setup_notes_zh, setup_notes_ru, setup_notes_it, setup_notes_nl, setup_notes_pl, setup_notes_tr, setup_notes_id, setup_notes_ja, setup_notes_ko, setup_notes_hi, setup_notes_ar,
    parent_id, parent_name, video_url, thumbnail_url, voiceover_url,
    status, origin, created_by, updated_by
  ) VALUES (
    v_id,
    v_slug,
    COALESCE(p_row->>'name', ''),
    NULLIF(p_row->>'name_de', ''),
    NULLIF(p_row->>'name_es', ''),
    NULLIF(p_row->>'name_fr', ''),
    NULLIF(p_row->>'name_pt', ''),
    NULLIF(p_row->>'name_zh', ''),
    NULLIF(p_row->>'name_ru', ''),
    NULLIF(p_row->>'name_it', ''),
    NULLIF(p_row->>'name_nl', ''),
    NULLIF(p_row->>'name_pl', ''),
    NULLIF(p_row->>'name_tr', ''),
    NULLIF(p_row->>'name_id', ''),
    NULLIF(p_row->>'name_ja', ''),
    NULLIF(p_row->>'name_ko', ''),
    NULLIF(p_row->>'name_hi', ''),
    NULLIF(p_row->>'name_ar', ''),
    p_row->>'cat',
    p_row->>'primary_cat',
    p_row->>'subcat',
    p_row->>'environment',
    p_row->>'body_focus',
    p_row->>'equipment',
    COALESCE((p_row->>'machine_required')::BOOLEAN, FALSE),
    p_row->>'diff',
    COALESCE(p_row->>'variation', ''),
    COALESCE(p_row->>'emoji', ''),
    COALESCE(p_row->>'setup_notes', ''),
    p_row->>'setup_notes_de',
    p_row->>'setup_notes_es',
    p_row->>'setup_notes_fr',
    p_row->>'setup_notes_pt',
    NULLIF(p_row->>'setup_notes_zh', ''),
    NULLIF(p_row->>'setup_notes_ru', ''),
    NULLIF(p_row->>'setup_notes_it', ''),
    NULLIF(p_row->>'setup_notes_nl', ''),
    NULLIF(p_row->>'setup_notes_pl', ''),
    NULLIF(p_row->>'setup_notes_tr', ''),
    NULLIF(p_row->>'setup_notes_id', ''),
    NULLIF(p_row->>'setup_notes_ja', ''),
    NULLIF(p_row->>'setup_notes_ko', ''),
    NULLIF(p_row->>'setup_notes_hi', ''),
    NULLIF(p_row->>'setup_notes_ar', ''),
    COALESCE(p_row->>'parent_id', ''),
    COALESCE(p_row->>'parent_name', ''),
    p_row->>'video_url',
    p_row->>'thumbnail_url',
    p_row->>'voiceover_url',
    COALESCE(NULLIF(p_row->>'status',''), 'published'),
    'admin',
    auth.uid(),
    auth.uid()
  )
  RETURNING * INTO v_row;

  RETURN jsonb_build_object('ok', true, 'row', to_jsonb(v_row));
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_update_exercise(p_id text, p_patch jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_row exercises%ROWTYPE;
BEGIN
  IF NOT is_admin() THEN
    RETURN jsonb_build_object('ok', false, 'error', 'forbidden');
  END IF;

  UPDATE exercises SET
    slug             = CASE WHEN p_patch ? 'slug'             THEN p_patch->>'slug'             ELSE slug END,
    name             = CASE WHEN p_patch ? 'name'             THEN p_patch->>'name'             ELSE name END,
    name_de          = CASE WHEN p_patch ? 'name_de'          THEN NULLIF(p_patch->>'name_de','') ELSE name_de END,
    name_es          = CASE WHEN p_patch ? 'name_es'          THEN NULLIF(p_patch->>'name_es','') ELSE name_es END,
    name_fr          = CASE WHEN p_patch ? 'name_fr'          THEN NULLIF(p_patch->>'name_fr','') ELSE name_fr END,
    name_pt          = CASE WHEN p_patch ? 'name_pt'          THEN NULLIF(p_patch->>'name_pt','') ELSE name_pt END,
    name_zh          = CASE WHEN p_patch ? 'name_zh' THEN NULLIF(p_patch->>'name_zh','') ELSE name_zh END,
    name_ru          = CASE WHEN p_patch ? 'name_ru' THEN NULLIF(p_patch->>'name_ru','') ELSE name_ru END,
    name_it          = CASE WHEN p_patch ? 'name_it' THEN NULLIF(p_patch->>'name_it','') ELSE name_it END,
    name_nl          = CASE WHEN p_patch ? 'name_nl' THEN NULLIF(p_patch->>'name_nl','') ELSE name_nl END,
    name_pl          = CASE WHEN p_patch ? 'name_pl' THEN NULLIF(p_patch->>'name_pl','') ELSE name_pl END,
    name_tr          = CASE WHEN p_patch ? 'name_tr' THEN NULLIF(p_patch->>'name_tr','') ELSE name_tr END,
    name_id          = CASE WHEN p_patch ? 'name_id' THEN NULLIF(p_patch->>'name_id','') ELSE name_id END,
    name_ja          = CASE WHEN p_patch ? 'name_ja' THEN NULLIF(p_patch->>'name_ja','') ELSE name_ja END,
    name_ko          = CASE WHEN p_patch ? 'name_ko' THEN NULLIF(p_patch->>'name_ko','') ELSE name_ko END,
    name_hi          = CASE WHEN p_patch ? 'name_hi' THEN NULLIF(p_patch->>'name_hi','') ELSE name_hi END,
    name_ar          = CASE WHEN p_patch ? 'name_ar' THEN NULLIF(p_patch->>'name_ar','') ELSE name_ar END,
    cat              = CASE WHEN p_patch ? 'cat'              THEN p_patch->>'cat'              ELSE cat END,
    primary_cat      = CASE WHEN p_patch ? 'primary_cat'      THEN p_patch->>'primary_cat'      ELSE primary_cat END,
    subcat           = CASE WHEN p_patch ? 'subcat'           THEN p_patch->>'subcat'           ELSE subcat END,
    environment      = CASE WHEN p_patch ? 'environment'      THEN p_patch->>'environment'      ELSE environment END,
    body_focus       = CASE WHEN p_patch ? 'body_focus'       THEN p_patch->>'body_focus'       ELSE body_focus END,
    equipment        = CASE WHEN p_patch ? 'equipment'        THEN p_patch->>'equipment'        ELSE equipment END,
    machine_required = CASE WHEN p_patch ? 'machine_required' THEN (p_patch->>'machine_required')::BOOLEAN ELSE machine_required END,
    diff             = CASE WHEN p_patch ? 'diff'             THEN p_patch->>'diff'             ELSE diff END,
    variation        = CASE WHEN p_patch ? 'variation'        THEN p_patch->>'variation'        ELSE variation END,
    emoji            = CASE WHEN p_patch ? 'emoji'            THEN p_patch->>'emoji'            ELSE emoji END,
    setup_notes      = CASE WHEN p_patch ? 'setup_notes'      THEN p_patch->>'setup_notes'      ELSE setup_notes END,
    setup_notes_de   = CASE WHEN p_patch ? 'setup_notes_de'   THEN p_patch->>'setup_notes_de'   ELSE setup_notes_de END,
    setup_notes_es   = CASE WHEN p_patch ? 'setup_notes_es'   THEN p_patch->>'setup_notes_es'   ELSE setup_notes_es END,
    setup_notes_fr   = CASE WHEN p_patch ? 'setup_notes_fr'   THEN p_patch->>'setup_notes_fr'   ELSE setup_notes_fr END,
    setup_notes_pt   = CASE WHEN p_patch ? 'setup_notes_pt'   THEN p_patch->>'setup_notes_pt'   ELSE setup_notes_pt END,
    setup_notes_zh   = CASE WHEN p_patch ? 'setup_notes_zh' THEN NULLIF(p_patch->>'setup_notes_zh','') ELSE setup_notes_zh END,
    setup_notes_ru   = CASE WHEN p_patch ? 'setup_notes_ru' THEN NULLIF(p_patch->>'setup_notes_ru','') ELSE setup_notes_ru END,
    setup_notes_it   = CASE WHEN p_patch ? 'setup_notes_it' THEN NULLIF(p_patch->>'setup_notes_it','') ELSE setup_notes_it END,
    setup_notes_nl   = CASE WHEN p_patch ? 'setup_notes_nl' THEN NULLIF(p_patch->>'setup_notes_nl','') ELSE setup_notes_nl END,
    setup_notes_pl   = CASE WHEN p_patch ? 'setup_notes_pl' THEN NULLIF(p_patch->>'setup_notes_pl','') ELSE setup_notes_pl END,
    setup_notes_tr   = CASE WHEN p_patch ? 'setup_notes_tr' THEN NULLIF(p_patch->>'setup_notes_tr','') ELSE setup_notes_tr END,
    setup_notes_id   = CASE WHEN p_patch ? 'setup_notes_id' THEN NULLIF(p_patch->>'setup_notes_id','') ELSE setup_notes_id END,
    setup_notes_ja   = CASE WHEN p_patch ? 'setup_notes_ja' THEN NULLIF(p_patch->>'setup_notes_ja','') ELSE setup_notes_ja END,
    setup_notes_ko   = CASE WHEN p_patch ? 'setup_notes_ko' THEN NULLIF(p_patch->>'setup_notes_ko','') ELSE setup_notes_ko END,
    setup_notes_hi   = CASE WHEN p_patch ? 'setup_notes_hi' THEN NULLIF(p_patch->>'setup_notes_hi','') ELSE setup_notes_hi END,
    setup_notes_ar   = CASE WHEN p_patch ? 'setup_notes_ar' THEN NULLIF(p_patch->>'setup_notes_ar','') ELSE setup_notes_ar END,
    parent_id        = CASE WHEN p_patch ? 'parent_id'        THEN p_patch->>'parent_id'        ELSE parent_id END,
    parent_name      = CASE WHEN p_patch ? 'parent_name'      THEN p_patch->>'parent_name'      ELSE parent_name END,
    video_url        = CASE WHEN p_patch ? 'video_url'        THEN p_patch->>'video_url'        ELSE video_url END,
    thumbnail_url    = CASE WHEN p_patch ? 'thumbnail_url'    THEN p_patch->>'thumbnail_url'    ELSE thumbnail_url END,
    voiceover_url    = CASE WHEN p_patch ? 'voiceover_url'    THEN p_patch->>'voiceover_url'    ELSE voiceover_url END,
    status           = CASE WHEN p_patch ? 'status'           THEN p_patch->>'status'           ELSE status END,
    updated_by       = auth.uid()
  WHERE id = p_id
  RETURNING * INTO v_row;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'not_found');
  END IF;

  RETURN jsonb_build_object('ok', true, 'row', to_jsonb(v_row));
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_create_workout(p_row jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_id   TEXT;
  v_slug TEXT;
  v_row  workouts%ROWTYPE;
BEGIN
  IF NOT is_admin() THEN
    RETURN jsonb_build_object('ok', false, 'error', 'forbidden');
  END IF;

  v_slug := COALESCE(NULLIF(p_row->>'slug',''), slugify(p_row->>'name'));
  v_id   := COALESCE(NULLIF(p_row->>'id',''), v_slug);

  IF v_slug IS NULL OR v_slug = '' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'missing_name_or_slug');
  END IF;

  INSERT INTO workouts (
    id, slug, name, name_de, name_es, name_fr, name_pt,
    name_zh, name_ru, name_it, name_nl, name_pl, name_tr, name_id, name_ja, name_ko, name_hi, name_ar,
    cat, subcat, dur, diff, emoji,
    warmup, main, cooldown,
    status, free_tier, origin, created_by, updated_by
  ) VALUES (
    v_id,
    v_slug,
    COALESCE(p_row->>'name', ''),
    NULLIF(p_row->>'name_de', ''),
    NULLIF(p_row->>'name_es', ''),
    NULLIF(p_row->>'name_fr', ''),
    NULLIF(p_row->>'name_pt', ''),
    NULLIF(p_row->>'name_zh', ''),
    NULLIF(p_row->>'name_ru', ''),
    NULLIF(p_row->>'name_it', ''),
    NULLIF(p_row->>'name_nl', ''),
    NULLIF(p_row->>'name_pl', ''),
    NULLIF(p_row->>'name_tr', ''),
    NULLIF(p_row->>'name_id', ''),
    NULLIF(p_row->>'name_ja', ''),
    NULLIF(p_row->>'name_ko', ''),
    NULLIF(p_row->>'name_hi', ''),
    NULLIF(p_row->>'name_ar', ''),
    p_row->>'cat',
    p_row->>'subcat',
    NULLIF(p_row->>'dur','')::INTEGER,
    p_row->>'diff',
    COALESCE(p_row->>'emoji', ''),
    COALESCE(p_row->'warmup',   '[]'::JSONB),
    COALESCE(p_row->'main',     '[]'::JSONB),
    COALESCE(p_row->'cooldown', '[]'::JSONB),
    COALESCE(NULLIF(p_row->>'status',''), 'published'),
    COALESCE((p_row->>'free_tier')::BOOLEAN, false),
    'admin',
    auth.uid(),
    auth.uid()
  )
  RETURNING * INTO v_row;

  RETURN jsonb_build_object('ok', true, 'row', to_jsonb(v_row));
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_update_workout(p_id text, p_patch jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_row workouts%ROWTYPE;
BEGIN
  IF NOT is_admin() THEN
    RETURN jsonb_build_object('ok', false, 'error', 'forbidden');
  END IF;

  UPDATE workouts SET
    slug       = CASE WHEN p_patch ? 'slug'     THEN p_patch->>'slug'     ELSE slug END,
    name       = CASE WHEN p_patch ? 'name'     THEN p_patch->>'name'     ELSE name END,
    name_de    = CASE WHEN p_patch ? 'name_de'  THEN NULLIF(p_patch->>'name_de', '') ELSE name_de END,
    name_es    = CASE WHEN p_patch ? 'name_es'  THEN NULLIF(p_patch->>'name_es', '') ELSE name_es END,
    name_fr    = CASE WHEN p_patch ? 'name_fr'  THEN NULLIF(p_patch->>'name_fr', '') ELSE name_fr END,
    name_pt    = CASE WHEN p_patch ? 'name_pt'  THEN NULLIF(p_patch->>'name_pt', '') ELSE name_pt END,
    name_zh    = CASE WHEN p_patch ? 'name_zh'  THEN NULLIF(p_patch->>'name_zh', '') ELSE name_zh END,
    name_ru    = CASE WHEN p_patch ? 'name_ru'  THEN NULLIF(p_patch->>'name_ru', '') ELSE name_ru END,
    name_it    = CASE WHEN p_patch ? 'name_it'  THEN NULLIF(p_patch->>'name_it', '') ELSE name_it END,
    name_nl    = CASE WHEN p_patch ? 'name_nl'  THEN NULLIF(p_patch->>'name_nl', '') ELSE name_nl END,
    name_pl    = CASE WHEN p_patch ? 'name_pl'  THEN NULLIF(p_patch->>'name_pl', '') ELSE name_pl END,
    name_tr    = CASE WHEN p_patch ? 'name_tr'  THEN NULLIF(p_patch->>'name_tr', '') ELSE name_tr END,
    name_id    = CASE WHEN p_patch ? 'name_id'  THEN NULLIF(p_patch->>'name_id', '') ELSE name_id END,
    name_ja    = CASE WHEN p_patch ? 'name_ja'  THEN NULLIF(p_patch->>'name_ja', '') ELSE name_ja END,
    name_ko    = CASE WHEN p_patch ? 'name_ko'  THEN NULLIF(p_patch->>'name_ko', '') ELSE name_ko END,
    name_hi    = CASE WHEN p_patch ? 'name_hi'  THEN NULLIF(p_patch->>'name_hi', '') ELSE name_hi END,
    name_ar    = CASE WHEN p_patch ? 'name_ar'  THEN NULLIF(p_patch->>'name_ar', '') ELSE name_ar END,
    cat        = CASE WHEN p_patch ? 'cat'      THEN p_patch->>'cat'      ELSE cat END,
    subcat     = CASE WHEN p_patch ? 'subcat'   THEN p_patch->>'subcat'   ELSE subcat END,
    dur        = CASE WHEN p_patch ? 'dur'      THEN NULLIF(p_patch->>'dur','')::INTEGER ELSE dur END,
    diff       = CASE WHEN p_patch ? 'diff'     THEN p_patch->>'diff'     ELSE diff END,
    emoji      = CASE WHEN p_patch ? 'emoji'    THEN p_patch->>'emoji'    ELSE emoji END,
    warmup     = CASE WHEN p_patch ? 'warmup'   THEN p_patch->'warmup'    ELSE warmup END,
    main       = CASE WHEN p_patch ? 'main'     THEN p_patch->'main'      ELSE main END,
    cooldown   = CASE WHEN p_patch ? 'cooldown' THEN p_patch->'cooldown'  ELSE cooldown END,
    status     = CASE WHEN p_patch ? 'status'   THEN p_patch->>'status'   ELSE status END,
    free_tier  = CASE WHEN p_patch ? 'free_tier' THEN (p_patch->>'free_tier')::BOOLEAN ELSE free_tier END,
    intro_video_url = CASE WHEN p_patch ? 'intro_video_url'
                           THEN NULLIF(trim(p_patch->>'intro_video_url'), '') ELSE intro_video_url END,
    cover_image_url = CASE WHEN p_patch ? 'cover_image_url'
                           THEN NULLIF(trim(p_patch->>'cover_image_url'), '') ELSE cover_image_url END,
    required_code   = CASE WHEN p_patch ? 'required_code'
                           THEN NULLIF(upper(trim(p_patch->>'required_code')), '') ELSE required_code END,
    updated_by = auth.uid()
  WHERE id = p_id
  RETURNING * INTO v_row;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'not_found');
  END IF;

  RETURN jsonb_build_object('ok', true, 'row', to_jsonb(v_row));
END;
$function$;

-- CREATE OR REPLACE keeps existing grants; restate them to be explicit.
GRANT EXECUTE ON FUNCTION public.admin_create_exercise(jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_exercise(text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_create_workout(jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_workout(text, jsonb) TO authenticated;

COMMIT;
