// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { Game } from '../src/sim/game';
import { Hud } from '../src/ui/hud';

describe('R1-2 build bar picked affordance', () => {
  it('highlights picked tower button and shows picked label + Esc hint', () => {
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
    hud.setPickedTower('arc_coil');
    const btn = root.querySelector('button[data-type="arc_coil"]') as HTMLButtonElement;
    expect(btn.style.border).toContain('rgb(255, 215, 0)');
    expect(btn.querySelector('[data-picked-label]')).not.toBeNull();
    const hint = Array.from(root.querySelectorAll('div')).find((d) => d.textContent?.includes('Esc cancels'));
    expect(hint).toBeDefined();
    expect((hint as HTMLElement).style.display).not.toBe('none');
  });
});
