// @vitest-environment jsdom
// F1-2: pause label follows the loop's state, whichever control paused it.
import { describe, it, expect } from 'vitest';
import { GameController, stepLoop } from '../src/main';
import { Hud } from '../src/ui/hud';

function rig() {
  const ctrl = new GameController(document.createElement('div'), document.createElement('div'), 1);
  const root = document.createElement('div');
  const hud = new Hud(root, ctrl.game, {
    onPause: () => { ctrl.loop.paused = !ctrl.loop.paused; },
    onCycleSpeed: () => {}, onPickTower: () => {}, onUpgrade: () => {}, onSell: () => {},
    onRestart: () => {}, onStartWave: () => {}, onSetPriority: () => {}, onSetSpeed: () => {},
  } as any);
  ctrl.inject(null, null, hud);
  const frame = () => stepLoop(ctrl.loop, ctrl.game, null, null, hud, 1 / 60);
  const btn = (hud as any).pauseBtn as HTMLButtonElement;
  return { ctrl, hud, frame, btn };
}

describe('ui F1-2 pause state', () => {
  it('P key pause shows Resume after the next frame', () => {
    const { ctrl, frame, btn } = rig();
    ctrl.handleKey('p');
    frame();
    expect(ctrl.loop.paused).toBe(true);
    expect(btn.textContent).toBe('Resume');
  });

  it('button after P key resumes and shows Pause', () => {
    const { ctrl, frame, btn } = rig();
    ctrl.handleKey('p'); frame();
    btn.click(); frame();
    expect(ctrl.loop.paused).toBe(false);
    expect(btn.textContent).toBe('Pause');
  });
});
