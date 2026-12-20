import { describe, expect, it, vi, beforeEach } from 'vitest';
import { startStillClips } from '../../src/lib/stillClips';

function clip(opts: { top: number; muted?: boolean; loop?: boolean; controls?: boolean; paused?: boolean }) {
  const v = document.createElement('video');
  v.setAttribute('src', '/x.mp4');
  v.muted = opts.muted ?? true;
  v.loop = opts.loop ?? true;
  v.controls = opts.controls ?? false;
  Object.defineProperty(v, 'paused', { value: opts.paused ?? true });
  v.getBoundingClientRect = () => ({ top: opts.top, bottom: opts.top + 400, height: 400 } as DOMRect);
  const play = vi.fn(() => Promise.resolve());
  const pause = vi.fn();
  v.play = play; v.pause = pause;
  document.body.appendChild(v);
  return { play, pause };
}

describe('tap starts still clips (iPhone Low Power Mode)', () => {
  beforeEach(() => { document.body.innerHTML = ''; window.innerHeight = 800; });

  it('plays a silent looping clip on screen', () => {
    const c = clip({ top: 100 });
    startStillClips(false);
    expect(c.play).toHaveBeenCalledTimes(1);
  });

  it('leaves clips with sound, controls or no loop alone, and playing ones too', () => {
    const cs = [clip({ top: 0, muted: false }), clip({ top: 0, controls: true }), clip({ top: 0, loop: false }), clip({ top: 0, paused: false })];
    startStillClips(true);
    cs.forEach((c) => expect(c.play).not.toHaveBeenCalled());
  });

  it('unlocks clips below the screen only on the first tap, and pauses them again', async () => {
    const c = clip({ top: 2000 });
    startStillClips(false);
    expect(c.play).not.toHaveBeenCalled();
    startStillClips(true);
    await Promise.resolve(); await Promise.resolve();
    expect(c.play).toHaveBeenCalledTimes(1);
    expect(c.pause).toHaveBeenCalledTimes(1);
  });
});
