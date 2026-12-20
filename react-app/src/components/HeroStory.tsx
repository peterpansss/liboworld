import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import StoreBadges from './StoreBadges';
import './HeroStory.css';

// The hero SHOWS the 30-day challenge instead of describing it (Noah, 20 Dec
// 2026): one 8 s loop rendered in Blender, film your reps -> 30 days -> get
// paid. Start and end (seconds) of each step in the clip.
const STEPS = [
  { id: 'film', from: 0, to: 2.8, label: 'Film your reps' },
  { id: 'days', from: 2.8, to: 5.3, label: '30 days' },
  { id: 'paid', from: 5.3, to: 8, label: 'Get paid' },
] as const;

const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export default function HeroStory({ heading }: { heading: ReactNode }) {
  const { t } = useTranslation();
  const videoRef = useRef<HTMLVideoElement>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const [active, setActive] = useState(0);

  // The bars fill with the clip itself, so they can never drift from it. The
  // fill is a CSS variable: no React render per frame.
  const paint = useCallback((time: number) => {
    const items = listRef.current?.children;
    if (!items) return;
    STEPS.forEach((s, i) => {
      const p = Math.max(0, Math.min(1, (time - s.from) / (s.to - s.from)));
      (items[i] as HTMLElement).style.setProperty('--p', p.toFixed(3));
    });
    const now = STEPS.findIndex((s) => time < s.to);
    setActive(now === -1 ? STEPS.length - 1 : now);
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let raf = 0;
    const tick = () => {
      paint(video.currentTime);
      raf = requestAnimationFrame(tick);
    };
    const start = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(tick);
    };
    const stop = () => cancelAnimationFrame(raf);
    video.addEventListener('play', start);
    video.addEventListener('pause', stop);

    // Plays only while on screen. Reduced motion: stays on the still picture
    // until a step is tapped, which jumps without playing.
    let io: IntersectionObserver | undefined;
    if (!prefersReducedMotion() && typeof IntersectionObserver !== 'undefined') {
      io = new IntersectionObserver(([e]) => {
        if (e.isIntersecting) void video.play()?.catch(() => {});
        else video.pause();
      });
      io.observe(video);
    }
    return () => {
      stop();
      io?.disconnect();
      video.removeEventListener('play', start);
      video.removeEventListener('pause', stop);
    };
  }, [paint]);

  const jumpTo = (i: number) => {
    const video = videoRef.current;
    if (!video) return;
    const reduced = prefersReducedMotion();
    // Reduced motion lands on the middle of the step, where it reads best.
    const time = reduced ? (STEPS[i].from + STEPS[i].to) / 2 : STEPS[i].from + 0.02;
    video.currentTime = time;
    paint(time);
    if (!reduced) void video.play()?.catch(() => {});
  };

  return (
    <section className="rh-hero hs">
      <div className="hs-text">
        {heading}

        <ol className="hs-steps" ref={listRef}>
          {STEPS.map((s, i) => (
            <li key={s.id} className={i === active ? 'is-active' : undefined}>
              <button type="button" onClick={() => jumpTo(i)} aria-current={i === active ? 'step' : undefined}>
                <span className="hs-bar" aria-hidden="true" />
                {t(`relaunchHome.heroStory.${s.id}`, { defaultValue: s.label })}
              </button>
            </li>
          ))}
        </ol>

        {/* The id stays: the site header, /membership and storeRedirect's
            fallback deep-link to it, and Landing hides the fixed badge bar
            while it is on screen. */}
        <div id="hero-capture" className="hs-badges">
          <StoreBadges className="rh-hero-badges" />
        </div>

        <p className="hs-note">
          {t('relaunchHome.heroStory.note', {
            defaultValue: '€5 is free to join. €15 with Premium, €50 with Elite.',
          })}{' '}
          <Link to="/rules">{t('relaunchHome.heroStory.rules', { defaultValue: 'Rules' })}</Link>
        </p>
      </div>

      <div className="hs-visual">
        <video
          ref={videoRef}
          poster="/hero-story/poster.webp?v=1"
          width={1440}
          height={1584}
          muted
          loop
          playsInline
          preload="metadata"
          aria-label={t('relaunchHome.heroStory.alt', {
            defaultValue:
              'A phone films push-ups in the Libo app, the 30-day calendar fills up day by day, and coins fly out',
          })}
        >
          <source src="/hero-story/story-mobile.mp4?v=1" media="(max-width: 599px)" type="video/mp4" />
          <source src="/hero-story/story.mp4?v=1" type="video/mp4" />
        </video>
      </div>
    </section>
  );
}
