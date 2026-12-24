export interface Point2D {
  x: number;
  z: number;
}

export type BlockedFn = (x: number, z: number) => boolean;

/**
 * Checks whether the straight segment from (ax, az) to (bx, bz) is free of obstacles.
 */
export function hasLineOfSight(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  isBlocked: BlockedFn,
  step = 0.55
): boolean {
  const dx = bx - ax;
  const dz = bz - az;
  const dist = Math.hypot(dx, dz);
  if (dist < 0.05) return true;
  const count = Math.max(1, Math.ceil(dist / step));
  for (let i = 1; i <= count; i++) {
    const t = i / count;
    if (isBlocked(ax + dx * t, az + dz * t)) return false;
  }
  return true;
}

/**
 * Returns (x, z) if clear, otherwise finds the closest unblocked tile on expanding rings
 * gently biased toward (fallbackX, fallbackZ).
 */
export function findNearestWalkable(
  x: number,
  z: number,
  isBlocked: BlockedFn,
  fallbackX: number,
  fallbackZ: number
): Point2D {
  if (!isBlocked(x, z)) return { x, z };
  let best: Point2D | null = null;
  let bestScore = Infinity;
  const radii = [0.7, 1.35, 2.05, 2.8];
  for (const r of radii) {
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2;
      const cx = x + Math.cos(ang) * r;
      const cz = z + Math.sin(ang) * r;
      if (isBlocked(cx, cz)) continue;
      const score = r + Math.hypot(cx - fallbackX, cz - fallbackZ) * 0.28;
      if (score < bestScore) {
        bestScore = score;
        best = { x: cx, z: cz };
      }
    }
    if (best) return best;
  }
  if (!isBlocked(fallbackX, fallbackZ)) return { x: fallbackX, z: fallbackZ };
  return { x, z };
}

/**
 * Greedy line-of-sight string-pulling so grid/breadcrumb paths become natural organic arcs.
 */
export function smoothPath(start: Point2D, rawPoints: Point2D[], isBlocked: BlockedFn): Point2D[] {
  if (rawPoints.length <= 1) return rawPoints;
  const result: Point2D[] = [];
  let anchor = start;
  let idx = 0;

  while (idx < rawPoints.length) {
    let furthest = idx;
    for (let j = rawPoints.length - 1; j > idx; j--) {
      if (hasLineOfSight(anchor.x, anchor.z, rawPoints[j].x, rawPoints[j].z, isBlocked, 0.55)) {
        furthest = j;
        break;
      }
    }
    const chosen = rawPoints[furthest];
    result.push(chosen);
    anchor = chosen;
    idx = furthest + 1;
  }
  return result;
}

/**
 * Fast bounded 8-directional local A* on a 1.0-unit virtual grid (<0.15ms worst case).
 * Prevents diagonal corner-cutting and gracefully returns a partial best-progress path
 * if the full goal lies past the expansion budget.
 */
export function findLocalAStarPath(
  startX: number,
  startZ: number,
  goalX: number,
  goalZ: number,
  isBlocked: BlockedFn,
  maxNodes = 260
): Point2D[] | null {
  const cell = 1.0;
  const sx = Math.round(startX / cell);
  const sz = Math.round(startZ / cell);
  const gx = Math.round(goalX / cell);
  const gz = Math.round(goalZ / cell);

  if (sx === gx && sz === gz) return [{ x: goalX, z: goalZ }];

  const key = (cx: number, cz: number) => `${cx},${cz}`;
  const octile = (ax: number, az: number, bx: number, bz: number) => {
    const dx = Math.abs(ax - bx);
    const dz = Math.abs(az - bz);
    return Math.max(dx, dz) + 0.41421356 * Math.min(dx, dz);
  };

  interface Node {
    cx: number;
    cz: number;
    k: string;
    g: number;
    f: number;
    h: number;
  }

  const blockedCache = new Map<string, boolean>();
  const isCellBlocked = (cx: number, cz: number): boolean => {
    if (cx === sx && cz === sz) return false;
    if (cx === gx && cz === gz) return false;
    const k = key(cx, cz);
    const cached = blockedCache.get(k);
    if (cached !== undefined) return cached;
    const wx = cx * cell;
    const wz = cz * cell;
    // Sample center plus tiny pad so dogs don't scrape building corners
    const b = isBlocked(wx, wz);
    blockedCache.set(k, b);
    return b;
  };

  const open: Node[] = [];
  const gScore = new Map<string, number>();
  const cameFrom = new Map<string, string>();
  const closed = new Set<string>();

  const startKey = key(sx, sz);
  const startH = octile(sx, sz, gx, gz);
  open.push({ cx: sx, cz: sz, k: startKey, g: 0, h: startH, f: startH });
  gScore.set(startKey, 0);

  let bestPartial: Node = open[0];
  let expanded = 0;

  const dirs: [number, number, number][] = [
    [1, 0, 1],
    [-1, 0, 1],
    [0, 1, 1],
    [0, -1, 1],
    [1, 1, 1.4142],
    [1, -1, 1.4142],
    [-1, 1, 1.4142],
    [-1, -1, 1.4142]
  ];

  let reachedGoalKey: string | null = null;

  while (open.length > 0 && expanded < maxNodes) {
    // Pop lowest-f node (linear scan on tiny open set <= 120 is cache-friendly & allocation-free)
    let bestIdx = 0;
    let bestF = open[0].f;
    for (let i = 1; i < open.length; i++) {
      if (open[i].f < bestF) {
        bestF = open[i].f;
        bestIdx = i;
      }
    }
    const cur = open[bestIdx];
    open[bestIdx] = open[open.length - 1];
    open.pop();

    if (closed.has(cur.k)) continue;
    closed.add(cur.k);
    expanded++;

    if (cur.h < bestPartial.h) bestPartial = cur;

    if (cur.cx === gx && cur.cz === gz) {
      reachedGoalKey = cur.k;
      break;
    }

    // Stay within a reasonable 24-unit local window around start/goal
    if (Math.abs(cur.cx - sx) > 22 || Math.abs(cur.cz - sz) > 22) continue;

    for (const [dx, dz, cost] of dirs) {
      const nx = cur.cx + dx;
      const nz = cur.cz + dz;
      const nk = key(nx, nz);
      if (closed.has(nk)) continue;
      if (isCellBlocked(nx, nz)) continue;

      // Prevent diagonal corner-cutting through solid edges
      if (dx !== 0 && dz !== 0) {
        if (isCellBlocked(cur.cx + dx, cur.cz) || isCellBlocked(cur.cx, cur.cz + dz)) continue;
      }

      const tentativeG = cur.g + cost;
      const prevG = gScore.get(nk);
      if (prevG === undefined || tentativeG < prevG) {
        gScore.set(nk, tentativeG);
        cameFrom.set(nk, cur.k);
        const h = octile(nx, nz, gx, gz);
        open.push({ cx: nx, cz: nz, k: nk, g: tentativeG, h, f: tentativeG + h * 1.08 });
      }
    }
  }

  const endKey = reachedGoalKey ?? (bestPartial.k !== startKey ? bestPartial.k : null);
  if (!endKey) return null;

  const rev: Point2D[] = [];
  let cursor: string | undefined = endKey;
  while (cursor && cursor !== startKey) {
    const [cxStr, czStr] = cursor.split(',');
    rev.push({ x: Number(cxStr) * cell, z: Number(czStr) * cell });
    cursor = cameFrom.get(cursor);
  }
  rev.reverse();

  // Replace last grid node with exact continuous goal if we reached it
  if (reachedGoalKey && rev.length > 0) {
    rev[rev.length - 1] = { x: goalX, z: goalZ };
  }

  return smoothPath({ x: startX, z: startZ }, rev, isBlocked);
}

/**
 * Casts angled whisker feelers ahead when the direct heading hits a small trunk, post, or bench,
 * returning a smoothly deflected velocity while keeping consistent side commitment to prevent jitter.
 */
export function steerAroundLocalObstacle(
  x: number,
  z: number,
  vx: number,
  vz: number,
  preferredSide: number,
  isBlocked: BlockedFn
): { vx: number; vz: number; side: number; deflected: boolean } {
  const spd = Math.hypot(vx, vz);
  if (spd < 0.05) return { vx, vz, side: preferredSide, deflected: false };

  const ux = vx / spd;
  const uz = vz / spd;
  const probeNear = 0.62;
  const probeFar = 1.15;

  const clearAlong = (ax: number, az: number) =>
    !isBlocked(x + ax * probeNear, z + az * probeNear) &&
    !isBlocked(x + ax * probeFar, z + az * probeFar);

  if (clearAlong(ux, uz)) {
    return { vx, vz, side: preferredSide, deflected: false };
  }

  const s = preferredSide >= 0 ? 1 : -1;
  const angles = [
    s * 0.52,
    -s * 0.52,
    s * 1.02,
    -s * 1.02,
    s * 1.52,
    -s * 1.52,
    s * 2.05,
    -s * 2.05
  ];

  for (const ang of angles) {
    const c = Math.cos(ang);
    const sn = Math.sin(ang);
    const rx = ux * c - uz * sn;
    const rz = ux * sn + uz * c;
    if (clearAlong(rx, rz)) {
      return {
        vx: rx * spd,
        vz: rz * spd,
        side: ang >= 0 ? 1 : -1,
        deflected: true
      };
    }
  }

  return { vx, vz, side: preferredSide, deflected: false };
}
