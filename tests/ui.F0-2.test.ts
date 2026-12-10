// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { Game } from '../src/sim/game';
import { createLoopState, stepLoop } from '../src/main';

describe('ui F0-2', () => {
  it('routes drained step events to effects and hud', () => {
    const game = new Game(1);
    game.startWave();
    const loop = createLoopState();
    const handled: any[] = [];
    const effects = { handle: (evs: any[]) => handled.push(...evs), update: () => {} };
    const hud = { speed: 1, update: () => {}, onEvents: (evs: any[]) => handled.push(...evs) };
    const scene = { render: () => {} };
    stepLoop(loop, game, scene, effects, hud, 0.016666666666666666);
    expect(handled.some((e) => e.t === 'waveStart')).toBe(true);
  });
});
