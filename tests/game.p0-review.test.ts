import { describe, it, expect } from 'vitest';
import { Game } from '../src/sim/game';

// game phase 0 review: spec acceptance 5 (Spire hp <= 0 ends the game and freezes the sim) had no test,
// and a lethal leak by the wave's last enemy used to pay the clear bonus and emit waveEnd before gameOver.
describe('game p0 review: game over', () => {
  it('a lethal leak by the last enemy ends the game without clearing the wave, then the sim is frozen', () => {
    const g = new Game(7);
    expect(g.startWave()).toBe(true);
    const s = g.state;
    let guard = 0;
    while (s.spawnCursor < (s.plan?.spawns.length ?? 0) && guard++ < 100000) g.step(1 / 60);
    const alive = s.enemies.filter((e) => e.alive && !e.leaked);
    expect(alive.length).toBeGreaterThan(0);
    for (const e of alive.slice(1)) e.alive = false;    // leave exactly one walker
    const last = alive[0];
    s.spireHp = last.leakDamage;                        // its leak is exactly lethal
    g.drainEvents();
    const goldBefore = s.gold;
    guard = 0;
    while (s.phase !== 'gameover' && guard++ < 100000) g.step(1 / 60);
    expect(s.phase).toBe('gameover');
    expect(s.spireHp).toBeLessThanOrEqual(0);
    const ev = g.drainEvents();
    expect(ev.some((x: any) => x.t === 'gameOver')).toBe(true);
    expect(ev.some((x: any) => x.t === 'waveEnd')).toBe(false);
    expect(s.gold).toBe(goldBefore);                    // no clear bonus on a lost wave
    const snap = JSON.stringify({ e: s.enemies, hp: s.spireHp, gold: s.gold, phase: s.phase, wave: s.wave });
    for (let i = 0; i < 120; i++) g.step(1 / 60);
    expect(JSON.stringify({ e: s.enemies, hp: s.spireHp, gold: s.gold, phase: s.phase, wave: s.wave })).toBe(snap);
    expect(g.startWave()).toBe(false);
    expect(g.drainEvents().length).toBe(0);
    expect(s.enemies.some((e) => e.leaked)).toBe(false); // leaked enemies are dropped, not kept for the whole run
  });
});
