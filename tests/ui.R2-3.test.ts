// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { Game } from '../src/sim/game';
import { Hud } from '../src/ui/hud';

describe('ui R2-3 legend', () => {
  it('toggles legend panel via ? button', () => {
    const root = document.createElement('div');
    const game = new Game(1);
    const actions: any = {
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
    const btn = Array.from(root.querySelectorAll('button')).find((b) => b.textContent === '?') as HTMLButtonElement;
    expect(btn).toBeTruthy();
    expect((root as any).querySelectorAll('div')).toBeTruthy();
    btn.click();
    const panel = Array.from(root.querySelectorAll('div')).find((d) => (d as HTMLElement).textContent?.includes('1-4: pick tower to build'));
    expect((panel as HTMLElement).style.display).toBe('block');
    btn.click();
    expect((panel as HTMLElement).style.display).toBe('none');
  });

  it('shows hotkey hint under build bar', () => {
    const root = document.createElement('div');
    const game = new Game(1);
    const actions: any = {
      onPickTower: () => {}, onPlace: () => {}, onSelectTower: () => {},
      onStartWave: () => {}, onUpgrade: () => {}, onSell: () => {},
      onCyclePriority: () => {}, onRestart: () => {}, onPause: () => {},
      onCycleSpeed: () => {},
    };
    const hud = new Hud(root, game, actions);
    const hint = Array.from(root.querySelectorAll('div')).find((d) => (d as HTMLElement).textContent === '1-4 build · Space wave · P pause · F speed · U upgrade · S sell · Esc cancel');
    expect(hint).toBeTruthy();
  });
});
