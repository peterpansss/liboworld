import { useEffect } from 'react';
import { startStillClips } from '../lib/stillClips';

/**
 * iPhones in Low Power Mode never autoplay video, in Safari and Chrome alike:
 * every looping clip on the site stood still until it was tapped (Noah, 20 Dec
 * 2026). A tap anywhere on the page counts as permission, so on each tap this
 * starts the silent looping clips that are on screen but paused. On the first
 * tap it also unlocks the ones further down (play, then pause at once), so their
 * own scroll players can start them later. An add-on only: when autoplay works
 * the clips are already playing and nothing happens. Clips with controls, sound
 * on or reduced motion are left alone.
 */
export default function TapToPlayVideos() {
  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    let first = true;
    const onTap = () => { startStillClips(first); first = false; };
    document.addEventListener('touchend', onTap, { passive: true, capture: true });
    document.addEventListener('click', onTap, { capture: true });
    return () => {
      document.removeEventListener('touchend', onTap, { capture: true });
      document.removeEventListener('click', onTap, { capture: true });
    };
  }, []);
  return null;
}
