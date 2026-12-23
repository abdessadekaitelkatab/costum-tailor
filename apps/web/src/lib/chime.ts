'use client';
/** The reminder bell, made by the browser itself (no sound file to download, so it also works on a bad connection).
 *  Phones and tablets only allow sound after the first touch: unlockChime() is called on every touch, and a bell
 *  that was refused is played at the next one. */
type AudioWindow = Window & { webkitAudioContext?: typeof AudioContext };
type AudioNavigator = Navigator & { audioSession?: { type: string } };
let ctx: AudioContext | null = null;
let owed = false;

function context(): AudioContext | null {
  if (ctx) return ctx;
  const C = window.AudioContext ?? (window as AudioWindow).webkitAudioContext;
  try { ctx = C ? new C() : null; } catch { ctx = null; }
  return ctx;
}

async function running(c: AudioContext): Promise<boolean> {
  // resume() can stay pending for ever while the device refuses the sound
  if (c.state !== 'running') await Promise.race([c.resume().catch(() => {}), new Promise((r) => setTimeout(r, 400))]);
  return (c.state as string) === 'running';
}

function strike(c: AudioContext, freq: number, at: number) {
  // a small brass bell: the note and two softer overtones, fading out
  for (const [ratio, vol, len] of [[1, 0.5, 1.6], [2.01, 0.2, 0.9], [3.02, 0.09, 0.5]] as const) {
    const o = c.createOscillator(), g = c.createGain();
    o.frequency.value = freq * ratio;
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol, at + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    o.connect(g).connect(c.destination);
    o.start(at); o.stop(at + len + 0.05);
  }
}

/** Rings the bell. Returns false when the device refused it (it then rings at the next touch). */
export async function chime(): Promise<boolean> {
  const c = context();
  if (!c) return false;
  if (!(await running(c))) { owed = true; return false; }
  owed = false;
  // iPhone / iPad: be heard even with the silent switch on
  const session = (navigator as AudioNavigator).audioSession;
  try { if (session) session.type = 'playback'; } catch { /* older systems */ }
  const t = c.currentTime + 0.05;
  [[880, 0], [1174.66, 0.22], [1396.91, 0.44], [880, 1.5], [1174.66, 1.72], [1396.91, 1.94]].forEach(([f, d]) => strike(c, f!, t + d!));
  setTimeout(() => { try { if (session) session.type = 'auto'; } catch { /* older systems */ } }, 4200);
  return true;
}

/** To call from a touch, a click or a key. */
export function unlockChime() {
  const c = context();
  if (!c) return;
  if (owed) { void chime(); return; }
  if (c.state !== 'running') void c.resume().catch(() => {});
}
export function forgetOwedChime() { owed = false; }
