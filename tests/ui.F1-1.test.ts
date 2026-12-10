// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { Game } from '../src/sim/game';
import { Hud } from '../src/ui/hud';

describe('ui F1-1 pause and speed buttons', () => {
  it('renders pause and 1x/2x/3x speed buttons and calls actions', () => {
    const root = document.createElement('div');
    const game = new Game(1);
    const actions = {
      onPickTower: vi.fn(),
      onPlace: vi.fn(),
      onSelectTower: vi.fn(),
      onStartWave: vi.fn(),
      onUpgrade: vi.fn(),
      onSell: vi.fn(),
      onCyclePriority: vi.fn(),
      onRestart: vi.fn(),
      onPause: vi.fn(),
      onCycleSpeed: vi.fn(),
    };
    const hud = new Hud(root, game, actions);

    const buttons = Array.from(root.querySelectorAll('button'));
    const pauseBtn = buttons.find((b) => b.textContent === 'Pause') as HTMLButtonElement;
    const speedBtns = (['1x', '2x', '3x'] as const).map((label) =>
      buttons.find((b) => b.textContent === label) as HTMLButtonElement,
    );
    expect(pauseBtn).toBeTruthy();
    speedBtns.forEach((b) => expect(b).toBeTruthy());

    // clicking pause calls onPause once; the loop owns the state (F1-2), so mirror it as stepLoop does
    pauseBtn.click();
    expect(actions.onPause).toHaveBeenCalledTimes(1);
    (hud as any).paused = true;
    hud.update();
    expect(pauseBtn.textContent).toBe('Resume');
    expect(pauseBtn.style.background).toBe('rgb(238, 85, 85)');

    // clicking 2x from speed 1 cycles speed once
    actions.onCycleSpeed.mockClear();
    speedBtns[1].click();
    expect(actions.onCycleSpeed).toHaveBeenCalledTimes(1);

    // clicking 3x from speed 2 cycles speed once more
    actions.onCycleSpeed.mockClear();
    speedBtns[2].click();
    expect(actions.onCycleSpeed).toHaveBeenCalledTimes(1);

    // active speed button gets bold + background
    const active = speedBtns[2];
    expect(active.style.fontWeight).toBe('bold');
    expect(active.style.background).toBe('rgb(74, 144, 217)');
  });
});
