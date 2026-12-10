// @vitest-environment jsdom
// 2026-11-03: feel-v1 phase 0 acceptance.
import { describe, it, expect, vi } from 'vitest';
import * as THREE from 'three';
import { HiveField } from '../src/render/hive';
import { Hud } from '../src/ui/hud';
import { Game } from '../src/sim/game';
import { elementForWave } from '../src/sim/waves';
import { ELEMENT_COLOR } from '../src/render/scene';

const barW = (im: THREE.InstancedMesh, i: number) => { const m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(); im.getMatrixAt(i, m); m.decompose(p, q, s); return s.x; };
const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');
const css = (c: string) => { const d = document.createElement('div'); d.style.color = c; return d.style.color; };
const mkHud = () => { const g = new Game(8); return { g, hud: new Hud(document.createElement('div'), g, { onStartWave: () => {}, onPickTower: () => {} } as any) }; };

describe('feel-v1', () => {
  it('1: an enemy at full HP shows no bar; once hurt, the bar shows at hp/maxHp', () => {
    const h = new HiveField(new THREE.Scene()), cam = new THREE.PerspectiveCamera();
    const e = (id: number, hp: number) => ({ id, kind: 'swarmer', alive: true, hp, maxHp: 10, element: 'ice', pos: { x: id, y: 1 } }) as any;
    h.sync([e(1, 10), e(2, 4)], 0, cam);
    const bar = h.bars.get('swarmer')!;
    expect(bar.count).toBe(2);
    expect(barW(bar, 0)).toBe(0);
    expect(barW(bar, 1)).toBeCloseTo(0.4, 6);
  });

  it('2: a leak pulses the Spire HP bar; other events do not', () => {
    const { hud } = mkHud(), bar = (hud as any).hpBar as HTMLElement;
    const anim = vi.fn(); (bar as any).animate = anim;
    hud.onEvents([{ t: 'interest', amount: 3 }, { t: 'kill', enemyId: 1, towerId: 1, at: { x: 0, y: 0 }, gold: 1, xp: 1, kind: 'swarmer' }, { t: 'waveStart', wave: 1 }] as any);
    expect(anim).not.toHaveBeenCalled();
    hud.onEvents([{ t: 'leak', enemyId: 1, damage: 1 }]);
    expect(anim).toHaveBeenCalledTimes(1);
    const [frames, ms] = anim.mock.calls[0];
    expect(JSON.stringify(frames[0])).toContain('#ff3333'); expect(ms).toBe(450);
  });

  it('3: Start Wave keeps its label and carries the incoming element colour and a title', () => {
    const { g, hud } = mkHud(); hud.update();
    const btn = (hud as any).startWaveBtn as HTMLButtonElement, p = g.nextWavePreview();
    expect(btn.textContent).toBe('Start Wave');
    expect(css(btn.style.boxShadow.split(' ').pop()!)).toBe(css(hex(ELEMENT_COLOR[p.element])));
    expect(btn.title).toContain(p.element); expect(btn.title).toContain(`×${p.count}`); expect(btn.title).toContain('weak to');
  });

  it('4: the contact banner text is unchanged and its border wears that wave\'s element colour', () => {
    const { hud } = mkHud();
    hud.showWaveBanner(3);
    expect(hud.waveBanner.textContent).toBe('HIVE CONTACT — WAVE 3');
    expect(css(hud.waveBanner.style.borderColor)).toBe(css(hex(ELEMENT_COLOR[elementForWave(3)])));
    hud.showBanner('ROUTE IS FINAL');   // F0-1: a later plain banner drops the wave colour
    expect(hud.waveBanner.style.borderColor).toBe('');
  });
});
