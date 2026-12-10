// Elemental Spire — shared contract. Every module depends on this file; change it deliberately.
// The sim is pure TypeScript: no DOM, no three.js, no Math.random (use Rng), deterministic for a seed.

export type Element = 'lightning' | 'ice' | 'fire' | 'physical';
/** Rotation order. Each element deals 2x to the NEXT one in this list (wrapping), 0.5x to itself. */
export const ELEMENT_ORDER: readonly Element[] = ['lightning', 'ice', 'fire', 'physical'];

export interface Vec2 { x: number; y: number }      // world units on the ground plane; 1 tile = 1 unit
export interface TileCoord { tx: number; ty: number } // integer tile indices; tile (tx,ty) has its centre at (tx+0.5, ty+0.5)

export type TileKind = 'empty' | 'path' | 'spire' | 'spawn' | 'rock' | 'wall';   // R2: 'wall' slows, never routes

export interface GridState {
  width: number;
  height: number;
  tiles: TileKind[];         // row-major, index = ty * width + tx
  spire: TileCoord;          // centre tile
  /** Ordered tile list from the spawn (index 0) to the tile adjacent to the spire (last). 4-connected, no repeats. */
  path: TileCoord[];
  /** Same route as world-space waypoints at tile centres, ending at the spire centre. */
  waypoints: Vec2[];
  /** Cumulative distance along waypoints; pathLength = last entry. */
  cumulative: number[];
  pathLength: number;
  /** path-plan: planned tiles not yet revealed, in reveal order; route[0] joins the path next (4-adjacent to path[0]). */
  route: TileCoord[];
}

export type EnemyKind = 'swarmer' | 'runner' | 'brute' | 'boss';   // fusion-v2 p1: one boss on every boss wave; it drops a Core

export interface Enemy {
  id: number;
  kind: EnemyKind;
  element: Element;
  hp: number;
  maxHp: number;
  armor: number;             // flat damage reduction per hit (min 1 damage after armor)
  baseSpeed: number;         // tiles per second
  distance: number;          // distance travelled along the path (0 = spawn)
  pos: Vec2;                 // derived from distance each step
  slowFactor: number;        // 1 = no slow; 0.4 = moving at 40% speed
  slowUntil: number;         // sim time (s) when the slow ends
  burnDps: number;           // fire damage per second while burning
  burnUntil: number;
  shred: number;             // armor removed by physical hits (armor used = max(0, armor - shred))
  reward: number;            // gold on kill
  xp: number;                // player XP on kill
  leakDamage: number;        // spire HP lost if it reaches the end
  alive: boolean;
  leaked: boolean;
}

export type BaseTowerType = 'arc_coil' | 'frost_spire' | 'mortar' | 'ballista';
/** M2 fusion (2026-10-31): two adjacent base towers of different elements fuse into one dual tower. */
export type FusedTowerType = 'cryo_arc' | 'plasma_mortar' | 'rail_coil' | 'thermal_lance' | 'shatter_ballista' | 'siege_cannon'
  | 'stasis_field' | 'storm_pylon' | 'napalm_battery' | 'tandem_driver'   // fusion-v2: pure (two of one base tower)
  | Tier3TowerType | ApexTowerType;
/** fusion-v2 p2: tier 4 = two tier-3 towers from different tier-2 towers + two Cores (fusions.json apex). One per run. */
export type ApexTowerType = 'tesla_crown' | 'ion_lance' | 'absolute_zero' | 'glacial_spear' | 'sunfall' | 'solar_lance'
  | 'mountain_breaker' | 'godslayer';
/** fusion-v2 p1: tier 3 = a tier-2 tower + an adjacent base tower + one Core (fusions.json recipes3). */
export type Tier3TowerType = 'tempest_array' | 'glacier_lance' | 'ion_storm_battery' | 'starbreak_cannon' | 'cryo_railgun' | 'thermal_rail'
  | 'flux_reactor' | 'immolator' | 'hailstorm_driver' | 'permafrost_mortar' | 'thunderhead_cannon' | 'avalanche_cannon' | 'blizzard_pylon'
  | 'lance_pylon' | 'null_field' | 'thermal_shock_field' | 'cinder_battery' | 'inferno_cannon' | 'meteor_driver' | 'ion_driver';
export type TowerType = BaseTowerType | FusedTowerType;
export type TargetPriority = 'first' | 'last' | 'strongest' | 'weakest' | 'closest';

export interface Tower {
  id: number;
  type: TowerType;
  element: Element;
  tile: TileCoord;
  pos: Vec2;                 // tile centre
  level: number;             // 1..maxLevel (data/towers.json)
  cooldown: number;          // seconds until it may fire again
  priority: TargetPriority;
  kills: number;
  damageDealt: number;
  spent: number;             // gold invested (build + upgrades); sell refunds a share of this
  /** Fused towers only: the two elements, in fusions.json order. Each hit uses the one with the higher multiplier. */
  elements?: Element[];
  /** fusion-v2 kit towers: volleys fired so far (drives freezeEvery). */
  shots?: number;
  /** fusion-v3: fusion grade, 0 standard · 1 Veteran · 2 Elite (fusions.json grades), from the lower input level. */
  grade?: number;
}

/** A travelling shot (mortar shell, ballista bolt). Arc Coil and Frost Spire resolve instantly and have no projectile. */
export interface Projectile {
  id: number;
  towerId: number;
  element: Element;
  from: Vec2;
  to: Vec2;                  // ground target point (mortar) or target position at fire time (bolt)
  targetId: number;          // enemy id for homing bolts, -1 for ground-targeted shells
  speed: number;             // world units per second
  travelled: number;
  total: number;             // distance from -> to (re-measured each step for homing)
  damage: number;
  splashRadius: number;      // 0 = single target
  crit: boolean;
  /** Fused-tower shells only: on arrival towers.ts updateProjectiles hands them to fusion.ts resolveFusedShell. */
  fx?: 'plasma' | 'siege' | 'kit';
  /** fusion-v2 kit shots: this volley freezes what it hits. */
  freeze?: boolean;
}

/** fusion-v2: a burning patch of ground (Napalm Battery). Enemies inside keep a burn of `dps` topped up. */
export interface Hazard { towerId: number; at: Vec2; radius: number; dps: number; until: number }

export type Phase = 'build' | 'wave' | 'shop' | 'gameover';   // R1: 'shop' opens after each cleared wave

export type SimEvent =
  | { t: 'shot'; towerId: number; element: Element; from: Vec2; to: Vec2[] }      // arc chain = several points
  | { t: 'pulse'; towerId: number; element: Element; at: Vec2; radius: number }   // frost spire aura pulse
  | { t: 'hit'; enemyId: number; element: Element; at: Vec2; amount: number; crit: boolean; mult: number }
  | { t: 'explode'; element: Element; at: Vec2; radius: number }
  | { t: 'kill'; enemyId: number; towerId: number; at: Vec2; gold: number; xp: number; kind: EnemyKind }
  | { t: 'spawnBoss'; enemyId: number; wave: number }                             // fusion-v2 p1: the boss entered the lane
  | { t: 'leak'; enemyId: number; damage: number }
  | { t: 'spawn'; enemyId: number }
  | { t: 'waveStart'; wave: number; element: Element; count: number }
  | { t: 'waveEnd'; wave: number; bonus: number }
  | { t: 'gameOver'; wave: number }
  | { t: 'pathGrow'; added: number; length: number }                              // M2: the path grew at wave end
  | { t: 'pathFinal'; wave: number }                                              // path-plan: the route is fully revealed
  | { t: 'shopOpen'; wave: number; offers: number }                              // R1: the shop opened
  | { t: 'shopPick'; id: string; rarity: Rarity; cost: number }                  // R1: an offer was taken
  | { t: 'shopReroll'; cost: number }                                            // R1: offers replaced for gold
  | { t: 'interest'; amount: number }                                            // R1: wave-clear interest on unspent gold
  | { t: 'fuse'; towerId: number; removedId: number; type: TowerType; tier?: number; grade?: number }   // fusion-v3: grade 1/2 = Veteran/Elite · M2: two towers fused into towerId (p1: tier 3 spends a Core)
  | { t: 'core'; enemyId: number; at: Vec2; cores: number }                       // fusion-v2 p1: a boss dropped a Core
  | { t: 'build'; towerId: number; type: TowerType; at: Vec2 }                   // juice-v1: feel and sound only
  | { t: 'upgrade'; towerId: number; level: number; at: Vec2 }
  | { t: 'sell'; at: Vec2; refund: number }
  | { t: 'wall'; on: boolean; at: Vec2 }
  | { t: 'napalm'; at: Vec2; radius: number; duration: number };                 // fusion-v2: burning ground laid

/** One entry of a wave's spawn schedule. */
export interface SpawnEntry { at: number; kind: EnemyKind; element: Element; hpMult: number }

export interface WavePlan {
  wave: number;              // 1-based
  element: Element;          // dominant element of the wave
  spawns: SpawnEntry[];      // sorted by `at` (seconds since wave start)
  clearBonus: number;        // gold paid when the wave is cleared
}

export interface GameState {
  seed: number;
  time: number;              // sim seconds since game start
  phase: Phase;
  wave: number;              // last started wave (0 before the first)
  waveTime: number;          // seconds since current wave started
  plan: WavePlan | null;     // current wave's plan while phase === 'wave'
  spawnCursor: number;       // index into plan.spawns
  gold: number;
  spireHp: number;
  spireMaxHp: number;
  xp: number;                // M3 uses this; M1 just accumulates
  grid: GridState;
  enemies: Enemy[];
  towers: Tower[];
  projectiles: Projectile[];
  hazards?: Hazard[];        // fusion-v2 (optional: hand-built test states omit it)
  cores?: number;            // fusion-v2 p1: Cores held (one per boss kill; a tier-3 fusion spends one)
  apexBuilt?: boolean;       // fusion-v2 p2: an Apex was fused this run (one per run; selling it does not reopen it)
  nextId: number;
  shop: ShopState;           // R1
}

/** R1 shop. */
export type Rarity = 'common' | 'uncommon' | 'rare' | 'legendary';
export interface Offer {
  id: string; rarity: Rarity; target: string; stat: string; amount: number;
  legend?: string; name?: string; effect?: string;   // Legendary only
}
export interface ShopState {
  offers: Offer[];           // open offers while phase === 'shop'
  picks: number;             // offers taken in the open shop (the first is free)
  dry: number;               // shops in a row with no Rare or better (pity)
  legends: string[];         // Legendary ids taken this run (each once)
  mods: Record<string, Record<string, number>>;   // target ('arc_coil'…'spire') → stat → summed bonus
  rerolls: number;           // rerolls bought in the open shop (each costs rerollStep more)
}

export interface PlaceCheck { ok: boolean; reason?: string }
