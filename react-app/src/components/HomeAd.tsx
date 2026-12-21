import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { adForLanguage, adVideo, type AdFormat } from '../data/trainAndEarnAd';
import './HomeAd.css';

const TALL_QUERY = '(max-width: 768px)';

function useFormat(): AdFormat {
  const get = (): AdFormat =>
    typeof window !== 'undefined' && window.matchMedia?.(TALL_QUERY).matches ? 'tall' : 'wide';
  const [format, setFormat] = useState<AdFormat>(get);
  useEffect(() => {
    const mq = window.matchMedia?.(TALL_QUERY);
    if (!mq) return;
    const on = () => setFormat(mq.matches ? 'tall' : 'wide');
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);
  return format;
}

/**
 * The TRAIN AND EARN ad, right under the hero (Noah, 19 Nov 2026).
 * 16:9 on desktop, 9:16 on phones; German cut for German, English for the
 * rest, with ES/FR/PT subtitles drawn here (not native <track>, which iOS does
 * not paint on a muted inline video). The file is fetched once the page has
 * loaded (or when the section comes near, on data saver); it plays muted and loops while visible, and the sound
 * button restarts it from the top so the whole story is heard.
 */
export default function HomeAd() {
  const { t, i18n } = useTranslation();
  const format = useFormat();
  const { lang, cues } = adForLanguage(i18n.resolvedLanguage ?? i18n.language);
  const { src, poster } = adVideo(lang, format);
  const reduced = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  const wrapRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [near, setNear] = useState(false);
  const visibleRef = useRef(false);
  const [muted, setMuted] = useState(true);
  const [cue, setCue] = useState<string | null>(null);

  // Fetch the ad as soon as the page itself has loaded, so it is ready by the
  // time a visitor scrolls to it (Noah, 21 Dec 2026: on a phone it sat on its
  // still image while you scrolled past, because the 3 MB file only started
  // downloading 300px before the section). Data saver keeps the old behaviour.
  useEffect(() => {
    if (near) return;
    const nav = navigator as Navigator & { connection?: { saveData?: boolean } };
    if (nav.connection?.saveData) return;
    let timer: number | undefined;
    const start = () => { timer = window.setTimeout(() => setNear(true), 300); };
    if (document.readyState === 'complete') start();
    else window.addEventListener('load', start, { once: true });
    return () => {
      window.removeEventListener('load', start);
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [near]);

  // Load when the section comes close (if not already); play/pause with visibility.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') { setNear(true); return; }
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) setNear(true);
        const v = videoRef.current;
        if (!v || reduced) return;
        visibleRef.current = entry.intersectionRatio >= 0.35;
        if (visibleRef.current) v.play().catch(() => {});
        else v.pause();
      },
      { rootMargin: '300px 0px', threshold: [0, 0.35] },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [reduced, src]);

  // Subtitles follow the playhead.
  useEffect(() => {
    const v = videoRef.current;
    if (!v || !cues) { setCue(null); return; }
    const onTime = () => {
      const now = v.currentTime;
      setCue(cues.find((c) => now >= c.start && now < c.end)?.text ?? null);
    };
    v.addEventListener('timeupdate', onTime);
    return () => v.removeEventListener('timeupdate', onTime);
  }, [cues, near, src]);

  const toggleSound = () => {
    const v = videoRef.current;
    if (!v) return;
    const next = !muted;
    v.muted = next;
    if (!next) { v.currentTime = 0; v.play().catch(() => {}); }
    setMuted(next);
  };

  return (
    <section className="rh-ad" aria-label={t('homeAd.label')}>
      <div ref={wrapRef} className={`rh-ad-frame rh-ad-frame--${format}`}>
        <video
          key={src}
          ref={videoRef}
          className="rh-ad-video"
          src={near ? src : undefined}
          poster={poster}
          muted={muted}
          loop
          playsInline
          preload={near ? 'auto' : 'none'}
          controls={reduced}
          disablePictureInPicture
          // The scroll player may ask to play before the file is attached (it
          // was on screen at that moment), and Safari then never starts: try
          // again once there is something to play.
          onCanPlay={(e) => { if (visibleRef.current && !reduced && e.currentTarget.paused) e.currentTarget.play().catch(() => {}); }}
        />
        {cue && <p className="rh-ad-cue">{cue}</p>}
        {!reduced && (
          <button type="button" className="rh-ad-sound" onClick={toggleSound} aria-pressed={!muted}>
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M11 5 6 9H2v6h4l5 4V5z" fill="currentColor" />
              {muted ? <path d="m22 9-6 6M16 9l6 6" /> : <path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14" />}
            </svg>
            {muted ? t('homeAd.soundOn') : t('homeAd.soundOff')}
          </button>
        )}
      </div>
    </section>
  );
}
