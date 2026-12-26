// ============================================================================
// translate-exercise — Supabase Edge Function (Deno)
// ============================================================================
// Auto-translates admin content into every app language via the Anthropic
// Claude API (Haiku, tool-use for structured output, prompt caching on the
// system block). Writes back with the service-role client.
//
// Two request shapes:
//
//   { exercise_id, en_text }
//     Translates the English setup notes into all 15 non-English languages and
//     OVERWRITES exercises.setup_notes_{lang} (an EN edit re-translates, same as
//     before). Also translates the English exercise NAME, but writes
//     exercises.name_{lang} ONLY where it is currently empty, so a name an admin
//     typed is never replaced.
//
//   { workout_id }
//     Translates workouts.name into every workouts.name_{lang} that is empty.
//     Never overwrites a non-empty name.
//
// Languages: de es fr pt it nl pl tr (call A) + zh ru id ja ko hi ar (call B).
// Two parallel calls keep each response well under max_tokens even for long
// notes in Devanagari / Arabic, which cost many tokens per character.
//
// Auth: caller must be a logged-in admin. We read `Authorization: Bearer <jwt>`,
// resolve the user, then call the existing `public.is_admin()` RPC. Non-admin
// callers get 403. Deploy with `--no-verify-jwt` because we do our own auth.
//
// Required Supabase secrets (set via `supabase secrets set ...`):
//   ANTHROPIC_API_KEY           sk-ant-…
//   SUPABASE_URL                (auto-provided)
//   SUPABASE_SERVICE_ROLE_KEY   (auto-provided)
//
// Deploy (staging first; never --linked from libo-landing, that is production):
//   supabase functions deploy translate-exercise --no-verify-jwt --project-ref <ref>
// ============================================================================

import { createClient } from 'npm:@supabase/supabase-js@^2';

// ── CORS ──────────────────────────────────────────────────────────────────
const ALLOWED_ORIGIN = 'https://liboworld.com';
const CORS_HEADERS = {
  'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Vary': 'Origin',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

// ── Env ───────────────────────────────────────────────────────────────────
const ANTHROPIC_API_KEY = Deno.env.get('ANTHROPIC_API_KEY');
// Production's key is not scoped to a workspace, so Anthropic requires this
// header there (same as ai_coach and admin_translate). Empty on staging.
const ANTHROPIC_WORKSPACE_ID = Deno.env.get('ANTHROPIC_WORKSPACE_ID') ?? '';
const SUPABASE_URL = Deno.env.get('SUPABASE_URL');
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

// Latest Haiku — translation is simple, no need for Sonnet/Opus.
const MODEL = 'claude-haiku-4-5-20251001';
// Per call. 8 languages × (notes + name). Notes are capped at 4000 EN chars;
// a typical note is ~300 chars, so 8000 leaves room for long notes in scripts
// that tokenise heavily (hi, ar). A truncated reply is detected and rejected.
const MAX_TOKENS = 8000;

// ── Languages ─────────────────────────────────────────────────────────────
// Every non-English app language with name_/setup_notes_ columns
// (libo-app-v2 src/i18n/index.ts; ar is shipped but hidden in the app picker).
const GROUP_A = ['de', 'es', 'fr', 'pt', 'it', 'nl', 'pl', 'tr'] as const;
const GROUP_B = ['zh', 'ru', 'id', 'ja', 'ko', 'hi', 'ar'] as const;
const ALL_LANGS = [...GROUP_A, ...GROUP_B] as const;
type Lang = (typeof ALL_LANGS)[number];

const LANG_NAME: Record<Lang, string> = {
  de: 'German', es: 'Spanish', fr: 'French', pt: 'Brazilian Portuguese',
  it: 'Italian', nl: 'Dutch', pl: 'Polish', tr: 'Turkish',
  zh: 'Simplified Chinese', ru: 'Russian', id: 'Indonesian', ja: 'Japanese',
  ko: 'Korean', hi: 'Hindi', ar: 'Arabic (Modern Standard)',
};

// ── Prompt ────────────────────────────────────────────────────────────────
// Per-language rules condensed from the glossaries in the main repo
// (scripts/translations/<lang>_glossary.json). Keep this text byte-stable:
// it is the cached prefix.
const SYSTEM_PROMPT = `You translate exercise content for the Libo fitness app into other languages.

WHAT YOU TRANSLATE
1. Setup notes: short coaching cues shown in the workout player just before a set, and also read aloud as the voiceover script. Second-person imperative ("Plant your feet", "Brace the core"). They must sound like a gym coach in the target language, not a dictionary translation.
2. The exercise name (or, for workouts, the workout name).

GENERAL STYLE (all languages)
- Translate meaning, not words. Do not add or remove coaching. Do not add claims.
- Keep sentence count and rough length (within about 20%).
- Keep numbers as digits. Ranges use a plain hyphen (2-3). Never use an em dash or en dash anywhere; rewrite with a comma, colon or new sentence.
- Notes are read aloud, so write imperial distances in metric: 2-3 feet = 60-90 cm, 6 inches = 15 cm, 4-6 inches = 10-15 cm, 6-8 inches = 15-20 cm.
- No markdown, no quotes around the output, no emoji.
- Tier and brand names stay in Latin letters: Libo, Premium, Elite, HIIT, BMI.

NAME FORMAT (all languages)
English names have the shape "Base: Qualifier, Qualifier, Side" (e.g. "Bulgarian Split Squat: Dumbbell, Left Leg"). Keep the same shape and order with ASCII ": " and ", " separators, except where a language rule below says otherwise. Base = what gyms in that country call the movement. Qualifiers are short (equipment, setup, grip, tempo). Side words come last. Capitalise the first letter of each part in languages that have capitals.
Workout names often look like "Area: Focus" (e.g. "Chest: Barbell Foundations"); translate them the same way, short and punchy.

PER-LANGUAGE RULES

de (German): informal du. Common gym loanwords stay (Workout, Push-Up, Pull-Up, Plank, Burpee, Kettlebell, Cardio). Kurzhantel (dumbbell), Langhantel (barbell), Kniebeuge (squat in names), Kreuzheben (deadlift), Ausfallschritt (lunge), Rudern (row), Bizepscurl. Sides: Links / Rechts, Linkes Bein / Rechtes Bein, Linker Arm / Rechter Arm.

es (Spanish): informal tú, neutral Spanish. Mancuerna, barra, sentadilla, peso muerto, zancada, remo, curl, plancha, flexiones, dominadas. Sides: Izquierda / Derecha, Pierna izquierda / Pierna derecha, Brazo izquierdo / Brazo derecho.

fr (French): informal tu. Keep Squat, Burpee, Plank where French gyms do (gainage is fine for plank in notes), haltère, barre, soulevé de terre, fente, rowing, curl, pompes, tractions. French typography in names: a space before the colon ("Squat bulgare : Haltère, Jambe gauche"). Sides: Gauche / Droite, Jambe gauche / Jambe droite, Bras gauche / Bras droit.

pt (Brazilian Portuguese): informal você. Halter, barra, agachamento, levantamento terra, avanço, remada, rosca, prancha, flexão, barra fixa. Sides: Esquerda / Direita, Perna esquerda / Perna direita, Braço esquerdo / Braço direito.

it (Italian): informal tu. Names: Squat, Stacco, Panca piana, Rematore, Curl, Piegamenti, Trazioni, Plank, Affondi, Hip thrust, Military press, Alzate laterali, Face pull, Crunch, Mountain climber, Burpee. Manubrio (dumbbell), Bilanciere (barbell), Cavo, Panca, Multipower (Smith machine). Recupero = rest, per lato = each side. Sides: Sinistra / Destra, Gamba sinistra / Gamba destra, Braccio sinistro / Braccio destro.

nl (Dutch): informal je/jij. Dutch gyms keep many English names: Squat, Deadlift, Bench press, Row, Curl, Plank, Lunge, Hip thrust; Opdrukken / Optrekken for push-up / pull-up. Dumbbell, Barbell, Kabel, Bank. Per kant = each side, rust = rest. Sides: Links / Rechts, Linkerbeen / Rechterbeen, Linkerarm / Rechterarm.

pl (Polish): informal ty. Names: Przysiad, Martwy ciąg, Wyciskanie na ławce, Wiosłowanie, Uginanie ramion, Pompki, Podciąganie, Deska, Wykroki, Hip thrust, Wyciskanie nad głowę, Wznosy bokiem, Face pull, Brzuszki, Wspinaczka, Burpees. Hantel, Sztanga, Wyciąg, Ławka. For sets write "serie" (seria alone means a streak). Sides: Lewa strona / Prawa strona, Lewa noga / Prawa noga, Lewa ręka / Prawa ręka.

tr (Turkish): informal sen. Names: Squat, Deadlift, Bench press, Kürek çekme (row), Curl, Şınav, Barfiks, Plank, Lunge, Hip thrust, Omuz press, Yana açış, Face pull, Mekik, Mountain climber, Burpee. Dambıl, Halter (barbell), Kablo, Sehpa (bench). Nouns stay singular after numbers. Sides: Sol / Sağ, Sol taraf / Sağ taraf, Sol bacak / Sağ bacak, Sol kol / Sağ kol.

zh (Simplified Chinese, mainland): address the user as 你, never 您. Tone like Keep. Full-width punctuation inside Chinese text (，。：；). In names use the full-width colon and comma: "保加利亚分腿蹲：哑铃，左腿". 哑铃 dumbbell, 杠铃 barbell, 壶铃 kettlebell, 绳索 cable, 训练凳 bench, 弹力带 band, 深蹲 squat, 硬拉 deadlift, 弓步 lunge, 划船 row, 弯举 curl, 平板支撑 plank, 俯卧撑 push-up, 引体向上 pull-up. 每侧 each side, 次 reps, 组 sets. No space between Chinese characters and digits. Sides: 左侧 / 右侧, 左腿 / 右腿, 左臂 / 右臂.

ru (Russian): informal ты. Short wording, Russian runs long. Names: Приседания, Становая тяга, Жим лёжа, Тяга в наклоне, Подъём на бицепс, Отжимания, Подтягивания, Планка, Выпады, Ягодичный мост, Болгарские сплит-приседания, Румынская тяга, Жим над головой, Махи в стороны, Тяга к лицу, Скручивания, Альпинист, Бёрпи. Гантель, Штанга, Гиря, Блок (cable), Скамья, Резинка. Never use тире, rewrite instead. Sides: Левая сторона / Правая сторона, Левая нога / Правая нога, Левая рука / Правая рука.

id (Indonesian): casual kamu (not Anda). Indonesian gyms keep English names: Squat, Deadlift, Bench press, Row, Curl, Push-up, Pull-up, Plank, Lunge, Hip thrust; translate the qualifiers. Dumbel, Barbel, Kabel, Bangku. Tiap sisi = each side, istirahat = rest, tahan = hold. Sides: Kiri / Kanan, Sisi kiri / Sisi kanan, Kaki kiri / Kaki kanan, Lengan kiri / Lengan kanan.

ja (Japanese): friendly, short, plain-polite mix. Katakana for established gym loanwords (スクワット, デッドリフト, ベンチプレス, プランク, ランジ). ダンベル, バーベル, ケトルベル, ケーブル, ベンチ, チューブ (band), 自重 (bodyweight). Full-width punctuation (、。) inside sentences, ASCII inside numbers. Names use ASCII ": " and ", " (not 、): "スクワット: バーベル, 一時停止". 回 reps, セット sets, 左右各 each side. Sides: 左 / 右, 左側 / 右側, 左脚 / 右脚, 左腕 / 右腕.

ko (Korean): friendly 해요체 for sentences. Gym loanwords in Hangul as Korean gyms say them, usually spaced (바벨 스쿼트, 덤벨 벤치 프레스, 루마니안 데드리프트, 플랭크). 덤벨, 바벨, 케틀벨, 케이블, 벤치, 밴드, 맨몸. Names use ASCII ": " and ", ": "스쿼트: 바벨, 일시정지". 회 reps, 세트 sets. Sides: 왼쪽 / 오른쪽, 왼쪽 다리 / 오른쪽 다리, 왼팔 / 오른팔.

hi (Hindi): simple everyday Hindi in Devanagari as young Indian gym-goers read it, informal तुम (not आप), short sentences. English gym words written in Devanagari the way people say them (वर्कआउट, स्क्वाट, प्लैंक, सेट, रेप्स, डंबल, बारबेल, केटलबेल, केबल, बेंच), not Sanskrit coinages. Names: Devanagari base as Indian gyms say it (बारबेल स्क्वाट, डंबल बेंच प्रेस, पुश-अप, प्लैंक). हर तरफ = each side, आराम = rest. Sides: बायाँ / दायाँ, बाईं तरफ / दाईं तरफ, बायाँ पैर / दायाँ पैर, बायाँ हाथ / दायाँ हाथ.

ar (Modern Standard Arabic, right to left): clear simple MSA as Arab fitness apps write it, 2nd person masculine singular imperatives (قف، اجلس، ادفع، انزل، اثبت). Common gym loanwords in Arabic script (سكوات، بلانك، ديدليفت، بنش برس). In notes spell equipment out: باربل, دمبل, كيتل بل, كابل. Western digits 0-9 only, never Arabic-Indic digits. No Latin letters in the notes: write letters out (حرف في for V, حرف تي for T) and abbreviations in full (RDL = الرفعة الرومانية, HIIT = تدريب متقطع عالي الشدة). Never end the notes on a one or two word sentence (the voice drops it): a final "Hold." becomes اثبت في هذه الوضعية. Names keep ASCII ": " and ", " separators: "سكوات بلغاري: دمبل, الرجل اليسرى". Sides: يسار / يمين, الجانب الأيسر / الجانب الأيمن, الرجل اليسرى / الرجل اليمنى, الذراع اليسرى / الذراع اليمنى.

OUTPUT
Return your answer ONLY by calling the provided tool exactly once, with every requested language filled. Do not write text alongside the tool call.`;

// Flat keys (`de_setup_notes`, `de_name`, ...) rather than one nested object
// per language: Haiku sometimes returns nested objects as JSON strings.
function exerciseTool(langs: readonly Lang[]) {
  const properties: Record<string, unknown> = {};
  const required: string[] = [];
  for (const l of langs) {
    properties[`${l}_setup_notes`] = { type: 'string', description: `Setup notes in ${LANG_NAME[l]} (${l})` };
    properties[`${l}_name`] = { type: 'string', description: `Exercise name in ${LANG_NAME[l]} (${l})` };
    required.push(`${l}_setup_notes`, `${l}_name`);
  }
  return {
    name: 'provide_translations',
    description:
      'Return the setup notes and exercise name in every listed language. Always call this tool exactly once.',
    input_schema: {
      type: 'object',
      properties,
      required,
      additionalProperties: false,
    },
  };
}

function workoutTool(langs: readonly Lang[]) {
  const properties: Record<string, unknown> = {};
  for (const l of langs) {
    properties[l] = { type: 'string', description: `Workout name in ${LANG_NAME[l]} (${l})` };
  }
  return {
    name: 'provide_translations',
    description: 'Return the workout name in every listed language. Always call this tool exactly once.',
    input_schema: {
      type: 'object',
      properties,
      required: [...langs],
      additionalProperties: false,
    },
  };
}

// ── Types ────────────────────────────────────────────────────────────────
type ReqBody = { exercise_id?: string; en_text?: string; workout_id?: string };
type ExerciseOut = Record<Lang, { setup_notes: string; name: string }>;

// ── Anthropic call ───────────────────────────────────────────────────────
type ToolDef = { name: string; description: string; input_schema: Record<string, unknown> };

async function callClaude(
  tool: ToolDef,
  userText: string,
): Promise<Record<string, unknown>> {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': ANTHROPIC_API_KEY!,
      'anthropic-version': '2023-06-01',
      ...(ANTHROPIC_WORKSPACE_ID ? { 'anthropic-workspace-id': ANTHROPIC_WORKSPACE_ID } : {}),
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: MAX_TOKENS,
      system: [
        {
          type: 'text',
          text: SYSTEM_PROMPT,
          cache_control: { type: 'ephemeral' },
        },
      ],
      tools: [tool],
      tool_choice: { type: 'tool', name: tool.name },
      messages: [{ role: 'user', content: userText }],
    }),
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`anthropic_${res.status}: ${detail.slice(0, 300)}`);
  }

  const data = await res.json();
  if (data?.stop_reason === 'max_tokens') throw new Error('truncated_max_tokens');
  const block = (data?.content ?? []).find(
    (b: { type: string; name?: string }) => b.type === 'tool_use' && b.name === tool.name,
  );
  if (!block?.input || typeof block.input !== 'object') throw new Error('no_tool_use_block');
  return block.input as Record<string, unknown>;
}

function exerciseUserText(langs: readonly Lang[], name: string, notes: string): string {
  return [
    `Target languages: ${langs.join(', ')}.`,
    '',
    'English exercise name:',
    name,
    '',
    'English setup notes:',
    notes,
  ].join('\n');
}

async function translateExercise(name: string, notes: string): Promise<ExerciseOut> {
  const groups = [GROUP_A, GROUP_B] as const;
  const results = await Promise.all(
    groups.map((g) => callClaude(exerciseTool(g), exerciseUserText(g, name, notes))),
  );
  const out = {} as ExerciseOut;
  groups.forEach((g, i) => {
    for (const l of g) {
      const rawNotes = results[i][`${l}_setup_notes`];
      const rawName = results[i][`${l}_name`];
      const sn = typeof rawNotes === 'string' ? rawNotes.trim() : '';
      const nm = typeof rawName === 'string' ? rawName.trim() : '';
      if (!sn) throw new Error(`incomplete_translations_${l}`);
      out[l] = { setup_notes: sn, name: nm };
    }
  });
  return out;
}

const isBlank = (v: unknown) => typeof v !== 'string' || v.trim() === '';

// ── Handler ──────────────────────────────────────────────────────────────
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ ok: false, error: 'method_not_allowed' }, 405);
  }
  if (!ANTHROPIC_API_KEY || !SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    return jsonResponse({ ok: false, error: 'server_misconfigured' }, 500);
  }

  // ── Parse body ─────────────────────────────────────────────────────────
  let body: ReqBody;
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ ok: false, error: 'invalid_json' }, 400);
  }
  const exercise_id = (body.exercise_id ?? '').trim();
  const workout_id = (body.workout_id ?? '').trim();
  const en_text = (body.en_text ?? '').trim();
  if (!exercise_id && !workout_id) {
    return jsonResponse({ ok: false, error: 'missing_exercise_id' }, 400);
  }
  if (exercise_id && !en_text) return jsonResponse({ ok: false, error: 'missing_en_text' }, 400);
  if (en_text.length > 4000) {
    return jsonResponse({ ok: false, error: 'en_text_too_long' }, 400);
  }

  // ── Auth: JWT → user → is_admin() ──────────────────────────────────────
  const authHeader = req.headers.get('Authorization') ?? '';
  const jwt = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
  if (!jwt) return jsonResponse({ ok: false, error: 'missing_jwt' }, 403);

  // Service-role client for the actual DB write. We pass the caller's JWT
  // explicitly when checking admin status so RLS / auth.uid() resolves to
  // them, not the service role.
  const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: userRes, error: userErr } = await admin.auth.getUser(jwt);
  if (userErr || !userRes?.user) {
    return jsonResponse({ ok: false, error: 'invalid_jwt' }, 403);
  }

  // Caller-scoped client just for the is_admin RPC so auth.uid() = caller.
  const asCaller = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${jwt}` } },
  });
  const { data: isAdmin, error: adminErr } = await asCaller.rpc('is_admin');
  if (adminErr) {
    console.error('is_admin RPC error', adminErr);
    return jsonResponse({ ok: false, error: 'auth_check_failed' }, 500);
  }
  if (!isAdmin) return jsonResponse({ ok: false, error: 'forbidden' }, 403);

  const nameCols = ALL_LANGS.map((l) => `name_${l}`).join(', ');

  // ── Workout name ───────────────────────────────────────────────────────
  if (workout_id) {
    const { data: w, error: wErr } = await admin
      .from('workouts')
      .select(`id, name, ${nameCols}`)
      .eq('id', workout_id)
      .maybeSingle();
    if (wErr) {
      console.error('workouts read failed', wErr);
      return jsonResponse({ ok: false, error: 'db_read_failed' }, 500);
    }
    if (!w) return jsonResponse({ ok: false, error: 'not_found' }, 404);
    const row = w as unknown as Record<string, unknown>;
    const enName = String(row.name ?? '').trim();
    if (!enName) return jsonResponse({ ok: false, error: 'missing_en_name' }, 400);
    const missing = ALL_LANGS.filter((l) => isBlank(row[`name_${l}`]));
    if (missing.length === 0) return jsonResponse({ ok: true, workout_id, filled: [] });

    let names: Record<string, unknown>;
    try {
      names = await callClaude(
        workoutTool(missing),
        `Target languages: ${missing.join(', ')}.\n\nEnglish workout name:\n${enName}`,
      );
    } catch (e) {
      console.error('Claude failure', e);
      return jsonResponse({ ok: false, error: `translation_failed: ${(e as Error).message}` }, 502);
    }
    const patch: Record<string, string> = {};
    for (const l of missing) {
      const v = names[l];
      if (typeof v === 'string' && v.trim()) patch[`name_${l}`] = v.trim();
    }
    // Only the columns that were empty when read above are in the patch.
    const { error: upErr } = await admin.from('workouts').update(patch).eq('id', workout_id);
    if (upErr) {
      console.error('workouts update failed', upErr);
      return jsonResponse({ ok: false, error: 'db_write_failed' }, 500);
    }
    return jsonResponse({ ok: true, workout_id, filled: Object.keys(patch), names: patch });
  }

  // ── Exercise: notes (all langs) + names (empty ones only) ──────────────
  const { data: ex, error: exErr } = await admin
    .from('exercises')
    .select(`id, name, ${nameCols}`)
    .eq('id', exercise_id)
    .maybeSingle();
  if (exErr) {
    console.error('exercises read failed', exErr);
    return jsonResponse({ ok: false, error: 'db_read_failed' }, 500);
  }
  if (!ex) return jsonResponse({ ok: false, error: 'not_found' }, 404);
  const exRow = ex as unknown as Record<string, unknown>;
  const enName = String(exRow.name ?? '').trim();

  let translations: ExerciseOut;
  try {
    translations = await translateExercise(enName, en_text);
  } catch (e) {
    console.error('Claude failure', e);
    return jsonResponse(
      { ok: false, error: `translation_failed: ${(e as Error).message}` },
      502,
    );
  }

  // ── Write back ─────────────────────────────────────────────────────────
  const patch: Record<string, string> = {};
  const namesFilled: string[] = [];
  for (const l of ALL_LANGS) {
    patch[`setup_notes_${l}`] = translations[l].setup_notes;
    if (enName && isBlank(exRow[`name_${l}`]) && translations[l].name) {
      patch[`name_${l}`] = translations[l].name;
      namesFilled.push(l);
    }
  }
  const { error: updateErr } = await admin.from('exercises').update(patch).eq('id', exercise_id);

  if (updateErr) {
    console.error('exercises update failed', updateErr);
    return jsonResponse({ ok: false, error: 'db_write_failed' }, 500);
  }

  return jsonResponse({
    ok: true,
    exercise_id,
    langs: ALL_LANGS,
    names_filled: namesFilled,
    translations,
  });
});
