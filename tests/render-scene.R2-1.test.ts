// @vitest-environment jsdom
// hive: the hit-flash state now lives in HiveField.flash.
import { describe, it, expect } from 'vitest';
import { makeView } from './render-scene.harness';
import { ELEMENT_COLOR } from '../src/render/scene';
import type { HiveTrack } from '../src/render/hive';

const setup = () => {
  const { view, game } = makeView();
  game.startWave();
  game.step(0.5);
  view.render(1 / 60);
  return { view, game, flash: (view as any).hive.flash as Map<number, HiveTrack> };
};

describe('render-scene R2-1 hit flash', () => {
  it('keeps one flash entry per alive enemy', () => {
    const { game, flash } = setup();
    expect(flash.size).toBe(game.state.enemies.filter(e => e.alive).length);
    expect(flash.size).toBeGreaterThan(0);
  });

  it('sets until = time + 0.12 when an enemy hp drops between frames', () => {
    const { view, game, flash } = setup();
    const id = [...flash.keys()][0];
    game.state.enemies.find(x => x.id === id)!.hp -= 5;
    const t0 = (view as any).time as number;
    view.render(1 / 60);
    expect(flash.get(id)!.until).toBeCloseTo(t0 + 1 / 60 + 0.12, 5);
  });

  it('prunes entries for enemies no longer present', () => {
    const { view, game, flash } = setup();
    const ids = [...flash.keys()];
    game.state.enemies.length = 0;
    view.render(1 / 60);
    for (const id of ids) expect(flash.has(id)).toBe(false);
  });

  it('ELEMENT_COLOR is exported and maps elements to numbers', () => {
    expect(typeof ELEMENT_COLOR.lightning).toBe('number');
    expect(typeof ELEMENT_COLOR.ice).toBe('number');
  });
});
