import type { GridState, TileCoord, TileKind, Vec2 } from './types';
import type { Rng } from './rng';

const DIRS: ReadonlyArray<{ dx: number; dy: number }> = [
  { dx: 0, dy: -1 },
  { dx: 1, dy: 0 },
  { dx: 0, dy: 1 },
  { dx: -1, dy: 0 },
];

const MAX_ATTEMPTS = 200;

export interface GridConfig {
  width: number;
  height: number;
  pathLength: number;
  rockDensity: number;
}

/** Generate a full GridState using the provided RNG and config. */
export function generateGrid(rng: Rng, cfg: GridConfig): GridState {
  const { width, height, pathLength, rockDensity } = cfg;

  const spire: TileCoord = { tx: Math.floor(width / 2), ty: Math.floor(height / 2) };

  const path = generatePath(rng, width, height, spire, pathLength);

  const tiles: TileKind[] = new Array<TileKind>(width * height).fill('empty');

  tiles[spire.ty * width + spire.tx] = 'spire';

  for (let i = 0; i < path.length; i++) {
    const tc = path[i];
    tiles[tc.ty * width + tc.tx] = i === 0 ? 'spawn' : 'path';
  }

  placeRocks(rng, tiles, width, height, path, spire, rockDensity);

  const waypoints: Vec2[] = [];
  for (let i = 0; i < path.length; i++) {
    waypoints.push(tileCenter(path[i]));
  }
  waypoints.push(tileCenter(spire));

  const cumulative: number[] = [0];
  for (let i = 1; i < waypoints.length; i++) {
    const dx = waypoints[i].x - waypoints[i - 1].x;
    const dy = waypoints[i].y - waypoints[i - 1].y;
    cumulative.push(cumulative[i - 1] + Math.sqrt(dx * dx + dy * dy));
  }

  const totalLength = cumulative[cumulative.length - 1];

  return {
    width,
    height,
    tiles,
    spire,
    path,
    waypoints,
    cumulative,
    pathLength: totalLength,
    route: [],
  };
}

function inBoundsInner(width: number, height: number, tc: TileCoord): boolean {
  return tc.tx >= 1 && tc.tx < width - 1 && tc.ty >= 1 && tc.ty < height - 1;
}

function isAdjacent(a: TileCoord, b: TileCoord): boolean {
  return Math.abs(a.tx - b.tx) + Math.abs(a.ty - b.ty) === 1;
}

function generatePath(
  rng: Rng,
  width: number,
  height: number,
  spire: TileCoord,
  targetLength: number,
): TileCoord[] {
  let bestPath: TileCoord[] = [];

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const path = tryGrowPath(rng, width, height, spire, targetLength);
    if (path.length > bestPath.length) {
      bestPath = path;
    }
    if (path.length === targetLength) {
      return path;
    }
  }

  return bestPath;
}

function tryGrowPath(
  rng: Rng,
  width: number,
  height: number,
  spire: TileCoord,
  targetLength: number,
): TileCoord[] {
  const startCandidates = DIRS.map((d) => ({ tx: spire.tx + d.dx, ty: spire.ty + d.dy })).filter(
    (tc) => inBoundsInner(width, height, tc),
  );

  if (startCandidates.length === 0) return [];

  const start = rng.pick(startCandidates);
  const path: TileCoord[] = [start];

  for (let i = 1; i < targetLength; i++) {
    const last = path[path.length - 1];

    const candidates: TileCoord[] = [];
    for (const d of DIRS) {
      const tc: TileCoord = { tx: last.tx + d.dx, ty: last.ty + d.dy };

      if (!inBoundsInner(width, height, tc)) continue;
      if (tc.tx === spire.tx && tc.ty === spire.ty) continue;
      // grid F0-1: only the first path tile may touch the spire (spec: 'grows outward').
      if (Math.abs(tc.tx - spire.tx) + Math.abs(tc.ty - spire.ty) <= 1) continue;

      let alreadyInPath = false;
      for (let j = 0; j < path.length; j++) {
        if (path[j].tx === tc.tx && path[j].ty === tc.ty) {
          alreadyInPath = true;
          break;
        }
      }
      if (alreadyInPath) continue;

      let adjacentToNonConsecutive = false;
      for (let j = 0; j < path.length - 1; j++) {
        if (isAdjacent(tc, path[j])) {
          adjacentToNonConsecutive = true;
          break;
        }
      }
      if (adjacentToNonConsecutive) continue;

      candidates.push(tc);
    }

    if (candidates.length === 0) break;

    path.push(rng.pick(candidates));
  }

  path.reverse();
  return path;
}

function placeRocks(
  rng: Rng,
  tiles: TileKind[],
  width: number,
  height: number,
  path: TileCoord[],
  spire: TileCoord,
  rockDensity: number,
): void {
  const occupied = new Set<number>();

  addForbidden(occupied, width, height, spire);

  for (const tc of path) {
    addForbidden(occupied, width, height, tc);
  }

  const eligible: TileCoord[] = [];
  for (let ty = 0; ty < height; ty++) {
    for (let tx = 0; tx < width; tx++) {
      const idx = ty * width + tx;
      if (tiles[idx] !== 'empty') continue;
      if (occupied.has(idx)) continue;
      eligible.push({ tx, ty });
    }
  }

  if (eligible.length === 0) return;

  const emptyCount = tiles.filter((t) => t === 'empty').length;
  const rockCount = Math.min(Math.floor(rockDensity * emptyCount), eligible.length);

  if (rockCount <= 0) return;

  for (let i = 0; i < rockCount; i++) {
    const j = rng.intRange(i, eligible.length - 1);
    const tmp = eligible[i];
    eligible[i] = eligible[j];
    eligible[j] = tmp;

    const tc = eligible[i];
    tiles[tc.ty * width + tc.tx] = 'rock';
  }
}

function addForbidden(set: Set<number>, width: number, height: number, tc: TileCoord): void {
  const neighbors: TileCoord[] = [tc, ...DIRS.map((d) => ({ tx: tc.tx + d.dx, ty: tc.ty + d.dy }))];
  for (const n of neighbors) {
    if (n.tx >= 0 && n.tx < width && n.ty >= 0 && n.ty < height) {
      set.add(n.ty * width + n.tx);
    }
  }
}

export function tileIndex(grid: GridState, tc: TileCoord): number {
  return tc.ty * grid.width + tc.tx;
}

export function inBounds(grid: GridState, tc: TileCoord): boolean {
  return tc.tx >= 0 && tc.tx < grid.width && tc.ty >= 0 && tc.ty < grid.height;
}

export function getTile(grid: GridState, tc: TileCoord): TileKind {
  if (!inBounds(grid, tc)) return 'empty';
  return grid.tiles[tileIndex(grid, tc)];
}

export function tileCenter(tc: TileCoord): Vec2 {
  return { x: tc.tx + 0.5, y: tc.ty + 0.5 };
}

export function worldToTile(grid: GridState, v: Vec2): TileCoord | null {
  const tx = Math.floor(v.x);
  const ty = Math.floor(v.y);
  if (tx < 0 || tx >= grid.width || ty < 0 || ty >= grid.height) return null;
  return { tx, ty };
}

export function positionAt(grid: GridState, distance: number): Vec2 {
  const d = Math.max(0, Math.min(distance, grid.pathLength));

  if (d <= 0) return { ...grid.waypoints[0] };
  if (d >= grid.pathLength) return { ...grid.waypoints[grid.waypoints.length - 1] };

  let i = 0;
  while (i < grid.cumulative.length - 1 && grid.cumulative[i + 1] <= d) {
    i++;
  }

  const segStart = grid.cumulative[i];
  const segEnd = grid.cumulative[i + 1];
  const segLen = segEnd - segStart;

  if (segLen < 1e-9) return { ...grid.waypoints[i] };

  const t = (d - segStart) / segLen;
  return {
    x: grid.waypoints[i].x + t * (grid.waypoints[i + 1].x - grid.waypoints[i].x),
    y: grid.waypoints[i].y + t * (grid.waypoints[i + 1].y - grid.waypoints[i].y),
  };
}

export function isBuildable(grid: GridState, tc: TileCoord): boolean {
  if (!inBounds(grid, tc)) return false;
  return grid.tiles[tileIndex(grid, tc)] === 'empty' && !isRouteTile(grid, tc);
}

/** R2: does `tc` touch (4-neighbour) a tile of one of `kinds`, or a planned route tile when `route` is set? */
export function touches(grid: GridState, tc: TileCoord, kinds: TileKind[], route = false): boolean {
  return DIRS.some(({ dx, dy }) => {
    const n = { tx: tc.tx + dx, ty: tc.ty + dy };
    return inBounds(grid, n) && (kinds.includes(grid.tiles[tileIndex(grid, n)]) || (route && isRouteTile(grid, n)));
  });
}

/** R2: speed factor at world point `p`: `slow` when its tile touches any wall (once, never stacked), else 1. */
export const wallFactor = (grid: GridState, p: Vec2, slow: number): number =>
  touches(grid, { tx: Math.floor(p.x), ty: Math.floor(p.y) }, ['wall']) ? slow : 1;

/** path-plan: is `tc` a planned, not yet revealed route tile? */
export function isRouteTile(grid: GridState, tc: TileCoord): boolean {
  if (!inBounds(grid, tc)) return false;
  return grid.route.some((r) => r.tx === tc.tx && r.ty === tc.ty);
}

export function distanceField(grid: GridState): number[] {
  const size = grid.width * grid.height;
  const dist: number[] = new Array<number>(size).fill(Number.POSITIVE_INFINITY);

  if (!inBounds(grid, grid.spire)) return dist;

  const start = tileIndex(grid, grid.spire);
  if (start < 0 || start >= size) return dist;

  dist[start] = 0;
  const queue: TileCoord[] = [grid.spire];
  let head = 0;

  while (head < queue.length) {
    const cur = queue[head++];
    const curDist = dist[tileIndex(grid, cur)];

    for (const d of DIRS) {
      const nc: TileCoord = { tx: cur.tx + d.dx, ty: cur.ty + d.dy };
      if (!inBounds(grid, nc)) continue;

      const idx = tileIndex(grid, nc);
      if (dist[idx] !== Number.POSITIVE_INFINITY) continue;

      const kind = grid.tiles[idx];
      if (kind === 'rock') continue;
      if (kind !== 'empty' && kind !== 'path' && kind !== 'spawn') continue;

      dist[idx] = curDist + 1;
      queue.push(nc);
    }
  }

  return dist;
}

export function isOnPath(grid: GridState, tc: TileCoord): boolean {
  if (!inBounds(grid, tc)) return false;
  const kind = grid.tiles[tileIndex(grid, tc)];
  return kind === 'path' || kind === 'spawn' || kind === 'spire';
}

function findPathIndex(grid: GridState, tc: TileCoord): number {
  for (let i = 0; i < grid.path.length; i++) {
    const p = grid.path[i];
    if (p.tx === tc.tx && p.ty === tc.ty) return i;
  }
  return -1;
}

export function distanceToSpire(grid: GridState, tc: TileCoord): number {
  if (!inBounds(grid, tc)) return Infinity;

  const kind = grid.tiles[tileIndex(grid, tc)];
  if (kind === 'spire') return 0;
  if (kind !== 'path' && kind !== 'spawn') return Infinity;

  const idx = findPathIndex(grid, tc);
  if (idx < 0) return Infinity;

  return grid.pathLength - grid.cumulative[idx];
}

export function tileVariant(grid: GridState, tc: TileCoord, variants: number): number {
  const v = Math.floor(variants);
  if (!Number.isFinite(v) || v <= 0) return 0;

  const x = tc.tx | 0;
  const y = tc.ty | 0;
  const w = grid.width | 0;

  let h = (Math.imul(x, 0x9e3779b1) + Math.imul(y, 0x85ebca6b) + Math.imul(w, 0xc2b2ae35)) | 0;
  h = (Math.imul(h, 0x9e3779b1) + 0x85ebca6b) | 0;
  h = (Math.imul(h, 0xc2b2ae35) + 0x9e3779b1) | 0;

  return (h >>> 0) % v;
}

/**
 * R3-2: Returns the 4-neighbor of `tc` whose distance-field value is smallest
 * (the next step toward the spire), or null if `tc` is blocked, out of bounds,
 * or unreachable. Pure and deterministic; no new state.
 */
/**
 * Next step toward the spire. Pass a precomputed `df` (distanceField(grid)) when stepping many enemies per tick:
 * then each call is O(1); without it, each call runs the BFS.
 */
export function flowDirection(grid: GridState, tc: TileCoord, df: number[] = distanceField(grid)): TileCoord | null {
  if (!inBounds(grid, tc)) return null;

  const cur = df[tileIndex(grid, tc)];
  if (!Number.isFinite(cur)) return null;

  let best: TileCoord | null = null;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const d of DIRS) {
    const nc: TileCoord = { tx: tc.tx + d.dx, ty: tc.ty + d.dy };
    if (!inBounds(grid, nc)) continue;
    const nd = df[tileIndex(grid, nc)];
    if (nd < bestDist) {
      bestDist = nd;
      best = nc;
    }
  }

  if (best === null || !Number.isFinite(bestDist) || bestDist >= cur) return null;
  return best;
}

/**
 * R3-3: Flood fill from `from` via 4-neighbor movement, skipping tiles whose
 * kind is in `blockedKinds` (default: 'rock' and 'spire'). Returns the set of
 * reachable tile indices (row-major). Pure and deterministic; no new state.
 */
export function floodFill(
  grid: GridState,
  from: TileCoord,
  blockedKinds: TileKind[] = ['rock', 'spire'],
): Set<number> {
  const blocked = new Set<TileKind>(blockedKinds);
  const result = new Set<number>();

  if (!inBounds(grid, from)) return result;

  const startIdx = tileIndex(grid, from);
  if (blocked.has(grid.tiles[startIdx])) return result;

  const queue: number[] = [startIdx];
  result.add(startIdx);
  let head = 0;

  while (head < queue.length) {
    const idx = queue[head++];
    const tx = idx % grid.width;
    const ty = Math.floor(idx / grid.width);

    for (const d of DIRS) {
      const ntx = tx + d.dx;
      const nty = ty + d.dy;
      if (ntx < 0 || ntx >= grid.width || nty < 0 || nty >= grid.height) continue;
      const nidx = nty * grid.width + ntx;
      if (result.has(nidx)) continue;
      if (blocked.has(grid.tiles[nidx])) continue;
      result.add(nidx);
      queue.push(nidx);
    }
  }

  return result;
}

/**
 * Extend the path at the SPAWN end (path[0]) by up to `n` tiles, one at a time.
 * Candidate: 4-neighbour of current spawn tile that is in the inner board, kind
 * 'empty', not in `blocked`, not 4-adjacent to the spire, and not 4-adjacent
 * to any path tile other than the current spawn tile. Pick with rng.pick among
 * candidates in DIRS order. Old spawn becomes 'path', new tile becomes path[0]
 * with kind 'spawn'. Stops early when no candidate. Rebuilds waypoints,
 * cumulative and pathLength. Returns number of tiles added (0..n). n<=0 adds
 * nothing and draws no random numbers.
 */
export function growPath(grid: GridState, rng: Rng, n: number, blocked: Set<number>): number {
  if (n <= 0) return 0;
  let added = 0;
  for (let step = 0; step < n; step++) {
    const spawn = grid.path[0];
    const candidates: TileCoord[] = [];
    for (const d of DIRS) {
      const tc: TileCoord = { tx: spawn.tx + d.dx, ty: spawn.ty + d.dy };
      if (!inBoundsInner(grid.width, grid.height, tc)) continue;
      const idx = tc.ty * grid.width + tc.tx;
      if (grid.tiles[idx] !== 'empty') continue;
      if (blocked.has(idx)) continue;
      // not 4-adjacent to the spire
      if (Math.abs(tc.tx - grid.spire.tx) + Math.abs(tc.ty - grid.spire.ty) <= 1) continue;
      // not 4-adjacent to any path tile other than the current spawn tile
      let adjacentToOtherPath = false;
      for (let i = 1; i < grid.path.length; i++) {
        const p = grid.path[i];
        if (Math.abs(tc.tx - p.tx) + Math.abs(tc.ty - p.ty) === 1) {
          adjacentToOtherPath = true;
          break;
        }
      }
      if (adjacentToOtherPath) continue;
      candidates.push(tc);
    }
    if (candidates.length === 0) break;
    const pick = rng.pick(candidates);
    const oldSpawnIdx = spawn.ty * grid.width + spawn.tx;
    grid.tiles[oldSpawnIdx] = 'path';
    const newIdx = pick.ty * grid.width + pick.tx;
    grid.tiles[newIdx] = 'spawn';
    grid.path.unshift({ tx: pick.tx, ty: pick.ty });
    added++;
  }
  rebuildRoute(grid);
  return added;
}

/** Recompute waypoints, cumulative and pathLength from grid.path (same as generateGrid). */
function rebuildRoute(grid: GridState): void {
  const w = grid.path.map(tileCenter);
  w.push(tileCenter(grid.spire));
  const c = [0];
  for (let i = 1; i < w.length; i++) c.push(c[i - 1] + Math.hypot(w[i].x - w[i - 1].x, w[i].y - w[i - 1].y));
  grid.waypoints = w;
  grid.cumulative = c;
  grid.pathLength = c[c.length - 1];
}

/**
 * path-plan (v1 R0): plan `n` route tiles beyond path[0] by depth-first search with backtracking, so the path can
 * never box itself in before it is revealed. Tiles stay 'empty' until revealPath moves them onto the path.
 * Many short tries beat few long ones: a doomed search is cut off early (3000 seeds: worst 22 ms vs 311 ms at 8×30000).
 */
export function planRoute(grid: GridState, rng: Rng, n: number, tries = 40, budget = 1000): boolean {
  grid.route = [];
  if (n <= 0) return true;
  const W = grid.width, sp = grid.spire;
  const at = (i: number): TileCoord => ({ tx: i % W, ty: (i / W) | 0 });
  const on = new Set(grid.path.map((t) => t.ty * W + t.tx));
  const legal = (i: number, from: number): boolean => {
    const t = at(i);
    if (!inBoundsInner(W, grid.height, t) || grid.tiles[i] !== 'empty' || on.has(i)) return false;
    if (Math.abs(t.tx - sp.tx) + Math.abs(t.ty - sp.ty) <= 1) return false;
    return DIRS.every((d) => { const j = i + d.dy * W + d.dx; return j === from || !on.has(j); });
  };
  const next = (i: number): number[] => DIRS.map((d) => i + d.dy * W + d.dx).filter((j) => legal(j, i));
  const route: number[] = [];
  for (let k = 0; k < tries; k++) {
    let steps = 0;
    const dfs = (from: number): boolean => {
      if (route.length === n) return true;
      if (++steps > budget) return false;
      const cs = next(from).map((j) => {
        on.add(j);
        const score = next(j).length * 0.6 + rng.next();
        on.delete(j);
        return { j, score };
      }).sort((a, b) => a.score - b.score);
      for (const { j } of cs) {
        route.push(j); on.add(j);
        if (dfs(j)) return true;
        route.pop(); on.delete(j);
        if (steps > budget) return false;
      }
      return false;
    };
    const s0 = grid.path[0];
    if (dfs(s0.ty * W + s0.tx)) { grid.route = route.map(at); return true; }
    for (const j of route) on.delete(j);
    route.length = 0;
  }
  return false;
}

/** path-plan: move up to `n` planned tiles onto the spawn end of the path. Draws no random numbers. */
export function revealPath(grid: GridState, n: number): number {
  const take = grid.route.splice(0, Math.max(0, n));
  for (const t of take) {
    const old = grid.path[0];
    grid.tiles[old.ty * grid.width + old.tx] = 'path';
    grid.tiles[t.ty * grid.width + t.tx] = 'spawn';
    grid.path.unshift(t);
  }
  if (take.length) rebuildRoute(grid);
  return take.length;
}
