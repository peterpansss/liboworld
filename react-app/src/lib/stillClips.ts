// Used by components/TapToPlayVideos (iPhone Low Power Mode).
function isDecorative(v: HTMLVideoElement): boolean {
  return v.muted && v.loop && !v.controls && Boolean(v.currentSrc || v.getAttribute('src') || v.querySelector('source'));
}

function onScreen(v: HTMLVideoElement): boolean {
  const r = v.getBoundingClientRect();
  const h = window.innerHeight || document.documentElement.clientHeight;
  const seen = Math.min(r.bottom, h) - Math.max(r.top, 0);
  return r.height > 0 && seen >= r.height * 0.35;
}

export function startStillClips(first: boolean): void {
  document.querySelectorAll('video').forEach((v) => {
    if (!v.paused || !isDecorative(v)) return;
    if (onScreen(v)) { void v.play()?.catch(() => {}); return; }
    if (first) void v.play()?.then(() => v.pause()).catch(() => {});
  });
}
