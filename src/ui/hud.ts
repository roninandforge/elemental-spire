import type { Game } from '../sim/game';
import type { Element, ShopState, TargetPriority, TowerType, TileCoord } from '../sim/types';
import towersData from '../data/towers.json';
import fusionsData from '../data/fusions.json';
import { fusionResult, fusion3Result, apexResult, tierOf } from '../sim/fusion';
import gameData from '../data/game.json';
import { towerDps, upgradePreview, fuseHint, recipeList, fusionRulesText, fusionGrid, tier3Grid, apexGrid, makeable, statLines } from '../sim/towerinfo';
import { isBossWave, elementForWave } from '../sim/waves';
import { classOf, className, classCount, synergyFor, gradedName, gradeMult } from '../sim/synergy';
import { pickCost, mod, rerollCost, SD } from '../sim/shop';
import { tileIndex, inBounds } from '../sim/grid';
import { juice, setJuice, onJuice, type JuiceSettings } from '../juice/settings';

const TD = towersData as {
  maxLevel: number;
  sellRefund: number;
  towers: Record<string, { name: string; element: Element; cost: number; upgradeCost: number[]; role: string; signature: string; lore: string }>;
};

const FD = fusionsData as {
  fuseMinLevel: number;
  fuseCost: number;
  fuseCost3: number;
  apexCost: number;
  apexCores: number;
  maxLevel: number;
  recipes: Record<string, string>;
  classes: Record<string, string>;
  rules: string;
  towers: Record<string, { name: string; elements: Element[]; role: string; signature: string; lore: string }>;
};

const SYN_TEXT = ((fusionsData as any).synergy as number[]).slice(2).map((m) => `+${Math.round((m - 1) * 100)}%`).join(' / ');

const TOWER_TYPES: TowerType[] = ['arc_coil', 'frost_spire', 'mortar', 'ballista'];
const HOTKEYS = ['1', '2', '3', '4'];

/** R1: rarity colours and the names of what an offer boosts. */
export const RARITY_COLOR = { common: '#9aa4b2', uncommon: '#4cc38a', rare: '#4a9eff', legendary: '#ffb020' } as const;
const STAT_LABEL: Record<string, string> = {
  damage: 'damage', range: 'range', rate: 'fire rate', armour: 'armour', regen: 'HP per wave', goldPerWave: 'gold per wave', maxHp: 'max HP',
};
/** "+20% Arc Coil damage", "+2 Spire HP per wave"; with `shop`, the total so far: "(currently +20%)". */
export function offerText(o: { target: string; stat: string; amount: number }, shop?: ShopState): string {
  const who = o.target === 'spire' ? 'Spire' : TD.towers[o.target]?.name ?? o.target;
  const pct = ['damage', 'range', 'rate', 'armour'].includes(o.stat);
  const fmt = (v: number) => (pct ? Math.round(v * 100) + '%' : v);
  const cur = shop ? mod(shop, o.target, o.stat) : 0;
  return `+${fmt(o.amount)} ${who} ${STAT_LABEL[o.stat] ?? o.stat}` + (cur ? ` (currently +${fmt(cur)})` : '');
}

const ELEMENT_COUNTER: Record<Element, Element> = {
  lightning: 'ice',
  ice: 'fire',
  fire: 'physical',
  physical: 'lightning',
};

export interface HudActions {
  onPickTower: (type: TowerType | null) => void;
  onPlace: (tc: { tx: number; ty: number }) => void;
  onSelectTower: (id: number | null) => void;
  onStartWave: () => void;
  onUpgrade: (id: number) => void;
  onSell: (id: number) => void;
  onCyclePriority: (id: number) => void;
  onRestart: () => void;
  onPause: () => void;
  onCycleSpeed: () => void;
  onFuse?: (aId: number, bId: number) => void;
  onShopPick?: (i: number) => void;   // R1
  onShopReroll?: () => void;          // R1: replace the offers for gold
  onPickWall?: () => void;            // R2: toggle wall mode (key 5)
}

export class Hud {
  root: HTMLElement;
  game: Game;
  actions: HudActions;
  private selectedTowerId: number | null = null;
  private pickedTower: TowerType | null = null;
  speed: number = 1;
  paused: boolean = false;
  private legendVisible: boolean = false;

  // R3-5: dirty-check caches for cheap per-frame update().
  private _lastGold: string | null = null;
  private _lastCores: string | null = null;
  private _lastHpText: string | null = null;
  private _lastWave: string | null = null;
  private _lastSpeed: string | null = null;
  private _lastPhase: string | null = null;
  private _nextWaveSig: string | null = null;
  private _buildBarSig: string | null = null;
  private _towerPanelSig: string | null = null;

  private topBar!: HTMLElement;
  goldEl!: HTMLElement;
  coresEl!: HTMLElement;                           // fusion-v2 p1: Cores held (a boss drops one; tier 3 spends one)
  private hpBar!: HTMLElement;
  private hpFill!: HTMLElement;
  private hpText!: HTMLElement;
  private waveEl!: HTMLElement;
  private speedEl!: HTMLElement;
  private pauseBtn!: HTMLButtonElement;
  private speedBtns: HTMLButtonElement[] = [];
  private settingsBtn!: HTMLButtonElement;
  fusionBtn!: HTMLButtonElement;                   // fusion-v2: the chart opens on demand (C), closed by default
  fusionChart!: HTMLElement;
  settingsPanel!: HTMLDivElement;
  private legendBtn!: HTMLButtonElement;
  private nextWaveCard!: HTMLElement;
  private buildBar!: HTMLElement;
  private hintEl!: HTMLElement;
  private legendPanel!: HTMLElement;
  private pickedHint!: HTMLElement;
  towerPanel!: HTMLElement;
  private startWaveBtn!: HTMLButtonElement;
  private shopPanel!: HTMLDivElement;   // R1
  private wallBtn!: HTMLButtonElement;  // R2
  private wallOn = false;
  private wallTile: TileCoord | null = null;   // R2-5: tile under the cursor
  private _shopSig: string | null = null;
  shopShown = false;
  drawerShown = false;                     // standing panels hide in a drawer, opened on demand
  private drawer!: HTMLElement;
  private drawerBtn!: HTMLButtonElement;                       // the shop waits behind the Spire (click it, B, or the Shop button)
  private shopBtn!: HTMLButtonElement;
  private gameOverOverlay!: HTMLElement;
  private gameOverWave!: HTMLElement;
  private toastContainer!: HTMLElement;
  // moon-board: wave-start banner (2026-11-01).
  waveBanner!: HTMLElement;
  private _bannerTimer: ReturnType<typeof setTimeout> | null = null;
  private _bannerWave = 0;

  constructor(root: HTMLElement, game: Game, actions: HudActions) {
    this.root = root;
    this.game = game;
    this.actions = actions;
    this.build();
    this.update();
  }

  private build(): void {
    this.root.style.fontFamily = 'system-ui, sans-serif';
    this.root.classList.add('td-hud');
    if (!document.getElementById('td-hud-style')) {   // look-v1: dark-glass HUD, one sheet; inline styles still win
      const st = document.createElement('style');
      st.id = 'td-hud-style';
      st.textContent = HUD_CSS;
      document.head.appendChild(st);
    }
    this.root.style.color = '#eee';
    this.root.style.fontSize = '13px';

    this.topBar = document.createElement('div');
    this.topBar.className = 'td-glass';
    this.topBar.style.cssText = 'display:flex;gap:12px;align-items:center;padding:6px 12px;';
    this.goldEl = document.createElement('span');
    this.coresEl = document.createElement('span');
    this.coresEl.id = 'cores'; this.coresEl.title = 'Cores: every boss drops one; a tier-3 fusion spends one';
    this.coresEl.style.color = '#ff3b6b';
    this.hpBar = document.createElement('div');
    this.hpBar.style.cssText = 'width:160px;height:12px;background:#333;border:1px solid #555;position:relative;';
    this.hpFill = document.createElement('div');
    this.hpFill.style.cssText = 'height:100%;background:#e55;width:100%;';
    this.hpBar.appendChild(this.hpFill);
    this.hpText = document.createElement('span');
    this.waveEl = document.createElement('span');
    this.speedEl = document.createElement('span');

    this.pauseBtn = document.createElement('button');
    this.pauseBtn.textContent = 'Pause';
    this.pauseBtn.addEventListener('click', () => {
      this.actions.onPause();
    });

    const speedValues = [1, 2, 3];
    for (const v of speedValues) {
      const btn = document.createElement('button');
      btn.textContent = `${v}x`;
      btn.addEventListener('click', () => {
        while (this.speed !== v) {
          this.speed = this.speed === 3 ? 1 : this.speed + 1;
          this.actions.onCycleSpeed();
        }
        this.update();
      });
      this.speedBtns.push(btn);
    }

    this.legendBtn = document.createElement('button');
    this.legendBtn.textContent = '?';
    this.legendBtn.style.cssText = 'font-weight:bold;min-width:28px;';
    this.legendBtn.addEventListener('click', () => {
      this.legendVisible = !this.legendVisible;
      this.legendPanel.style.display = this.legendVisible ? 'block' : 'none';
    });

    this.shopBtn = document.createElement('button');
    this.shopBtn.id = 'shop-btn';
    this.shopBtn.textContent = 'Shop';
    this.shopBtn.title = 'Open the shop (B, or click the Spire)';
    this.shopBtn.style.cssText = 'display:none;color:#ffd700;border-color:#ffd700;';
    this.shopBtn.addEventListener('click', () => this.toggleShop());

    this.settingsBtn = document.createElement('button');
    this.settingsBtn.textContent = '⚙';
    this.settingsBtn.title = 'Sound and motion';
    this.settingsBtn.style.cssText = 'min-width:28px;';
    this.settingsBtn.addEventListener('click', () => {
      this.settingsPanel.style.display = this.settingsPanel.style.display === 'none' ? 'block' : 'none';
    });

    this.fusionBtn = document.createElement('button');
    this.fusionBtn.id = 'fusion-btn';
    this.fusionBtn.textContent = 'Fusions';
    this.fusionBtn.title = 'Fusion chart (C) — works while paused';
    this.fusionBtn.addEventListener('click', () => this.toggleFusionChart());

    this.drawerBtn = document.createElement('button');
    this.drawerBtn.id = 'drawer-btn';
    this.drawerBtn.textContent = 'Build ▾';
    this.drawerBtn.title = 'Towers, wall and next wave (Tab)';
    this.drawerBtn.addEventListener('click', () => this.toggleDrawer());

    this.startWaveBtn = document.createElement('button');
    this.startWaveBtn.textContent = 'Start Wave';
    this.startWaveBtn.addEventListener('click', () => this.actions.onStartWave());

    this.topBar.append(this.goldEl, this.coresEl, this.hpBar, this.hpText, this.waveEl, this.speedEl, this.pauseBtn, ...this.speedBtns, this.startWaveBtn, this.drawerBtn, this.shopBtn, this.fusionBtn, this.legendBtn, this.settingsBtn);
    this.root.appendChild(this.topBar);

    this.fusionChart = buildFusionChart();
    this.root.appendChild(this.fusionChart);

    this.drawer = document.createElement('div');
    this.drawer.id = 'drawer';
    this.drawer.className = 'td-glass';
    this.drawer.style.display = 'none';
    this.root.appendChild(this.drawer);

    this.nextWaveCard = document.createElement('div');
    this.nextWaveCard.style.cssText = 'padding:8px 12px;background:#1a1a1a;border:1px solid #333;margin:8px;';
    this.drawer.appendChild(this.nextWaveCard);

    this.buildBar = document.createElement('div');
    this.buildBar.style.cssText = 'display:flex;gap:8px;padding:8px 12px;';
    this.drawer.appendChild(this.buildBar);
    // R2: the wall sits beside the tower bar, not in it (the bar maps its buttons to TOWER_TYPES by index).
    this.wallBtn = document.createElement('button');
    this.wallBtn.id = 'wall-btn';
    this.wallBtn.title = 'Wall: slows enemies beside it to 70%. Click a wall in wall mode to sell it.';
    this.wallBtn.style.cssText = 'padding:6px 10px;margin:0 12px 8px;min-width:80px;';
    this.wallBtn.addEventListener('click', () => this.actions.onPickWall?.());
    this.drawer.appendChild(this.wallBtn);
    this.drawWallBtn();

    this.hintEl = document.createElement('div');
    this.hintEl.textContent = '1-4 build · Space wave · P pause · F speed · U upgrade · S sell · Esc cancel';
    this.hintEl.style.cssText = 'padding:4px 12px;font-size:11px;opacity:0.7;';
    this.drawer.appendChild(this.hintEl);

    this.legendPanel = document.createElement('div');
    this.legendPanel.style.cssText = 'display:none;padding:8px 12px;background:#1a1a1a;border:1px solid #333;margin:8px;font-size:12px;';
    const lines = [
      '1-4: pick tower to build',
      'Space: start wave',
      'B / click the Spire: shop',
      'Tab: build drawer',
      'C: fusion chart',
      'P: pause',
      'F: cycle speed',
      'U: upgrade selected tower',
      'S: sell selected tower',
      'M: mute',
      'Esc / right-click: cancel',
    ];
    for (const l of lines) {
      const d = document.createElement('div');
      d.textContent = l;
      this.legendPanel.appendChild(d);
    }
    this.root.appendChild(this.legendPanel);
    this.settingsPanel = settingsPanel();
    this.root.appendChild(this.settingsPanel);

    this.pickedHint = document.createElement('div');
    this.pickedHint.textContent = 'Esc cancels';
    this.pickedHint.style.cssText = 'padding:4px 12px;font-size:11px;opacity:0.7;display:none;';
    this.root.appendChild(this.pickedHint);

    this.towerPanel = document.createElement('div');
    this.towerPanel.style.cssText = 'padding:8px 12px;background:#1a1a1a;border:1px solid #333;margin:8px;display:none;';
    this.root.appendChild(this.towerPanel);

    this.gameOverOverlay = document.createElement('div');
    this.gameOverOverlay.style.cssText = 'display:none;position:fixed;inset:0;background:rgba(0,0,0,0.7);align-items:center;justify-content:center;flex-direction:column;';
    this.gameOverWave = document.createElement('div');
    this.gameOverWave.style.cssText = 'font-size:24px;margin-bottom:12px;';
    const restartBtn = document.createElement('button');
    restartBtn.textContent = 'Restart';
    restartBtn.addEventListener('click', () => this.actions.onRestart());
    this.gameOverOverlay.append(this.gameOverWave, restartBtn);
    this.root.appendChild(this.gameOverOverlay);

    this.toastContainer = document.createElement('div');
    this.toastContainer.style.cssText = 'position:fixed;bottom:16px;right:16px;display:flex;flex-direction:column;gap:4px;pointer-events:none;z-index:999;';
    this.root.appendChild(this.toastContainer);

    this.waveBanner = document.createElement('div');
    this.waveBanner.id = 'wave-banner';
    // R1-4: accessibility semantics so screen readers and tests can distinguish the banner from decorative text.
    this.waveBanner.setAttribute('role', 'status');
    this.waveBanner.setAttribute('aria-live', 'polite');
    this.waveBanner.setAttribute('aria-atomic', 'true');
    this.waveBanner.style.cssText = 'display:none;position:fixed;top:22%;left:50%;transform:translateX(-50%);padding:10px 28px;background:rgba(13,17,24,0.9);border:1px solid #2a3140;color:#ffb020;font-family:ui-monospace,Menlo,monospace;font-size:22px;letter-spacing:3px;pointer-events:none;z-index:998;';
    this.root.appendChild(this.waveBanner);

    this.shopPanel = document.createElement('div');
    this.shopPanel.id = 'shop-panel';
    this.shopPanel.style.cssText = 'display:none;position:fixed;bottom:22%;left:50%;transform:translateX(-50%);gap:10px;padding:12px;background:rgba(13,17,24,0.92);border:1px solid #2a3140;font-family:ui-monospace,Menlo,monospace;z-index:997;';
    this.root.appendChild(this.shopPanel);

    this.renderBuildBar();
  }

  private renderBuildBar(): void {
    this.buildBar.innerHTML = '';
    TOWER_TYPES.forEach((type, i) => {
      const d = (TD.towers as any)[type];
      const btn = document.createElement('button');
      btn.dataset.type = type;
      btn.style.cssText = 'padding:6px 10px;display:flex;flex-direction:column;align-items:center;min-width:80px;';
      btn.title = `${d.role}: ${d.signature}`;
      const icon = document.createElement('div');
      icon.style.cssText = `width:14px;height:14px;background:${hexColor(d.element)};border-radius:3px;margin-bottom:4px;`;
      const name = document.createElement('div');
      name.textContent = d.name;
      const cost = document.createElement('div');
      cost.textContent = String(d.cost);
      const hotkey = document.createElement('div');
      hotkey.textContent = HOTKEYS[i];
      hotkey.style.cssText = 'font-size:10px;opacity:0.7;';
      const count = document.createElement('div');
      count.dataset.count = '1';
      count.style.cssText = 'font-size:10px;opacity:0.7;';
      btn.append(icon, name, cost, hotkey, count);
      btn.addEventListener('click', () => {
        this.pickedTower = this.pickedTower === type ? null : type;
        this.actions.onPickTower(this.pickedTower);
        this.update();
      });
      this.buildBar.appendChild(btn);
    });
  }

  update(): void {
    const s = this.game.state;
    // moon-board F0-3: the banner follows game.state.wave itself (events are a fast path, not the only one).
    if (s.wave < this._bannerWave) {            // restart: clear any stale banner, show again from wave 1
      this._bannerWave = s.wave;
      if (this._bannerTimer) { clearTimeout(this._bannerTimer); this._bannerTimer = null; }
      this.waveBanner.style.display = 'none';
    } else if (s.wave > this._bannerWave && s.wave > 0) {
      this.showWaveBanner(s.wave);
    }
    const phase = s.phase;

    // Top bar dirty checks
    const goldStr = `Gold: ${s.gold}`;
    if (this._lastGold !== goldStr) { this.goldEl.textContent = goldStr; this._lastGold = goldStr; }
    const coresStr = `Cores: ${s.cores ?? 0}`;
    if (this._lastCores !== coresStr) { this.coresEl.textContent = coresStr; this._lastCores = coresStr; }

    const ratio = s.spireMaxHp > 0 ? s.spireHp / s.spireMaxHp : 0;
    const ratioClamped = Math.max(0, Math.min(1, ratio));
    this.hpFill.style.width = `${ratioClamped * 100}%`;

    const hpTextStr = `HP ${s.spireHp}/${s.spireMaxHp}`;
    if (this._lastHpText !== hpTextStr) { this.hpText.textContent = hpTextStr; this._lastHpText = hpTextStr; }

    const waveStr = s.phase === 'wave'
      ? `Wave ${s.wave} (${s.enemies.length} left)`
      : `Wave ${s.wave}`;
    if (this._lastWave !== waveStr) { this.waveEl.textContent = waveStr; this._lastWave = waveStr; }

    const speedStr = `Speed ${this.speed}x`;
    if (this._lastSpeed !== speedStr) { this.speedEl.textContent = speedStr; this._lastSpeed = speedStr; }

    this.pauseBtn.textContent = this.paused ? 'Resume' : 'Pause';
    this.pauseBtn.style.background = this.paused ? '#e55' : '';
    this.pauseBtn.style.color = this.paused ? '#fff' : '';

    for (let i = 0; i < this.speedBtns.length; i++) {
      const v = i + 1;
      const btn = this.speedBtns[i];
      const active = this.speed === v;
      btn.style.fontWeight = active ? 'bold' : 'normal';
      btn.style.background = active ? '#4a90d9' : '';
      btn.style.color = active ? '#fff' : '';
    }

    // Next wave card: rebuild only when its inputs change.
    const preview = this.game.nextWavePreview();
    const counter = ELEMENT_COUNTER[preview.element];
    const nextWaveSig = `${preview.wave}|${preview.element}|${preview.count}|${s.grid.path.length}`;
    if (this._nextWaveSig !== nextWaveSig) {
      const col = hexColor(preview.element);   // feel-v1: the incoming element on the button you press
      this.startWaveBtn.style.boxShadow = `inset 0 -3px 0 ${col}`;
      this.startWaveBtn.title = `Next: ${preview.element} ×${preview.count}, weak to ${counter}`;
      this.nextWaveCard.innerHTML = '';
      const title = document.createElement('div');
      title.textContent = `Next wave: ${preview.element} x${preview.count}`;
      const hint = document.createElement('div');
      hint.textContent = `weak to ${counter}`;
      hint.style.cssText = 'opacity:0.8;font-size:12px;';
      const pathLine = document.createElement('div');
      pathLine.textContent = `Path length: ${s.grid.path.length}`;
      pathLine.style.cssText = 'opacity:0.8;font-size:12px;';
      this.nextWaveCard.append(title, hint, pathLine);

      // R3-1: boss countdown line. F3-2: the sim's isBossWave is the rule (no copied 10), and the boss
      // wave itself says so instead of "Boss in 0".
      let nextBossWave = preview.wave;
      while (!isBossWave(nextBossWave)) nextBossWave++;
      const wavesUntilBoss = nextBossWave - preview.wave;
      const bossLine = document.createElement('div');
      bossLine.className = 'boss-line';
      bossLine.textContent = `Boss in ${wavesUntilBoss} (wave ${nextBossWave})`;
      bossLine.style.cssText = 'opacity:0.8;font-size:12px;';
      if (wavesUntilBoss === 0) {
        bossLine.style.color = '#ff5a3c';
        bossLine.style.fontWeight = 'bold';
        bossLine.textContent = 'BOSS WAVE';
      } else if (wavesUntilBoss <= 2) {
        bossLine.style.color = '#ffb020';
        bossLine.style.fontWeight = 'bold';
        bossLine.textContent = `BOSS IN ${wavesUntilBoss}`;
      }
      this.nextWaveCard.append(bossLine);

      this._nextWaveSig = nextWaveSig;
    }

    // Build bar: mutate only when affordability/picked/owned inputs change.
    const ownedSig = TOWER_TYPES.map((t) => s.towers.filter((x) => x.type === t).length).join(',');
    const buildBarSig = `${s.gold}|${this.pickedTower ?? ''}|${ownedSig}|${phase}`;
    if (this._buildBarSig !== buildBarSig) {
      Array.from(this.buildBar.children).forEach((btn, i) => {
        const type = TOWER_TYPES[i];
        const cost = (TD.towers as any)[type].cost;
        const affordable = s.gold >= cost;
        const el = btn as HTMLButtonElement;
        el.disabled = !affordable;
        el.style.opacity = affordable ? '1' : '0.4';

        const picked = this.pickedTower === type;
        if (picked) {
          el.style.border = '2px solid #ffd700';
          el.style.background = '#3a3a1a';
        } else {
          el.style.border = '';
          el.style.background = '';
        }

        const existingLabel = el.querySelector('[data-picked-label]');
        if (existingLabel) existingLabel.remove();
        if (picked) {
          const label = document.createElement('div');
          label.dataset.pickedLabel = '1';
          label.textContent = 'picked';
          label.style.cssText = 'font-size:10px;color:#ffd700;margin-top:2px;';
          el.appendChild(label);
        }

        const owned = s.towers.filter((t) => t.type === type).length;
        const countEl = el.querySelector('[data-count]') as HTMLElement | null;
        if (countEl) {
          countEl.textContent = owned > 0 ? `(x${owned})` : '';
        }
      });
      this._buildBarSig = buildBarSig;
    }

    this.pickedHint.style.display = this.pickedTower !== null ? 'block' : 'none';

    // Tower panel: rebuild only when its inputs change.
    const t = this.selectedTowerId !== null ? s.towers.find((x) => x.id === this.selectedTowerId) : null;
    const towerPanelSig = `${this.selectedTowerId}|${s.gold}|${s.cores ?? 0}|${s.towers.map((x) => x.type).join()}|${t ? t.type + ':' + t.level + ':' + t.kills + ':' + Math.round(t.damageDealt) + ':' + t.priority : ''}|${phase}`;
    if (this._towerPanelSig !== towerPanelSig) {
      this.renderTowerPanel();
      this._towerPanelSig = towerPanelSig;
    }

    const canStart = s.phase === 'build' || s.phase === 'shop';   // R1: Start Wave also skips the shop
    this.startWaveBtn.disabled = !canStart;
    this.startWaveBtn.style.opacity = canStart ? '1' : '0.4';
    this.renderShop();

    if (s.phase === 'gameover') {
      this.gameOverOverlay.style.display = 'flex';
      this.gameOverWave.textContent = `Wave reached: ${s.wave}`;
    } else {
      this.gameOverOverlay.style.display = 'none';
    }

    // Invalidate caches on phase transition so next frame always refreshes.
    if (this._lastPhase !== phase) {
      this._lastPhase = phase;
      this._nextWaveSig = null;
      this._buildBarSig = null;
      this._towerPanelSig = null;
    }
  }

  /** moon-board: show "HIVE CONTACT — WAVE n" for 2.5 s. Never blocks clicks. */
  showWaveBanner(wave: number): void {
    this._bannerWave = wave;
    this.showBanner(`HIVE CONTACT — WAVE ${wave}`, hexColor(elementForWave(wave)));   // feel-v1: the arriving element frames it
  }

  /** One banner, any text: wave contact, or path-plan's "route is final". */
  showBanner(text: string, border = ''): void {
    this.waveBanner.textContent = text;
    this.waveBanner.style.borderColor = border;   // F0-1: '' falls back to the sheet's neutral border
    this.waveBanner.style.transition = 'opacity 120ms ease-out';
    this.waveBanner.style.opacity = '0';
    this.waveBanner.style.display = 'block';
    // trigger reflow so the fade-in transition runs from 0.
    void this.waveBanner.offsetHeight;
    this.waveBanner.style.transition = 'opacity 120ms ease-out';
    this.waveBanner.style.opacity = '1';
    // F2-1: one tracked timer at a time (fade, then hide), so a re-show or restart never meets a stale callback.
    if (this._bannerTimer) clearTimeout(this._bannerTimer);
    this._bannerTimer = setTimeout(() => {
      this.waveBanner.style.transition = 'opacity 200ms ease-in';
      this.waveBanner.style.opacity = '0';
      this._bannerTimer = setTimeout(() => { this.waveBanner.style.display = 'none'; this._bannerTimer = null; }, 200);
    }, 2300);
  }

  /** R1: three offer cards while the shop is open; the first pick is free, later ones show their gold price. */
  private renderShop(): void {
    const s = this.game.state, open = s.phase === 'shop';   // empty shop still shows Reroll
    const cost = open ? pickCost(s) : 0, rc = open ? rerollCost(s) : 0;
    const sig = open ? `${s.shop.offers.map((o) => o.id + o.rarity).join()}|${cost}|${rc}|${s.gold}|${s.shop.dry}` : '';
    if (sig === this._shopSig) return;
    this._shopSig = sig;
    if (!open) this.shopShown = false;   // each shop starts closed
    this.shopPanel.style.display = open && this.shopShown ? 'flex' : 'none';
    this.shopBtn.style.display = open ? '' : 'none';
    this.shopPanel.replaceChildren(...(open ? [
      ...s.shop.offers.map((o, i) => {
        const b = document.createElement('button'), c = RARITY_COLOR[o.rarity];
        b.className = `shop-offer rarity-${o.rarity}`;
        b.disabled = s.gold < cost;
        b.style.cssText = `width:180px;padding:10px;text-align:left;background:#111722;color:#dde3ea;border:2px solid ${c};cursor:pointer;opacity:${b.disabled ? 0.45 : 1};`;
        b.innerHTML = `<div style="color:${c};font-size:11px;letter-spacing:2px">${o.rarity.toUpperCase()}</div>`
          + (o.name ? `<div style="color:${c};font-weight:bold;margin:4px 0">${o.name}</div>` : '')
          + `<div>${offerText(o, s.shop)}</div>`
          + (o.effect ? `<div style="font-size:11px;color:#c9b27a;margin-top:4px">${o.effect}</div>` : '')
          + `<div style="font-size:11px;margin-top:6px;color:#ffd700">${cost ? cost + 'g' : 'FREE'}</div>`;
        b.addEventListener('click', () => this.actions.onShopPick?.(i));
        return b;
      }),
      this.rerollButton(s.gold >= rc, rc),
      this.pityLine(s.shop.dry),
    ] : []));
  }

  /** Show or hide the drawer (towers, wall, next wave). Number keys build with it closed. */
  toggleFusionChart(show = this.fusionChart.style.display === 'none'): void {
    this.fusionChart.style.display = show ? '' : 'none';
    if (show) this.markChart();
    this.fusionBtn.classList.toggle('on', show);
  }

  /** fusion-v3 p1: outline every chart cell you hold both ingredients for (level, place and gold aside) */
  markChart(): void {
    const can = makeable(this.game);
    this.fusionChart.querySelectorAll<HTMLElement>('[data-tower],[data-tier3],[data-apex]').forEach((n) =>
      n.classList.toggle('can-make', can.has(n.dataset.tower ?? n.dataset.tier3 ?? n.dataset.apex ?? '')));
  }

  toggleDrawer(show = !this.drawerShown): void {
    this.drawerShown = show;
    this.drawer.style.display = show ? '' : 'none';
    this.drawerBtn.textContent = show ? 'Build ▴' : 'Build ▾';
  }

  /** Show or hide the open shop; does nothing outside the shop phase. */
  toggleShop(show = !this.shopShown): void {
    this.shopShown = show && this.game.state.phase === 'shop';
    this._shopSig = null;
    this.renderShop();
  }

  /** R2-2: shops since the last Rare; amber two short of pity, gold when the next shop guarantees one. */
  private pityLine(dry: number): HTMLDivElement {
    const d = document.createElement('div'), p = SD.pityAfter;
    d.id = 'shop-pity';
    d.textContent = `Pity: ${dry}/${p} shops without a rare`;
    d.style.cssText = `font-size:11px;margin-top:4px;color:${dry >= p ? '#ffd700' : dry >= p - 2 ? '#ffb020' : '#9aa4b2'};`;
    return d;
  }

  /** R1: "Reroll 20g" beside the cards. */
  private rerollButton(ok: boolean, cost: number): HTMLButtonElement {
    const b = document.createElement('button');
    b.id = 'shop-reroll';
    b.disabled = !ok;
    b.style.cssText = `align-self:center;padding:8px 10px;background:#111722;color:#dde3ea;border:1px solid #2a3140;opacity:${ok ? 1 : 0.45};`;
    b.innerHTML = `Reroll<br><span style="color:#ffd700;font-size:11px">${cost}g</span>`;
    b.addEventListener('click', () => this.actions.onShopReroll?.());
    return b;
  }

  onEvents(evs: any[]): void {
    if (evs?.some((e) => ['fuse', 'sell', 'build'].includes(e?.t)) && this.fusionChart?.style.display !== 'none') this.markChart();   // fusion-v3 p1
    for (const ev of evs || []) {
      if (ev && ev.t === 'waveStart' && typeof ev.wave === 'number' && ev.wave > this._bannerWave) this.showWaveBanner(ev.wave);
      if (ev && ev.t === 'pathFinal') this.showBanner('THE HIVE HAS DUG IN — THE ROUTE IS FINAL');
      if (ev && ev.t === 'leak') this.hpBar.animate?.([{ boxShadow: '0 0 14px 4px #ff3333', borderColor: '#ff5555' }, { boxShadow: 'none' }], 450);   // feel-v1
      if (ev && ev.t === 'interest') this.pushToast(`+${ev.amount}g interest`, '#ffd700');   // R1
      if (ev && ev.t === 'core') this.pushToast('+1 Core', '#ff3b6b');                       // fusion-v2 p1
      if (ev && ev.t === 'fuse' && ev.tier === 4) this.showBanner(`APEX ONLINE — ${gradedName((FD.towers as any)[ev.type]?.name ?? ev.type, ev.grade)}`, '#ffd700');   // p2
      else if (ev && ev.t === 'fuse' && ev.grade) this.pushToast(`${gradedName((FD.towers as any)[ev.type]?.name ?? ev.type, ev.grade)}!`, ev.grade > 1 ? '#ffd700' : '#c8dcff');   // fusion-v3
      if (ev && ev.t === 'spawnBoss') this.showBanner('THE HIVE SOVEREIGN IS IN THE LANE — IT CARRIES A CORE', '#ff3b6b');
      if (ev && (ev.t === 'kill' || ev.t === 'gold')) {
        const amount = ev.t === 'kill' ? (ev.gold ?? 0) : (ev.amount ?? ev.gold ?? 0);
        if (amount <= 0) continue; // F2-4: toast gains only
        this.pushToast(`+${amount}g`, ev.element ? hexColor(ev.element as Element) : '#ffd700');
      }
    }
    this.update();
  }

  private pushToast(text: string, color: string): void {
    while (this.toastContainer.children.length >= 6) {
      const first = this.toastContainer.firstChild;
      if (first) this.toastContainer.removeChild(first);
    }
    const toast = document.createElement('div');
    toast.textContent = text;
    toast.style.cssText = `color:${color};font-weight:bold;opacity:1;transition:opacity 900ms ease-out;`;
    this.toastContainer.appendChild(toast);
    requestAnimationFrame(() => {
      toast.style.opacity = '0';
    });
    setTimeout(() => {
      if (toast.parentNode) toast.parentNode.removeChild(toast);
    }, 900);
  }

  private renderTowerPanel(): void {
    const id = this.selectedTowerId;
    if (id === null) { this.towerPanel.style.display = 'none'; return; }
    const t = this.game.state.towers.find((x) => x.id === id);
    if (!t) { this.towerPanel.style.display = 'none'; this.selectedTowerId = null; return; }
    this.towerPanel.style.display = 'block';
    this.towerPanel.innerHTML = '';

    const isBase = !!(TD.towers as any)[t.type];
    const isFusedTower = !isBase;
    const baseInfo = (TD.towers as any)[t.type] ?? (FD.towers as any)[t.type];
    const name = baseInfo?.name ?? t.type;
    const role = baseInfo?.role ?? '';
    const signature = baseInfo?.signature ?? '';
    const lore = baseInfo?.lore ?? '';

    const nameLine = document.createElement('div');
    nameLine.textContent = isFusedTower ? `${gradedName(name, t.grade)} Fused Lv${t.level}` : `${name} Lv${t.level}`;
    this.towerPanel.appendChild(nameLine);

    const roleLine = document.createElement('div');
    roleLine.textContent = role;
    this.towerPanel.appendChild(roleLine);

    const sigLine = document.createElement('div');
    sigLine.textContent = signature;
    this.towerPanel.appendChild(sigLine);

    // fusion-v3 p2: plain numbers — what this tower actually does, at this level and grade.
    const statBox = document.createElement('div');
    statBox.className = 'stat-lines';
    for (const line of statLines(t.type, t.level, t.grade ?? 0)) {
      const sl = document.createElement('div');
      sl.textContent = line;
      statBox.appendChild(sl);
    }
    this.towerPanel.appendChild(statBox);

    const dpsLine = document.createElement('div');
    dpsLine.textContent = `DPS (one target): ${towerDps(t.type, t.level).toFixed(1)}`;
    this.towerPanel.appendChild(dpsLine);

    const statsLine = document.createElement('div');
    statsLine.textContent = `Damage dealt: ${Math.round(t.damageDealt)} · Kills: ${t.kills}`;
    this.towerPanel.appendChild(statsLine);

    // upgrade line
    const up = upgradePreview(this.game, id);
    const upgradeLine = document.createElement('div');
    if (up === null) {
      upgradeLine.textContent = 'Max level';
    } else {
      upgradeLine.textContent = `Upgrade ${up.cost}g: damage ${r1(up.damage[0])} → ${r1(up.damage[1])}, range ${r1(up.range[0])} → ${r1(up.range[1])}`;
    }
    this.towerPanel.appendChild(upgradeLine);

    const uc = this.game.upgradeCost(id);
    const upgradeBtn = document.createElement('button');
    upgradeBtn.textContent = uc !== null ? `Upgrade (${uc})` : 'Max level';
    upgradeBtn.disabled = uc === null || this.game.state.gold < (uc ?? 0);
    upgradeBtn.addEventListener('click', () => this.actions.onUpgrade(id));
    this.towerPanel.appendChild(upgradeBtn);

    const sellBtn = document.createElement('button');
    sellBtn.textContent = `Sell (${this.game.sellValue(id)})`;
    sellBtn.addEventListener('click', () => this.actions.onSell(id));
    this.towerPanel.appendChild(sellBtn);

    const prioBtn = document.createElement('button');
    prioBtn.textContent = `Priority: ${t.priority}`;
    prioBtn.addEventListener('click', () => this.actions.onCyclePriority(id));
    this.towerPanel.appendChild(prioBtn);

    // fusion-v2 p3: class synergy (towers sharing this attack type)
    const cls = classOf(t.type), n = classCount(this.game.state, cls), pct = (k: number) => Math.round((synergyFor(k) - 1) * 100);
    const synLine = document.createElement('div');
    synLine.className = 'synergy-line';
    synLine.textContent = `${className(cls)} class: ${n} on the field · +${pct(n)}% damage` + (pct(n + 1) > pct(n) ? ` (1 more: +${pct(n + 1)}%)` : '');
    synLine.style.cssText = 'opacity:0.8;font-size:12px;';
    this.towerPanel.appendChild(synLine);
    if (t.grade) {   // fusion-v3 p0: the grade's lifetime bonus
      const gl = document.createElement('div');
      gl.className = 'grade-line';
      gl.textContent = `${gradedName('', t.grade).trim()} fusion: +${Math.round((gradeMult(t.grade) - 1) * 100)}% damage for life`;
      gl.style.cssText = `font-size:12px;color:${t.grade > 1 ? '#ffd700' : '#c8dcff'};`;
      this.towerPanel.appendChild(gl);
    }

    // Fusion options: base + base (tier 2), base + tier 2 either way (tier 3, p1), tier 3 + tier 3 (Apex, p2)
    const tier = tierOf(t.type);
    if (tier < 4) {
      const neighbours = this.game.state.towers.filter((n) =>
        Math.abs(n.tile.tx - t.tile.tx) + Math.abs(n.tile.ty - t.tile.ty) === 1
      );
      let any = false;
      for (const n of neighbours) {
        const t3 = fusion3Result(t.type, n.type), apex = tier === 3 ? apexResult(t.type, n.type) : null;
        const result = apex ?? t3 ?? (isBase && tierOf(n.type) === 1 ? fusionResult(t.type, n.type) : null);
        if (!result) continue;
        any = true;
        const c = this.game.canFuse(t.id, n.id);
        const nd = (TD.towers as any)[n.type] ?? (FD.towers as any)[n.type];
        const rd = (FD.towers as any)[result];
        const hint = fuseHint(this.game, t.id, n.id);
        const btn = document.createElement('button');
        btn.dataset.fuse = '1';
        btn.textContent = `Fuse with ${nd.name} → ${gradedName(rd.name, c.grade)} (${apex ? `${FD.apexCost}g + ${FD.apexCores} Cores` : t3 ? `${FD.fuseCost3}g + 1 Core` : `${FD.fuseCost}g`}) · ${hint.text}`;
        btn.disabled = !hint.ok;
        btn.title = c.ok ? '' : (c.reason ?? '');
        btn.addEventListener('click', () => {
          if (this.actions.onFuse) this.actions.onFuse(t.id, n.id);
          this.setSelectedTower(t.id);
        });
        this.towerPanel.appendChild(btn);
      }
      if (tier >= 2 && !any) {
        const next = document.createElement('div');
        next.textContent = tier === 2
          ? `Tier 3: fuse with an adjacent base tower, both Lv${FD.fuseMinLevel}+, for ${FD.fuseCost3}g + 1 Core`
          : `Apex: fuse with an adjacent tier-3 tower from another tier-2, both Lv${FD.fuseMinLevel}+, for ${FD.apexCost}g + ${FD.apexCores} Cores (one per run)`;
        this.towerPanel.appendChild(next);
      }
    } else {
      const fusedLine = document.createElement('div');
      fusedLine.textContent = 'Fused towers cannot fuse again';
      this.towerPanel.appendChild(fusedLine);
    }

    // Fusion rules details
    const rulesDetails = document.createElement('details');
    const rulesSummary = document.createElement('summary');
    rulesSummary.textContent = 'Fusion rules';
    rulesDetails.appendChild(rulesSummary);
    const rulesText = document.createElement('div');
    rulesText.textContent = fusionRulesText();
    rulesDetails.appendChild(rulesText);
    const recipes = recipeList();
    for (const r of recipes) {
      const line = document.createElement('div');
      line.textContent = `${r.a} + ${r.b} → ${r.result} (${r.role})`;
      rulesDetails.appendChild(line);
    }
    this.towerPanel.appendChild(rulesDetails);

    // Lore details
    const loreDetails = document.createElement('details');
    const loreSummary = document.createElement('summary');
    loreSummary.textContent = 'Lore';
    loreDetails.appendChild(loreSummary);
    const loreP = document.createElement('p');
    loreP.textContent = lore;
    loreDetails.appendChild(loreP);
    this.towerPanel.appendChild(loreDetails);
  }

  setSelectedTower(id: number | null): void {
    this.selectedTowerId = id;
    this._towerPanelSig = null;
    this.update();
  }

  /** R2: gold border while wall mode is on. */
  setWallMode(on: boolean): void {
    this.wallOn = on;
    this.wallBtn.style.border = on ? '2px solid #ffd700' : '';
    this.wallBtn.style.background = on ? '#3a3a1a' : '';
    this.drawWallBtn();
  }

  /** R2-5: the tile under the cursor; in wall mode the button says what a click there does. */
  setWallCursor(tc: TileCoord | null): void {
    this.wallTile = tc;
    this.drawWallBtn();
  }

  private drawWallBtn(): void {
    const g = this.game.state.grid, tc = this.wallTile, cost = (gameData as { wallCost: number }).wallCost;
    const sell = this.wallOn && !!tc && inBounds(g, tc) && g.tiles[tileIndex(g, tc)] === 'wall';
    const [gold, hint] = sell ? [Math.floor(cost * TD.sellRefund), 'click to sell'] : [cost, this.wallOn ? 'click to build' : '5'];
    this.wallBtn.innerHTML = `Wall<br>${gold}<br><span style="font-size:10px;opacity:0.7">${hint}</span>`;
  }

  setPickedTower(type: TowerType | null): void {
    this.pickedTower = type;
    this._buildBarSig = null;
    this.update();
  }

  /** R1-3: short toast for a rejected wall placement (reason from canPlaceWall). */
  showWallHint(reason?: string): void {
    this.pushToast(reason ?? 'cannot place wall', '#ff8833');
  }
}

/** One decimal, no trailing ".0" noise from float maths (46.800000001 -> 46.8, 40 -> 40). */
export function r1(x: number): number { return Math.round(x * 10) / 10; }

/** fusion-v2: the recipe matrix. Row x column = the tower two adjacent Lv3+ towers make; the gold diagonal is pure. */
function buildFusionChart(): HTMLElement {
  const { bases, cells } = fusionGrid(), el = (tag: string, css: string, text = '') => {
    const n = document.createElement(tag); n.style.cssText = css; n.textContent = text; return n;
  };
  const panel = el('div', 'display:none;position:absolute;top:56px;right:12px;padding:10px 12px;border-radius:8px;z-index:20;max-width:560px;max-height:calc(100vh - 80px);overflow-y:auto;');   // fusion-v3 p1: three grids scroll
  panel.id = 'fusion-chart'; panel.className = 'td-glass';
  panel.append(el('div', 'font-weight:bold;margin-bottom:4px;', 'Fusion chart'),
    el('div', 'font-size:11px;opacity:.75;margin-bottom:8px;', `Two adjacent towers, both Lv${FD.fuseMinLevel}+, ${FD.fuseCost}g. Pure fusions (gold) push one element further. Fuse both at Lv4 for a Veteran (+25%), Lv5 for an Elite (+50%); the lower level decides.`));
  const grid = el('div', `display:grid;grid-template-columns:auto repeat(${bases.length},1fr);gap:4px;font-size:11px;`);
  const head = (b: typeof bases[0]) => el('div', `padding:4px;font-weight:bold;color:${hexColor(b.element as Element)};`, b.name);
  grid.append(el('div', ''), ...bases.map(head));
  bases.forEach((b, i) => {
    grid.append(head(b));
    for (const c of cells[i]) {
      const n = el('div', `padding:4px;border-radius:4px;background:rgba(255,255,255,.05);border:1px solid ${c.pure ? '#ffd700' : 'rgba(255,255,255,.12)'};`);
      n.dataset.tower = c.id; n.title = `${c.signature}\n${statLines(c.id as TowerType, 1).join('\n')}`;
      n.append(el('div', 'font-weight:bold;', c.name), el('div', 'opacity:.7;', c.role));
      grid.append(n);
    }
  });
  panel.append(grid);
  // fusion-v2 p1: tier 3 = a tier-2 tower + an adjacent base tower + one Core
  panel.append(el('div', 'font-weight:bold;margin:10px 0 4px;', 'Tier 3'),
    el('div', 'font-size:11px;opacity:.75;margin-bottom:6px;', `A tier-2 tower + an adjacent base tower, both Lv${FD.fuseMinLevel}+, ${FD.fuseCost3}g + 1 Core (every boss drops one).`));
  // fusion-v3 p1: a grid, tier-2 towers down the side and the bases across, like the tier-2 chart
  const t3 = tier3Grid(), g3 = el('div', `display:grid;grid-template-columns:auto repeat(${t3.cols.length},1fr);gap:3px;font-size:11px;`);
  g3.append(el('div', ''), ...t3.cols.map((c) => el('div', `padding:3px;font-weight:bold;color:${hexColor(c.element as Element)};`, c.name)));
  t3.rows.forEach((r, i) => {
    g3.append(el('div', 'padding:3px;font-weight:bold;opacity:.85;', r.name));
    for (const c of t3.cells[i]) g3.append(c ? chartCell(el, c, 'tier3') : el('div', 'padding:3px;opacity:.25;text-align:center;', '·'));
  });
  panel.append(g3);
  // fusion-v2 p2: Apex = two tier-3 towers from different tier-2 towers + two Cores, one per run
  panel.append(el('div', 'font-weight:bold;margin:10px 0 4px;', 'Apex'),
    el('div', 'font-size:11px;opacity:.75;margin-bottom:6px;', `Two adjacent tier-3 towers from different tier-2 towers, both Lv${FD.fuseMinLevel}+, ${FD.apexCost}g + ${FD.apexCores} Cores. One per run. The element most common across both picks the family; the first tower's delivery picks the form (line: rail, bolt; area: the rest).`));
  // fusion-v3 p1: a grid, the dominant element down the side, the first tower's form across; each cell shows one pair that makes it
  const ax = apexGrid(), ga = el('div', 'display:grid;grid-template-columns:auto 1fr 1fr;gap:3px;font-size:11px;');
  ga.append(el('div', ''), el('div', 'padding:3px;font-weight:bold;', 'Area (chain, shell, pulse first)'), el('div', 'padding:3px;font-weight:bold;', 'Line (rail, bolt first)'));
  ax.rows.forEach((e, i) => {
    ga.append(el('div', `padding:3px;font-weight:bold;text-transform:capitalize;color:${hexColor(e as Element)};`, e));
    for (const c of ax.cells[i]) { const n = chartCell(el, c, 'apex'); n.append(el('div', 'opacity:.55;font-size:10px;', `e.g. ${c.example}`)); ga.append(n); }
  });
  panel.append(ga);
  // fusion-v2 p3: class synergy
  panel.append(el('div', 'font-weight:bold;margin:10px 0 4px;', 'Class synergy'),
    el('div', 'font-size:11px;opacity:.75;', `Towers that share an attack type (${Object.values(FD.classes).join(', ')}) deal ${SYN_TEXT} damage with 2 / 3 / 4+ on the field.`));
  return panel;
}

/** fusion-v3 p1: one recipe cell in a chart grid; `data-<kind>` carries the tower id (the HUD marks what you can make) */
function chartCell(el: (t: string, css: string, text?: string) => HTMLElement, c: { id: string; name: string; role: string; signature: string }, kind: string): HTMLElement {
  const n = el('div', 'padding:3px;border-radius:4px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.12);');
  n.dataset[kind] = c.id; n.title = `${c.role}: ${c.signature}\n${statLines(c.id as TowerType, 1).join('\n')}`;
  n.append(el('div', 'font-weight:bold;', c.name), el('div', 'opacity:.7;', c.role));
  return n;
}

function hexColor(el: Element): string {
  const map: Record<Element, string> = {
    lightning: '#b48cff',
    ice: '#6fe3ff',
    fire: '#ff8a3d',
    physical: '#b8c0cc',
  };
  return map[el];
}

/** juice-v1: volume, mute, shake and reduced motion; every control writes through setJuice and follows onJuice
 *  (so the M key and the panel never disagree). */
const HUD_CSS = `
.td-glass{background:rgba(10,14,22,.72);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);border-bottom:1px solid rgba(120,170,255,.14)}
.td-hud button{background:rgba(255,255,255,.05);color:#d6e1f0;border:1px solid rgba(160,190,230,.22);border-radius:6px;padding:4px 10px;font:12px ui-monospace,Menlo,monospace;cursor:pointer;transition:background .12s,border-color .12s}
.td-hud button:hover:not(:disabled){background:rgba(79,209,255,.16);border-color:rgba(79,209,255,.55)}
.td-hud button:disabled{opacity:.45;cursor:default}
#fusion-chart .can-make{border-color:#4fd1ff!important;box-shadow:0 0 6px rgba(79,209,255,.55)}
.td-hud .settings-panel,#shop-panel{background:rgba(10,14,22,.86)!important;backdrop-filter:blur(8px);border:1px solid rgba(120,170,255,.2)!important;border-radius:8px}
`;

export function settingsPanel(): HTMLDivElement {
  const p = document.createElement('div');
  p.className = 'settings-panel';
  p.style.cssText = 'display:none;padding:8px 12px;background:#1a1a1a;border:1px solid #333;margin:8px;font-size:12px;';
  const row = (label: string, input: HTMLInputElement) => {
    const l = document.createElement('label');
    l.style.cssText = 'display:flex;gap:8px;align-items:center;margin:4px 0;';
    l.append(input, label);
    p.appendChild(l);
    return input;
  };
  const box = (k: 'muted' | 'shake' | 'reduceMotion', label: string) => {
    const i = document.createElement('input');
    i.type = 'checkbox';
    i.dataset.k = k;
    i.addEventListener('change', () => setJuice({ [k]: i.checked } as Partial<JuiceSettings>));
    return row(label, i);
  };
  const vol = document.createElement('input');
  vol.type = 'range'; vol.min = '0'; vol.max = '1'; vol.step = '0.05'; vol.dataset.k = 'volume';
  vol.addEventListener('input', () => setJuice({ volume: +vol.value }));
  row('Volume', vol);
  const boxes = [box('muted', 'Mute (M)'), box('shake', 'Screen shake'), box('reduceMotion', 'Reduce motion')];
  const sync = (s: JuiceSettings) => { vol.value = String(s.volume); for (const b of boxes) b.checked = !!s[b.dataset.k as 'muted']; };
  sync(juice);
  onJuice(sync);
  return p;
}
