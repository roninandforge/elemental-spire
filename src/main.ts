import { Game } from './sim/game';
import { SceneView } from './render/scene';
import { Effects } from './render/effects';
import { Hud } from './ui/hud';
import { Sfx } from './audio/sfx';
import { motion, juice, setJuice } from './juice/settings';
import type { TowerType, TileCoord, TargetPriority, SimEvent } from './sim/types';
import gameData from './data/game.json';

const GD = gameData as { fixedDt: number };

export interface LoopState {
  accumulator: number;
  speed: number; // 1/2/3
  paused: boolean;
  hitstop: number;   // juice-v1: seconds the world stays frozen after a heavy kill
  stopCool: number;  // and the cooldown so a brute wave is not a slideshow
}

const HITSTOP = 0.06, HITSTOP_COOL = 0.4;

export function createLoopState(): LoopState {
  return { accumulator: 0, speed: 1, paused: false, hitstop: 0, stopCool: 0 };
}

export function stepLoop(
  loop: LoopState,
  game: Game,
  scene: any,
  effects: any,
  hud: any,
  frameDt: number,
  maxSteps: number = 5,
  sfx?: { handle(evs: readonly SimEvent[]): void } | null,
): void {
  if (hud) { hud.speed = loop.speed; hud.paused = loop.paused; }
  if (loop.paused) {
    // F0-9: keep drawing while paused (camera, resize) with zero dt so nothing animates or simulates.
    if (scene) scene.render(0);
    if (effects) effects.update(0);
    if (hud) hud.update();
    return;
  }
  loop.stopCool = Math.max(0, loop.stopCool - frameDt);
  if (loop.hitstop > 0) {
    // juice-v1: a heavy kill freezes sim and effects for a beat; the frame still draws.
    loop.hitstop = Math.max(0, loop.hitstop - frameDt);
    if (scene) scene.render(0);
    if (hud) hud.update();
    return;
  }
  const scaled = frameDt * loop.speed;
  loop.accumulator += scaled;
  let steps = 0;
  while (loop.accumulator >= GD.fixedDt && steps < maxSteps) {
    loop.accumulator -= GD.fixedDt;
    game.step(GD.fixedDt);
    const newEvs = game.drainEvents();
    if (effects) effects.handle(newEvs, game);
    if (hud) hud.onEvents(newEvs);
    if (scene && scene.onEvents) scene.onEvents(newEvs); // turrets: barrel recoil on each shot
    sfx?.handle(newEvs);
    if (!loop.stopCool && motion() && newEvs.some((e) => e.t === 'kill' && e.kind === 'brute')) {
      loop.hitstop = HITSTOP; loop.stopCool = HITSTOP + HITSTOP_COOL;   // F0-1: the cooldown starts after the freeze
      loop.accumulator = 0;                                            // F1-1: frozen time is lost, never caught up
      break;                                                           // F0-2: freeze now, not after this frame's steps
    }
    steps++;
  }
  if (loop.accumulator > GD.fixedDt * maxSteps) loop.accumulator = 0;
  if (scene) scene.render(frameDt);
  if (effects) effects.update(frameDt);
  if (hud) hud.update();
}

export function parseSeedFromUrl(url: string): number | null {
  try {
    const u = new URL(url);
    const s = u.searchParams.get('seed');
    if (s === null) return null;
    const n = Number(s);
    if (!Number.isFinite(n)) return null;
    return n | 0;
  } catch {
    return null;
  }
}

export class GameController {
  game: Game;
  scene: any;
  effects: any;
  hud!: Hud;
  loop: LoopState;
  selectedTowerType: TowerType | null = null;
  wallMode = false;   // R2: click builds a wall, or sells one
  sfx = new Sfx();    // juice-v1: opens on the first click or key (browser autoplay rule)
  selectedTowerId: number | null = null;
  container: HTMLElement;
  root: HTMLElement;

  constructor(container: HTMLElement, root: HTMLElement, seed?: number) {
    const s = seed ?? (Math.floor(Math.random() * 1e9));
    this.game = new Game(s);
    this.container = container;
    this.root = root;
    this.loop = createLoopState();
    // scene/effects constructed by browser entry; tests may inject
  }

  inject(scene: any, effects: any, hud: Hud): void {
    this.scene = scene;
    this.effects = effects;
    this.hud = hud;
  }

  /** R2: wall mode and a picked tower exclude each other. */
  setWallMode(on: boolean): void {
    this.wallMode = on;
    if (on) { this.selectedTowerType = null; this.hud?.setPickedTower(null); this.scene?.setGhost(null, null, true); }
    this.hud?.setWallMode(on);
  }

  handleKey(key: string): void {
    if (key === '5') { this.setWallMode(!this.wallMode); return; }
    if (key === 'm' || key === 'M') { setJuice({ muted: !juice.muted }); return; }
    if (key === ' ' || key === 'Space') { this.game.startWave(); return; }
    if (key === 'p' || key === 'P') { this.loop.paused = !this.loop.paused; return; }
    if (key === 'f' || key === 'F') { this.loop.speed = this.loop.speed === 3 ? 1 : this.loop.speed + 1; return; }
    if (key === 'b' || key === 'B') { this.hud?.toggleShop(); return; }
    if (key === 'Tab') { this.hud?.toggleDrawer(); return; }
    if (key === 'c' || key === 'C') { this.hud?.toggleFusionChart(); return; }
    if (key === 'Escape') { this.hud?.toggleShop(false); this.setWallMode(false); this.selectedTowerType = null; this.selectedTowerId = null; if (this.hud) this.hud.setSelectedTower(null); if (this.scene) this.scene.setGhost(null, null, true); if (this.hud) this.hud.setPickedTower(null); return; }
    if (key === 'u' || key === 'U') { if (this.selectedTowerId !== null) this.game.upgradeTower(this.selectedTowerId); return; }
    if (key === 's' || key === 'S') { if (this.selectedTowerId !== null) { this.game.sellTower(this.selectedTowerId); this.selectedTowerId = null; if (this.hud) this.hud.setSelectedTower(null); } return; }
    if (key === 'g' || key === 'G') {
      if (this.selectedTowerId !== null) {
        const t = this.game.state.towers.find((x) => x.id === this.selectedTowerId);
        if (t) {
          const neighbours = this.game.state.towers.filter((n) =>
            Math.abs(n.tile.tx - t.tile.tx) + Math.abs(n.tile.ty - t.tile.ty) === 1
          );
          let fused = false;
          for (const n of neighbours) {
            const check = this.game.canFuse(t.id, n.id);
            if (check.ok) { this.game.fuseTowers(t.id, n.id); fused = true; break; }
          }
          if (fused && this.hud) this.hud.setSelectedTower(t.id);
        }
      }
      return;
    }
    const idx = ['1','2','3','4'].indexOf(key);
    if (idx >= 0) {
      const types: TowerType[] = ['arc_coil','frost_spire','mortar','ballista'];
      this.setWallMode(false);
      this.selectedTowerType = this.selectedTowerType === types[idx] ? null : types[idx];
      if (this.hud) this.hud.setPickedTower(this.selectedTowerType);
      return;
    }
  }

  handleTileClick(tc: TileCoord): void {
    const sp = this.game.state.grid.spire;
    if (Math.abs(tc.tx - sp.tx) + Math.abs(tc.ty - sp.ty) <= 1) { this.hud?.toggleShop(); return; }   // the Spire opens the shop
    const tower = this.game.towerAt(tc);
    if (tower) {
      this.selectedTowerId = tower.id;
      if (this.hud) this.hud.setSelectedTower(tower.id);
      if (this.scene) this.scene.setSelected(tower.id);
      return;
    }
    if (this.wallMode) {   // R1-3: build or sell; a refused build says why
      if (!this.game.sellWall(tc) && !this.game.placeWall(tc)) this.hud?.showWallHint(this.game.canPlaceWall(tc).reason);
      this.hud?.setWallCursor(tc);   // R2-5: the tile just flipped
      return;
    }
    if (this.selectedTowerType) {
      const placed = this.game.placeTower(this.selectedTowerType, tc);
      if (placed) {
        this.selectedTowerType = null;
        if (this.scene) this.scene.setGhost(null, null, true);
        if (this.hud) this.hud.setPickedTower(null);
      }
    }
  }

  handleMouseMove(tc: TileCoord | null): void {
    if (!this.selectedTowerType || !tc) {
      if (this.scene) this.scene.setGhost(null, null, true);
    } else {
      const check = this.game.canPlace(this.selectedTowerType, tc);
      if (this.scene) this.scene.setGhost(this.selectedTowerType, tc, check.ok);
    }
    this.hud?.setWallCursor(tc);
  }

  handleRightClick(): void {
    this.setWallMode(false);
    this.selectedTowerType = null;
    this.selectedTowerId = null;
    if (this.hud) this.hud.setSelectedTower(null);
    if (this.scene) { this.scene.setGhost(null, null, true); this.scene.setSelected(null); }
    if (this.hud) this.hud.setPickedTower(null);
  }

  cyclePriority(): void {
    if (this.selectedTowerId === null) return;
    const t = this.game.state.towers.find((x) => x.id === this.selectedTowerId);
    if (!t) return;
    const order: TargetPriority[] = ['first','last','strongest','weakest','closest'];
    const i = order.indexOf(t.priority);
    const next = order[(i + 1) % order.length];
    this.game.setPriority(this.selectedTowerId, next);
  }

  /** F0-7: builds the scene + effects for a game; set by the browser entry, injectable in tests. */
  viewFactory: ((game: Game) => { scene: any; effects: any }) | null = null;

  restart(seed?: number): void {
    const s = seed ?? (Math.floor(Math.random() * 1e9));
    this.game = new Game(s);
    if (this.hud) (this.hud as any).game = this.game;
    this.selectedTowerType = null;
    this.selectedTowerId = null;
    if (this.hud) { this.hud.setSelectedTower(null); this.hud.setPickedTower(null); }
    if (this.viewFactory) {
      if (this.effects && typeof this.effects.dispose === 'function') this.effects.dispose();
      if (this.scene && typeof this.scene.dispose === 'function') this.scene.dispose();
      const v = this.viewFactory(this.game);
      this.scene = v.scene;
      this.effects = v.effects;
    } else if (this.scene) {
      this.scene.setGhost?.(null, null, true);
    }
  }
}

export function boot(): void {
  const container = document.getElementById('scene') as HTMLElement;
  const root = document.getElementById('hud') as HTMLElement;
  const seed = parseSeedFromUrl(window.location.href);
  const ctrl = new GameController(container, root, seed ?? undefined);
  ctrl.viewFactory = (game) => {
    const s = new SceneView(container, game);
    return { scene: s, effects: new Effects(s.scene, s.camera) };
  };
  const { scene, effects } = ctrl.viewFactory(ctrl.game);
  const hud = new Hud(root, ctrl.game, {
    onPickTower: (t) => { if (t) ctrl.setWallMode(false); ctrl.selectedTowerType = t; },
    onPlace: (tc) => ctrl.handleTileClick(tc as any),
    onSelectTower: (id) => { ctrl.selectedTowerId = id; },
    onStartWave: () => ctrl.game.startWave(),
    onUpgrade: (id) => ctrl.game.upgradeTower(id),
    onSell: (id) => { ctrl.game.sellTower(id); ctrl.selectedTowerId = null; },
    onCyclePriority: (id) => { ctrl.selectedTowerId = id; ctrl.cyclePriority(); },
    onRestart: () => ctrl.restart(),
    onPause: () => { ctrl.loop.paused = !ctrl.loop.paused; },
    onCycleSpeed: () => { ctrl.loop.speed = ctrl.loop.speed === 3 ? 1 : ctrl.loop.speed + 1; },
    onFuse: (a, b) => { ctrl.game.fuseTowers(a, b); },
    onShopPick: (i) => { ctrl.game.shopPick(i); },
    onShopReroll: () => { ctrl.game.shopReroll(); },
    onPickWall: () => { ctrl.setWallMode(!ctrl.wallMode); },
  });
  ctrl.inject(scene, effects, hud);
  // Browser check hook (loop/browser_check.mjs): only with ?probe in the URL.
  if (new URLSearchParams(window.location.search).has('probe')) (window as any).__td = ctrl;

  let last = performance.now();
  function frame(now: number) {
    const dt = (now - last) / 1000;
    last = now;
    stepLoop(ctrl.loop, ctrl.game, ctrl.scene, ctrl.effects, ctrl.hud, dt, 5, ctrl.sfx);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  for (const ev of ['pointerdown', 'keydown']) window.addEventListener(ev, () => ctrl.sfx.unlock(), { capture: true });
  window.addEventListener('keydown', (e) => {
    ctrl.handleKey(e.key);
    if (e.key === ' ' || e.key === 'Escape' || e.key === 'Tab') e.preventDefault();
  });
  container.addEventListener('click', (e) => {
    const tc = ctrl.scene.pickTile(e.clientX, e.clientY);
    if (tc) ctrl.handleTileClick(tc);
  });
  container.addEventListener('contextmenu', (e) => { e.preventDefault(); ctrl.handleRightClick(); });
  container.addEventListener('mousemove', (e) => {
    const tc = ctrl.scene.pickTile(e.clientX, e.clientY);
    ctrl.handleMouseMove(tc);
  });
  window.addEventListener('resize', () => ctrl.scene.resize());
}

/** Show a fatal error on the page instead of leaving it blank. */
function showFatal(err: unknown): void {
  const box = document.createElement('pre');
  box.style.cssText = 'position:fixed;inset:auto 12px 12px 12px;z-index:9999;margin:0;padding:12px;background:#400;color:#fff;font:12px/1.4 monospace;white-space:pre-wrap;border:1px solid #f66;';
  box.textContent = `Elemental Spire failed to start:\n${err instanceof Error ? `${err.message}\n${err.stack ?? ''}` : String(err)}`;
  document.body.appendChild(box);
}

if (typeof document !== 'undefined' && document.getElementById('scene')) {
  window.addEventListener('error', (e) => showFatal(e.error ?? e.message));
  window.addEventListener('unhandledrejection', (e) => showFatal(e.reason));
  try { boot(); } catch (err) { showFatal(err); }
}

