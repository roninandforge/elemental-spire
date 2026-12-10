/** juice-v1: player feel settings, one shared object; persisted to localStorage when there is one. */
export interface JuiceSettings { volume: number; muted: boolean; shake: boolean; reduceMotion: boolean }

const KEY = 'es.juice';
const store = (): Storage | null => { try { return globalThis.localStorage ?? null; } catch { return null; } };
const prefersReduced = (): boolean => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export const defaults = (): JuiceSettings => ({ volume: 0.5, muted: false, shake: true, reduceMotion: prefersReduced() });

/** F0-3: one cleaner for saved and live values: volume a number in 0..1, the switches booleans. */
const clean = (s: JuiceSettings): JuiceSettings => ({
  volume: Math.min(1, Math.max(0, +s.volume || 0)), muted: !!s.muted, shake: !!s.shake, reduceMotion: !!s.reduceMotion,
});

function load(): JuiceSettings {
  try { return clean({ ...defaults(), ...JSON.parse(store()?.getItem(KEY) ?? '{}') }); } catch { return defaults(); }
}

export const juice: JuiceSettings = load();
const subs = new Set<(s: JuiceSettings) => void>();

/** Apply a change, save it, and tell every listener. */
export function setJuice(p: Partial<JuiceSettings>): void {
  Object.assign(juice, clean({ ...juice, ...p }));
  try { store()?.setItem(KEY, JSON.stringify(juice)); } catch { /* private mode: keep it in memory */ }
  subs.forEach((f) => f(juice));
}

export const onJuice = (f: (s: JuiceSettings) => void): (() => void) => (subs.add(f), () => { subs.delete(f); });

/** Motion effects (shake, hitstop, pops) run only when the player has not asked for reduced motion. */
export const motion = (): boolean => !juice.reduceMotion;
export const shakeOn = (): boolean => juice.shake && motion();
