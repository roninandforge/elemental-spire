import { describe, it, expect } from 'vitest';
import { newShop } from '../src/sim/shop';
import { offerText } from '../src/ui/hud';

describe('R1-3 offerText current mod total', () => {
  it('appends the accumulated mod total for a percent stat', () => {
    const shop = newShop();
    shop.mods.arc_coil = { damage: 0.2 };
    const o = { target: 'arc_coil', stat: 'damage', amount: 0.05 };
    expect(offerText(o, shop)).toBe('+5% Arc Coil damage (currently +20%)');
  });

  it('appends the accumulated mod total for a flat stat', () => {
    const shop = newShop();
    shop.mods.spire = { goldPerWave: 10 };
    const o = { target: 'spire', stat: 'goldPerWave', amount: 5 };
    expect(offerText(o, shop)).toBe('+5 Spire gold per wave (currently +10)');
  });

  it('says nothing about a total while there is none', () => {
    expect(offerText({ target: 'arc_coil', stat: 'range', amount: 0.04 }, newShop())).toBe('+4% Arc Coil range');
  });
});
