// @vitest-environment jsdom
// F0-9 / F2-4: paused frames still draw (dt 0, no sim step); non-positive gold makes no toast.
import { describe, it, expect, vi } from 'vitest';
import { createLoopState, stepLoop } from '../src/main';
import { Game } from '../src/sim/game';
import { Hud } from '../src/ui/hud';

describe('ui F0-9 paused redraw', () => {
  it('renders scene and effects at dt 0 and does not step the game', () => {
    const game = new Game(1);
    const step = vi.spyOn(game, 'step');
    const scene = { render: vi.fn() };
    const effects = { update: vi.fn(), handle: vi.fn() };
    const loop = createLoopState();
    loop.paused = true;
    stepLoop(loop, game, scene, effects, null, 1 / 60);
    expect(scene.render).toHaveBeenCalledWith(0);
    expect(effects.update).toHaveBeenCalledWith(0);
    expect(step).not.toHaveBeenCalled();
  });
});

describe('ui F2-4 toasts', () => {
  it('skips zero and negative gold events', () => {
    const root = document.createElement('div');
    const hud = new Hud(root, new Game(1), {} as any);
    const push = vi.spyOn(hud as any, 'pushToast');
    hud.onEvents([{ t: 'gold', amount: 0 }, { t: 'gold', amount: -5 }, { t: 'gold', amount: 7 }]);
    expect(push).toHaveBeenCalledTimes(1);
    expect(push.mock.calls[0][0]).toBe('+7g');
  });
});
