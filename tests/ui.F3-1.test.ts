// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { Game } from '../src/sim/game';
import { Hud } from '../src/ui/hud';

describe('ui F3-1 dirty-check top-bar', () => {
  it('does not rewrite unchanged top-bar strings on repeat update', () => {
    const root = document.createElement('div');
    const game = new Game(42);
    const actions = {
      onPickTower: () => {},
      onPlace: () => {},
      onSelectTower: () => {},
      onStartWave: () => {},
      onUpgrade: () => {},
      onSell: () => {},
      onCyclePriority: () => {},
      onRestart: () => {},
      onPause: () => {},
      onCycleSpeed: () => {},
    };
    const hud = new Hud(root, game, actions);

    const setterSpy = vi.spyOn(hud.goldEl, 'textContent', 'set');
    setterSpy.mockClear();

    // First update after construction: gold unchanged, no write expected.
    hud.update();
    expect(setterSpy).not.toHaveBeenCalled();

    // Change gold, then update: exactly one write.
    game.state.gold = game.state.gold + 5;
    hud.update();
    expect(setterSpy).toHaveBeenCalledTimes(1);

    // Repeat update with no change: no further write.
    setterSpy.mockClear();
    hud.update();
    expect(setterSpy).not.toHaveBeenCalled();
  });
});
