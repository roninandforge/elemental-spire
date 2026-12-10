// @vitest-environment jsdom

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as THREE from 'three';
import { makeView } from './render-scene.harness';
import { Game } from '../src/sim/game';
import { Hud } from '../src/ui/hud';

describe('moon-board R3-1 boss countdown', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows next boss wave and waves-until-boss in the next-wave card', () => {
    const root = document.createElement('div');
    document.body.appendChild(root);
    const game = new Game(1);
    const noop = () => {};
    const hud = new Hud(root, game, { onPickTower: noop, onPlace: noop, onSelectTower: noop, onStartWave: noop,
      onUpgrade: noop, onSell: noop, onCyclePriority: noop, onRestart: noop, onPause: noop, onCycleSpeed: noop });
    hud.update();
    const card = (hud as any).nextWaveCard as HTMLElement;
    const text = card.textContent || '';
    expect(text).toContain('Next wave');
    expect(text).toContain('Path length');
    expect(text).toContain('Boss in');
    expect(text).toContain('10');
  });

  it('highlights BOSS IN N when 1-2 waves away', () => {
    const root = document.createElement('div');
    document.body.appendChild(root);
    const game = new Game(1);
    game.state.wave = 8;
    const noop = () => {};
    const hud = new Hud(root, game, { onPickTower: noop, onPlace: noop, onSelectTower: noop, onStartWave: noop,
      onUpgrade: noop, onSell: noop, onCyclePriority: noop, onRestart: noop, onPause: noop, onCycleSpeed: noop });
    hud.update();
    const card = (hud as any).nextWaveCard as HTMLElement;
    const text = card.textContent || '';
    expect(text).toContain('BOSS IN');
  });

  it('does not highlight when more than 2 waves away', () => {
    const root = document.createElement('div');
    document.body.appendChild(root);
    const game = new Game(1);
    const noop = () => {};
    const hud = new Hud(root, game, { onPickTower: noop, onPlace: noop, onSelectTower: noop, onStartWave: noop,
      onUpgrade: noop, onSell: noop, onCyclePriority: noop, onRestart: noop, onPause: noop, onCycleSpeed: noop });
    hud.update();
    const card = (hud as any).nextWaveCard as HTMLElement;
    expect(card.textContent || '').not.toContain('BOSS IN');
  });

  it('preserves dirty-check signature (no rebuild on identical inputs)', () => {
    const root = document.createElement('div');
    document.body.appendChild(root);
    const game = new Game(1);
    const noop = () => {};
    const hud = new Hud(root, game, { onPickTower: noop, onPlace: noop, onSelectTower: noop, onStartWave: noop,
      onUpgrade: noop, onSell: noop, onCyclePriority: noop, onRestart: noop, onPause: noop, onCycleSpeed: noop });
    hud.update();
    const card = (hud as any).nextWaveCard as HTMLElement;
    const first = card.innerHTML;
    hud.update();
    const second = card.innerHTML;
    expect(second).toBe(first);
  });

  it('F3-2/F3-3: exact line, colour and weight at 3, 2, 1 and 0 waves from the boss', () => {
    const noop = () => {};
    const lineAt = (current: number) => {
      const root = document.createElement('div');
      document.body.appendChild(root);
      const game = new Game(1);
      game.state.wave = current;
      const hud = new Hud(root, game, { onPickTower: noop, onPlace: noop, onSelectTower: noop, onStartWave: noop,
        onUpgrade: noop, onSell: noop, onCyclePriority: noop, onRestart: noop, onPause: noop, onCycleSpeed: noop });
      hud.update();
      expect(game.nextWavePreview().wave).toBe(current + 1);
      return ((hud as any).nextWaveCard as HTMLElement).querySelector('.boss-line') as HTMLElement;
    };
    const far = lineAt(6);                       // next wave 7: 3 away
    expect(far.textContent).toBe('Boss in 3 (wave 10)');
    expect(far.style.fontWeight).not.toBe('bold');
    const two = lineAt(7);
    expect(two.textContent).toBe('BOSS IN 2');
    expect(two.style.fontWeight).toBe('bold');
    expect(two.style.color).toBe('rgb(255, 176, 32)');
    expect(lineAt(8).textContent).toBe('BOSS IN 1');
    const boss = lineAt(9);                      // next wave 10 is the boss
    expect(boss.textContent).toBe('BOSS WAVE');
    expect(boss.style.fontWeight).toBe('bold');
    expect(lineAt(10).textContent).toBe('Boss in 9 (wave 20)');
  });
});
