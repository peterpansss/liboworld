/**
 * The TRAIN AND EARN 3D ad (approved by Noah 18 Nov 2026), on Home under the hero.
 *
 * Masters: `Brand-Management/Marketing/SocialMediaContent/Accounts/@liboworld/Ads/train-and-earn-3d/final/`.
 * Web copies (H.264, faststart) were encoded from them into `final/web/` and
 * pushed to R2 with `scripts/upload-marketing-video.mjs`; mp4s are git-ignored,
 * so they cannot live in `public/`. Posters are WebP stills of frame 1 and do.
 *
 * Voice exists in English and German only. German visitors get the German cut,
 * everyone else the English one; Spanish, French and Portuguese visitors also
 * get subtitles in their language (Noah, 19 Nov 2026). Cue times follow the
 * English voice (whisper word times on the final mix). The cash line adds the
 * amount the voice leaves out, so amount and condition stay together (canon).
 * The same cues as .vtt files sit next to the web copies for YouTube.
 */

const CDN = 'https://videos.liboworld.com/marketing';
/** Bump when a file is re-encoded under the same name (Cloudflare caches per URL). */
const V = '5'; // 5: English end card + app insert use the same Rewards-tab layout as German (7 Dec); 4: €10 card says "€10 CASH · 10,000 points" + current Rewards tab on the end card (7 Dec); 3: €50 card says "· Elite" (22 Nov); 2: German cut "PS5-LOSE" (19 Nov)
/** File suffix of the current cut. 7 Dec cut uploaded under new names so the old files stay live until this deploys. */
const CUT = '-dec7b';

export type AdLang = 'en' | 'de';
export type AdFormat = 'wide' | 'tall';

export function adVideo(lang: AdLang, format: AdFormat) {
  const file = format === 'wide' ? `train-and-earn-${lang}-1080p${CUT}.mp4` : `train-and-earn-${lang}-vertical${CUT}.mp4`;
  const poster = `/ad-media/train-and-earn-${lang}-${format === 'wide' ? '16x9' : '9x16'}-poster.webp?v=${V}`;
  return { src: `${CDN}/${file}?v=${V}`, poster };
}

export type Cue = { start: number; end: number; text: string };

const TIMES: Array<[number, number]> = [
  [0.18, 1.8], [1.83, 2.95], [3.0, 4.55], [4.6, 6.15], [6.2, 7.38], [7.4, 8.55],
  [8.6, 10.65], [10.7, 13.2], [13.24, 14.25], [14.3, 17.05], [17.1, 19.55], [19.6, 21.5],
];

type SubtitleLang = 'es' | 'fr' | 'pt' | 'it' | 'nl' | 'pl' | 'ru' | 'zh';

const LINES: Record<SubtitleLang, string[]> = {
  es: [
    'Acababa de volver a entrenar,',
    'y entonces llegó el fin de semana.',
    'Festival, copas,',
    'ni miré mi cuenta del banco,',
    'y otra vez fuera de forma.',
    'Ahí es donde entra Libo.',
    'Cada entrenamiento que haces suma puntos.',
    'Puedes cambiar esos puntos por tarjetas regalo,',
    'por sorteos',
    'o por dinero (hasta 50 €) cuando terminas tu reto de 30 días.',
    'Y ahora vuelvo a estar en forma, y valió la pena.',
    'Libo. Train and earn.',
  ],
  fr: [
    "Je venais de reprendre l'entraînement,",
    'puis le week-end est arrivé.',
    'Festival, verres,',
    'même pas regardé mon compte en banque,',
    'et me revoilà hors de forme.',
    "C'est là que Libo entre en jeu.",
    'Chaque séance te rapporte des points.',
    'Tu peux les échanger contre des cartes cadeaux,',
    'des participations aux tirages au sort',
    "ou du cash (jusqu'à 50 €) quand tu termines ton défi de 30 jours.",
    'Et là, je suis de nouveau en forme, et ça a payé.',
    'Libo. Train and earn.',
  ],
  pt: [
    'Eu tinha acabado de voltar a treinar,',
    'aí chegou o fim de semana.',
    'Festival, drinks,',
    'nem olhei minha conta no banco,',
    'e fiquei fora de forma de novo.',
    'É aí que entra a Libo.',
    'Cada treino que você faz rende pontos.',
    'Você pode trocar esses pontos por vale-presentes,',
    'por sorteios',
    'ou por dinheiro (até 50 €) quando você termina seu desafio de 30 dias.',
    'E agora estou em forma de novo, e valeu a pena.',
    'Libo. Train and earn.',
  ],
  it: [
    'Avevo appena ripreso ad allenarmi,',
    'poi è arrivato il weekend.',
    'Festival, drink,',
    'non ho nemmeno guardato il conto in banca,',
    'ed ero di nuovo fuori forma.',
    'Ed è qui che entra in gioco Libo.',
    'Ogni allenamento che fai ti dà punti.',
    'Puoi scambiarli con gift card,',
    'con giveaway',
    'o con soldi (fino a 50 €) quando finisci la tua sfida di 30 giorni.',
    'E ora sono di nuovo in forma, e ne è valsa la pena.',
    'Libo. Train and earn.',
  ],
  nl: [
    'Ik was net weer begonnen met trainen,',
    'en toen kwam het weekend.',
    'Festival, drankjes,',
    'niet eens naar mijn bankrekening gekeken,',
    'en weer uit vorm.',
    'Daar komt Libo in beeld.',
    'Elke workout die je doet levert punten op.',
    'Die punten wissel je in voor cadeaukaarten,',
    'voor giveaways',
    'of voor geld (tot 50 €) als je je 30-dagen challenge afmaakt.',
    'En nu ben ik weer in vorm, en het was het waard.',
    'Libo. Train and earn.',
  ],
  pl: [
    'Dopiero co wróciłem do treningów,',
    'a potem przyszedł weekend.',
    'Festiwal, drinki,',
    'nawet nie spojrzałem na konto,',
    'i znowu byłem bez formy.',
    'I tu wchodzi Libo.',
    'Każdy trening daje ci punkty.',
    'Możesz wymienić je na karty podarunkowe,',
    'na losowania',
    'albo na pieniądze (do 50 €), gdy ukończysz swoje 30-dniowe wyzwanie.',
    'A teraz znowu jestem w formie i było warto.',
    'Libo. Train and earn.',
  ],
  ru: [
    'Я только вернулся к тренировкам,',
    'а потом настали выходные.',
    'Фестиваль, выпивка,',
    'даже не смотрел на банковский счёт,',
    'и снова не в форме.',
    'Вот тут и появляется Libo.',
    'Каждая тренировка приносит тебе баллы.',
    'Их можно обменять на подарочные карты,',
    'на розыгрыши',
    'или на деньги (до 50 €), когда завершишь свой 30-дневный челлендж.',
    'И теперь я снова в форме, и это того стоило.',
    'Libo. Train and earn.',
  ],
  zh: [
    '我刚刚重新开始训练，',
    '然后周末就来了。',
    '音乐节，喝酒，',
    '连银行账户都没看一眼，',
    '结果又走样了。',
    '这时候就轮到 Libo 了。',
    '你完成的每次训练都能赚积分。',
    '积分可以兑换礼品卡、',
    '抽奖机会，',
    '或者在完成 30 天挑战后兑换现金（最高 50 €）。',
    '现在我又恢复了状态，一切都值了。',
    'Libo. Train and earn.',
  ],
};

/** Which cut a site language gets, and its subtitles (null = the voice is already in that language). */
export function adForLanguage(lng: string | undefined): { lang: AdLang; cues: Cue[] | null } {
  const code = (lng ?? 'en').slice(0, 2).toLowerCase();
  if (code === 'de') return { lang: 'de', cues: null };
  if (Object.hasOwn(LINES, code)) {
    const lines = LINES[code as SubtitleLang];
    return { lang: 'en', cues: TIMES.map(([start, end], i) => ({ start, end, text: lines[i] })) };
  }
  return { lang: 'en', cues: null };
}
