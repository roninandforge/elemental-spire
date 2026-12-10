// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { Game } from '../src/sim/game';
import { Hud } from '../src/ui/hud';

describe('ui R3-5 dirty check', () => {
  it('does not rewrite unchanged top-bar strings on repeat update', () => {
    const root = document.createElement('div');
    const game = new Game(1);
    const hud = new Hud(root, game, {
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
    });
    const goldBefore = hud['goldEl'].textContent;
    hud.update();
    expect(hud['goldEl'].textContent).toBe(goldBefore);
  });
});
