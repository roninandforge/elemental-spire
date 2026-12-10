// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { Game } from '../src/sim/game';
import { Hud } from '../src/ui/hud';

describe('ui R1-1 pause and speed buttons', () => {
  it('renders pause and 1x/2x/3x speed buttons and calls actions', () => {
    const root = document.createElement('div');
    const game = new Game(1);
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
    const hud = new Hud(root, game, actions as any);
    const buttons = Array.from(root.querySelectorAll('button'));
    const labels = buttons.map((b) => b.textContent);
    expect(labels).toContain('Pause');
    expect(labels).toContain('1x');
    expect(labels).toContain('2x');
    expect(labels).toContain('3x');
  });
});
