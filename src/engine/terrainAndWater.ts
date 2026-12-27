import * as THREE from 'three';
import { assets } from './assetLoader';
import { SeasonType, TimePhase, WeatherType } from '../data/types';

// Expanded world bounds so mountains & southern ocean extend past horizon mist with ZERO visible cut-off!
export const WORLD_MIN_X = -170;
export const WORLD_MAX_X = 180;
export const WORLD_MIN_Z = -152;
export const WORLD_MAX_Z = 152;
export const WORLD_W = WORLD_MAX_X - WORLD_MIN_X; // 350
export const WORLD_D = WORLD_MAX_Z - WORLD_MIN_Z; // 304

export function hash2(x: number, z: number): number {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function valueNoise(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function fbm2(x: number, z: number): number {
  return (
    valueNoise(x, z) * 0.55 +
    valueNoise(x * 2.03 + 17.1, z * 2.03 - 9.4) * 0.3 +
    valueNoise(x * 4.17 - 3.2, z * 4.17 + 11.8) * 0.15
  );
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

// ── NON-RECTANGULAR JAGGED VALLEY PERIMETER (MOUNTAIN COVES + COASTAL BAY!) ─
// Clockwise control points framing an authentic, organic valley basin:
// - Dramatic highland mountain coves around NW Bramble Ridge, Central-North behind Cloverbrook, NE Pine Ruins, and West/East ridges
// - Sweeping coastal peninsula & bay shoreline along the entire Southern sea!
const VALLEY_PERIMETER_CONTROL: [number, number][] = [
  // NW Bramble Ridge Highland Cove
  [-100, -66],
  [-101, -88],
  [-82, -99],
  [-58, -96],
  // North-Central Mountain Amphitheater dipping closer behind Cloverbrook & Hedge Maze!
  [-40, -72],
  [-20, -54],
  [5, -51],
  [28, -58],
  // Willow Creek Northern Waterfall Gorge
  [48, -73],
  [59, -76],
  [70, -73],
  // NE Whispering Pine Woods & Ancient Ruins Basin
  [84, -95],
  [112, -101],
  [133, -86],
  [135, -54],
  // East-Central Highland Bluff curving inward between Pine Woods & Starlight Lake!
  [119, -26],
  [102, -2],
  [100, 22],
  [116, 40],
  // SE Starlight Lake Coastal Peninsula
  [134, 56],
  [135, 84],
  [121, 103],
  [98, 107],
  // Southern Ocean Coastline — Cloverbrook Bay & Willow Creek Estuary!
  [75, 95],
  [58, 84], // Willow Creek widens smoothly into Cloverbrook Bay here!
  [38, 95],
  [12, 97],
  [-16, 95],
  [-45, 88],
  // SW Coastal Headland & West-Central Sanctuary Cliffs
  [-64, 72],
  [-66, 46],
  [-74, 22],
  [-78, -8],
  [-84, -38]
];

interface PolySeg {
  ax: number;
  az: number;
  bx: number;
  bz: number;
}

function buildValleyPerimeter(): PolySeg[] {
  const curve = new THREE.CatmullRomCurve3(
    VALLEY_PERIMETER_CONTROL.map(([x, z]) => new THREE.Vector3(x, 0, z)),
    true,
    'catmullrom',
    0.45
  );
  const pts = curve.getPoints(168);
  const segs: PolySeg[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    segs.push({ ax: pts[i].x, az: pts[i].z, bx: pts[i + 1].x, bz: pts[i + 1].z });
  }
  return segs;
}

const VALLEY_SEGS = buildValleyPerimeter();

function distSqToSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const vx = bx - ax;
  const vz = bz - az;
  const wx = px - ax;
  const wz = pz - az;
  const len2 = vx * vx + vz * vz;
  const t = len2 > 0 ? Math.max(0, Math.min(1, (wx * vx + wz * vz) / len2)) : 0;
  const dx = px - (ax + vx * t);
  const dz = pz - (az + vz * t);
  return dx * dx + dz * dz;
}

function distToSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  return Math.sqrt(distSqToSegment(px, pz, ax, az, bx, bz));
}

// Fast O(1) bilinear lookup populated once public/assets/world_baked.zbin finishes decoding (~5ms)
let bakedSdfGrid: Float32Array | null = null;
let bakedSdfSize = 0;

function sampleBakedValleyRimDist(x: number, z: number): number | null {
  if (!bakedSdfGrid || bakedSdfSize <= 1) return null;
  const fx = ((x - WORLD_MIN_X) / WORLD_W) * bakedSdfSize - 0.5;
  const fz = ((z - WORLD_MIN_Z) / WORLD_D) * bakedSdfSize - 0.5;
  const x0 = Math.max(0, Math.min(bakedSdfSize - 1, Math.floor(fx)));
  const z0 = Math.max(0, Math.min(bakedSdfSize - 1, Math.floor(fz)));
  const x1 = Math.min(bakedSdfSize - 1, x0 + 1);
  const z1 = Math.min(bakedSdfSize - 1, z0 + 1);
  const tx = Math.max(0, Math.min(1, fx - x0));
  const tz = Math.max(0, Math.min(1, fz - z0));
  const row0 = z0 * bakedSdfSize;
  const row1 = z1 * bakedSdfSize;
  const a = bakedSdfGrid[row0 + x0];
  const b = bakedSdfGrid[row0 + x1];
  const c = bakedSdfGrid[row1 + x0];
  const d = bakedSdfGrid[row1 + x1];
  return (a + (b - a) * tx) * (1 - tz) + (c + (d - c) * tx) * tz;
}

/**
 * Organic jagged signed distance to the natural valley rim:
 *   < 0 : inside the lush walkable Cloverbrook Valley floor
 *   = 0 : exact base of the surrounding mountain cliffs OR southern ocean tide line
 *   > 0 : outside into the terraced mountain highlands OR southern ocean bay
 */
export function sampleValleyRimDist(x: number, z: number): number {
  const fast = sampleBakedValleyRimDist(x, z);
  if (fast !== null) return fast;

  let inside = false;
  let minDistSq = Infinity;

  for (let i = 0; i < VALLEY_SEGS.length; i++) {
    const s = VALLEY_SEGS[i];
    // Ray-cast point-in-polygon parity check
    if ((s.az > z) !== (s.bz > z)) {
      const xHit = s.ax + ((z - s.az) * (s.bx - s.ax)) / (s.bz - s.az);
      if (x < xHit) inside = !inside;
    }
    const d2 = distSqToSegment(x, z, s.ax, s.az, s.bx, s.bz);
    if (d2 < minDistSq) minDistSq = d2;
  }

  const minDist = Math.sqrt(minDistSq);
  const baseSdf = inside ? -minDist : minDist;
  // Jagged rocky crags & scalloped coastal coves (suppress distortion right at waterfall gorge notch)
  const nearWaterfall = Math.exp(-Math.pow((x - 58.5) / 10, 2) - Math.pow((z + 75) / 10, 2));
  const cragNoise =
    ((fbm2(x * 0.085 + 2.3, z * 0.085 - 1.7) - 0.5) * 6.4 +
      (fbm2(x * 0.22 - 4.1, z * 0.22 + 3.5) - 0.5) * 2.2) *
    (1 - nearWaterfall * 0.78);

  return baseSdf + cragNoise;
}

/**
 * Smooth coastline mask for the Southern Sea (Cloverbrook Bay):
 *   1.0 along the entire sweeping southern & south-eastern ocean horizon,
 *   0.0 along the West, North, and East mountain cliff highlands!
 */
export function sampleOceanZoneMask(x: number, z: number): number {
  // South bay begins south of SW headland (-56, 80) across Orchard & Creek Estuary & wraps below Starlight Peninsula!
  const southStartZ = 75 + smoothstep(72, 108, x) * 14 - Math.exp(-Math.pow((x - 58) / 22, 2)) * 4;
  const southMask = smoothstep(southStartZ - 3, southStartZ + 11, z);
  const westHeadland = smoothstep(-74, -48, x);
  const eastHeadland = smoothstep(144, 118, x);
  // Far south (z > 108) opens smoothly into wide open sea past both headlands!
  const openSeaSouth = smoothstep(98, 114, z);
  return Math.max(openSeaSouth, southMask * westHeadland * eastHeadland);
}

/**
 * Depth of the sparkling Southern Ocean Bay (0 on dry beach/land, 0..1 into deep turquoise sea).
 */
export function sampleOceanDepth(x: number, z: number): number {
  const oceanZone = sampleOceanZoneMask(x, z);
  if (oceanZone <= 0.01) return 0;
  const rim = sampleValleyRimDist(x, z);
  if (rim <= 0) return 0;
  return Math.min(1, (rim / 15.0) * oceanZone);
}

/**
 * Warm golden sandy beach weight curving naturally inland along Cloverbrook Bay's southern shoreline!
 */
export function sampleBeachSandWeight(x: number, z: number): number {
  const oceanZone = sampleOceanZoneMask(x, z);
  if (oceanZone <= 0.05) return 0;
  const rim = sampleValleyRimDist(x, z);
  // Beach spans ~7.5 units inland from the surf line & continues smoothly under shallow surf
  const sandBand = smoothstep(-8.2, -1.2, rim) * (1 - smoothstep(10, 22, rim));
  return Math.min(1, sandBand * oceanZone);
}

/**
 * Presence of solid jagged mountain cliffs (0 inside walkable valley or southern sea; >0 on West/North/East highlands).
 * Shared 1:1 by the 3D cliff builder, ground shader, grass placer, and collision!
 */
export function sampleCliffPresence(x: number, z: number): number {
  const rim = sampleValleyRimDist(x, z);
  if (rim <= -0.35) return 0;
  const oceanZone = sampleOceanZoneMask(x, z);
  if (oceanZone > 0.58) return 0;

  // Carve a scenic rocky plunge-pool notch where Willow Creek tumbles down the Northern Waterfall!
  const inWaterfallPool = Math.abs(x - 58.5) < 5.2 && z > -79.5 && z < -68.0;
  if (inWaterfallPool) return 0;

  const cliffFactor = smoothstep(-0.35, 1.8, rim) * (1 - smoothstep(0.32, 0.62, oceanZone));
  return Math.min(1, cliffFactor);
}

// Smooth organic meandering centerline for Willow Creek!
export function getCreekCenterX(z: number): number {
  const wave = Math.sin((z + 24) * 0.052) * 3.2 + Math.sin(z * 0.024) * 1.6;
  // Softly pull toward x=58.5 near the waterfall gorge, bridge & island so landmarks align flush on the banks
  const gorgePin = Math.exp(-Math.pow((z + 75) / 14, 2));
  const bridgePin = Math.exp(-Math.pow((z + 24) / 14, 2));
  const islandPin = Math.exp(-Math.pow((z - 14.5) / 18, 2));
  const pin = Math.min(1, gorgePin + bridgePin + islandPin * 0.85);
  return 58.5 + wave * (1 - pin * 0.85);
}

export function getCreekHalfWidth(z: number): number {
  const breathe = Math.sin(z * 0.07) * 0.75 + Math.cos(z * 0.13) * 0.42;
  const islandWiden = Math.exp(-Math.pow((z - 14.5) / 11, 2)) * 2.9;
  const bridgeSupport = Math.exp(-Math.pow((z + 24) / 10, 2)) * 0.95;
  // Widen gracefully into a coastal river estuary mouth where Willow Creek joins Cloverbrook Bay!
  const estuaryFlare = smoothstep(66, 86, z) * 9.5;
  // Gently pool slightly wider right at the base of the Northern Mountain Waterfall!
  const plungePool = Math.exp(-Math.pow((z + 73.5) / 5.5, 2)) * 2.2;
  return 5.35 + breathe + islandWiden + bridgeSupport + estuaryFlare + plungePool;
}

/**
 * Returns 0 on dry land, (0..0.3) shallow sandy edge, (0.3..1.0) deep water.
 * Shared 1:1 by the water shader, ground riverbank/beach shading, grass placer, and collision!
 */
export function sampleWaterDepth(x: number, z: number): number {
  const n = (fbm2(x * 0.14, z * 0.14) - 0.5) * 2.2;

  // 1) Meandering Willow Creek (born at Northern Waterfall z = -76 -> empties into Southern Ocean Bay!)
  let creekDepth = 0;
  if (z > -78.5) {
    const cx = getCreekCenterX(z);
    const hw = getCreekHalfWidth(z);
    const distCreek = Math.abs(x - cx) + n * 0.75;
    const northCutoff = smoothstep(-78.5, -74.0, z);
    creekDepth = Math.max(0, 1 - distCreek / hw) * northCutoff;

    // Willow Creek Waterwheel Mill bank sculpting (z = -12):
    // Mill building (x <= 53.88) rests 100% on dry land while its spinning wooden waterwheel (x = 54.05..55.35) dips into flowing water!
    const millZ = Math.exp(-Math.pow((z + 12.0) / 4.2, 2));
    if (millZ > 0.01 && x < 57.6) {
      const millXMask = 1 - smoothstep(55.5, 57.5, x);
      const blend = millZ * millXMask;
      const targetMillDepth = smoothstep(53.88, 55.25, x) * 0.56;
      creekDepth = creekDepth * (1 - blend) + targetMillDepth * blend;
    }

    // Carve out Puddles's Organic Reed Island (59.2, 14.5)
    const islandDist = Math.hypot((x - 59.2) * 1.0, (z - 14.5) * 0.92) + n * 0.45;
    if (islandDist < 4.9) {
      const islandMask = Math.max(0, Math.min(1, (islandDist - 3.6) / 1.3));
      creekDepth *= islandMask;
    }
  }

  // 2) Organic Orchard Duck Pond (24, 72)
  const pondDist = Math.hypot((x - 24) * 0.92, (z - 72) * 1.06) + n * 0.65;
  const pondDepth = Math.max(0, 1 - pondDist / 5.7);

  // 3) Scalloped Starlight Lake Cove (103.5, 70)
  const lx = (x - 103.5) / 14.5;
  const lz = (z - 70.0) / 17.0;
  const lakeAngle = Math.atan2(lz, lx);
  const coveMod = 1 + Math.sin(lakeAngle * 3.0 + 0.6) * 0.12 + Math.cos(lakeAngle * 2.0) * 0.08;
  const lakeDist = Math.hypot(lx, lz) / coveMod + n * 0.045;
  const lakeDepth = Math.max(0, 1 - lakeDist);

  // 4) Sparkling Southern Ocean Bay (Cloverbrook Bay!)
  const oceanDepth = sampleOceanDepth(x, z);

  return Math.min(1, Math.max(creekDepth, pondDepth, lakeDepth, oceanDepth));
}

interface TrailSpline {
  points: [number, number][];
  width: number;
}

// Organic winding trails curving naturally through all 7 valley biomes!
const WINDING_TRAILS: TrailSpline[] = [
  // Sanctuary Hollow -> Cloverbrook Village
  { points: [[-45, 2], [-37, 3.5], [-28, 1.0], [-19, -1.5], [-10, -0.5]], width: 2.3 },
  // Village -> Maren's Bakery Hedge Maze entry spur
  { points: [[-3, -8], [-2.2, -13], [-1.5, -18.5]], width: 1.7 },
  // Sanctuary -> Bramble Ridge & Overlook Gazebo (NW winding ascent)
  { points: [[-40, -6], [-41, -18], [-46, -32], [-50, -46], [-56, -59], [-64, -68], [-74, -76], [-82, -77]], width: 2.1 },
  // Village -> South Orchard & Windmill fork
  { points: [[2, 10], [0, 22], [3, 35], [2, 48], [1, 58]], width: 2.3 },
  // Orchard fork -> West to Old Windmill & Dig Pin
  { points: [[1, 58], [-8, 60], [-16, 63], [-24, 65], [-33, 71]], width: 2.1 },
  // Orchard fork -> East to Apple Orchard & Duck Pond
  { points: [[1, 58], [11, 59], [20, 62], [26, 64]], width: 2.0 },
  // Orchard scenic footpath down to Cloverbrook Bay Beach!
  { points: [[1, 58], [4, 70], [8, 82], [11, 90]], width: 1.85 },
  // Village -> East to Willow Creek
  { points: [[16, 0], [25, 3], [34, 5], [43, 4]], width: 2.3 },
  // Willow Creek Riverside winding trail (Bridge -> Mill Door -> Creek -> Pier -> South Ford)
  { points: [[49, -24], [46.5, -17], [48.5, -7.2], [44.5, 3.5], [45, 15], [46, 26], [45, 36], [49, 44]], width: 2.2 },
  // Covered Bridge -> Whispering Pine Woods & Ancient Ruins Archway
  { points: [[66, -24], [74, -30], [82, -38], [92, -48], [100, -56], [103, -66]], width: 2.2 },
  // South Creek Ford -> Starlight Lake Boathouse & Cove
  { points: [[66, 44], [75, 49], [82, 56], [85, 66], [85, 78], [92, 90], [102, 92]], width: 2.2 }
];

interface SampledSeg {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  width: number;
}

function buildSampledTrails(): SampledSeg[] {
  const segs: SampledSeg[] = [];
  for (const trail of WINDING_TRAILS) {
    const pts = trail.points;
    const curve = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, 0, z)));
    const steps = pts.length * 8;
    const sampled = curve.getPoints(steps);
    for (let i = 0; i < sampled.length - 1; i++) {
      segs.push({
        ax: sampled[i].x,
        az: sampled[i].z,
        bx: sampled[i + 1].x,
        bz: sampled[i + 1].z,
        width: trail.width
      });
    }
  }
  return segs;
}

const SAMPLED_TRAILS = buildSampledTrails();

export function sampleDirtWeight(x: number, z: number): number {
  const edgeNoise = (fbm2(x * 0.22 + 5, z * 0.22 - 3) - 0.5) * 1.65;
  let best = 0;

  for (const s of SAMPLED_TRAILS) {
    const pad = s.width + 2.5;
    if (x < Math.min(s.ax, s.bx) - pad || x > Math.max(s.ax, s.bx) + pad) continue;
    if (z < Math.min(s.az, s.bz) - pad || z > Math.max(s.az, s.bz) + pad) continue;
    const d = distToSegment(x, z, s.ax, s.az, s.bx, s.bz) + edgeNoise * 0.72;
    const w = Math.max(0, Math.min(1, (s.width + 0.85 - d) / 1.4));
    if (w > best) best = w;
  }

  // Organic rounded clearings (Sanctuary yard, Bakery maze interior, Bramble Ridge summit)
  const sancDist = Math.hypot((x + 44) / 10.2, (z - 1.5) / 8.8) + edgeNoise * 0.08;
  best = Math.max(best, Math.max(0, Math.min(1, (1.12 - sancDist) / 0.26)));

  const mazeDist = Math.hypot((x + 8) / 11.2, (z + 25.5) / 8.8) + edgeNoise * 0.06;
  best = Math.max(best, Math.max(0, Math.min(1, (1.08 - mazeDist) / 0.22)));

  const ridgeDist = Math.hypot((x + 73) / 12.5, (z + 75) / 9.2) + edgeNoise * 0.08;
  best = Math.max(best, Math.max(0, Math.min(1, (1.06 - ridgeDist) / 0.25)));

  return best;
}

export function sampleCobbleWeight(x: number, z: number): number {
  const edgeNoise = (fbm2(x * 0.28 - 11, z * 0.28 + 7) - 0.5) * 1.4;
  // Rounded Cloverbrook Village Plaza
  const vx = Math.max(0, Math.abs(x - 2.0) - 9.2);
  const vz = Math.max(0, Math.abs(z + 1.0) - 6.6);
  const villageDist = Math.hypot(vx, vz) + edgeNoise;
  let best = Math.max(0, Math.min(1, (6.2 - villageDist) / 1.7));

  // Windmill stone yard
  const millDist = Math.hypot((x + 24) / 6.2, (z - 64) / 5.4) + edgeNoise * 0.09;
  best = Math.max(best, Math.max(0, Math.min(1, (1.08 - millDist) / 0.22)));

  // Ancient Stone Ruins Courtyard
  const ruinsDist = Math.hypot((x - 103.5) / 10.6, (z + 68.5) / 9.8) + edgeNoise * 0.09;
  best = Math.max(best, Math.max(0, Math.min(1, (1.06 - ruinsDist) / 0.22)));

  return best;
}

/**
 * Fallback procedural 640x640 RGBA world splat generator (only used if pre-baked world_baked.zbin is unavailable).
 */
function fillWorldSplatProcedural(data: Uint8Array, size = 640): void {
  for (let iz = 0; iz < size; iz++) {
    const v = (iz + 0.5) / size;
    const wz = WORLD_MIN_Z + v * WORLD_D;
    for (let ix = 0; ix < size; ix++) {
      const u = (ix + 0.5) / size;
      const wx = WORLD_MIN_X + u * WORLD_W;

      const water = sampleWaterDepth(wx, wz);
      const sand = sampleBeachSandWeight(wx, wz);
      const cobble = water > 0.04 ? 0 : sampleCobbleWeight(wx, wz);
      const dirt = water > 0.04 ? 0 : sampleDirtWeight(wx, wz);

      const idx = (iz * size + ix) * 4;
      data[idx] = Math.round(dirt * 255);
      data[idx + 1] = Math.round(cobble * 255);
      data[idx + 2] = Math.round(water * 255);
      data[idx + 3] = Math.round(sand * 255);
    }
  }
}

async function fetchAndDecodeBakedWorld(): Promise<{
  splatSize: number;
  splatData: Uint8Array;
  sdfSize: number;
  sdfGrid: Float32Array;
} | null> {
  try {
    if (typeof fetch !== 'function' || typeof DecompressionStream === 'undefined') return null;
    const resp = await fetch('./assets/world_baked.zbin');
    if (!resp.ok || !resp.body) return null;
    const decompressed = resp.body.pipeThrough(new DecompressionStream('gzip'));
    const rawBuf = await new Response(decompressed).arrayBuffer();
    const raw = new Uint8Array(rawBuf);
    if (raw.byteLength < 16 || raw[0] !== 0x43 || raw[1] !== 0x42 || raw[2] !== 0x57 || raw[3] !== 0x32) {
      return null;
    }
    const dv = new DataView(rawBuf);
    const splatSize = dv.getUint32(4, true);
    const sdfSize = dv.getUint32(8, true);
    const nPix = splatSize * splatSize;
    const splatBytes = nPix * 4;
    const pR = raw.subarray(16, 16 + nPix);
    const pG = raw.subarray(16 + nPix, 16 + nPix * 2);
    const pB = raw.subarray(16 + nPix * 2, 16 + nPix * 3);
    const pA = raw.subarray(16 + nPix * 3, 16 + nPix * 4);
    const splatData = new Uint8Array(splatBytes);
    let accR = 0;
    let accG = 0;
    let accB = 0;
    let accA = 0;
    for (let p = 0; p < nPix; p++) {
      accR = (accR + pR[p]) & 0xff;
      accG = (accG + pG[p]) & 0xff;
      accB = (accB + pB[p]) & 0xff;
      accA = (accA + pA[p]) & 0xff;
      const o = p * 4;
      splatData[o] = accR;
      splatData[o + 1] = accG;
      splatData[o + 2] = accB;
      splatData[o + 3] = accA;
    }
    const sdfOffset = 16 + splatBytes;
    const nSdf = sdfSize * sdfSize;
    const sdfGrid = new Float32Array(nSdf);
    let accQ = 0;
    for (let p = 0; p < nSdf; p++) {
      accQ += dv.getInt16(sdfOffset + p * 2, true);
      sdfGrid[p] = accQ / 64;
    }
    return { splatSize, splatData, sdfSize, sdfGrid };
  } catch {
    return null;
  }
}

export interface TerrainWaterHandle {
  splatTex: THREE.DataTexture;
  ready: Promise<void>;
  update: (
    timeSec: number,
    dt: number,
    phase: TimePhase,
    weather: WeatherType,
    playerX: number,
    playerZ: number,
    season?: SeasonType
  ) => void;
  setMapCaptureMode: (capturing: boolean) => void;
}

export function createOrganicTerrainAndWater(
  scene: THREE.Scene,
  buildingExclusions: { minX: number; maxX: number; minZ: number; maxZ: number }[]
): TerrainWaterHandle {
  // Instant 0.2ms empty 640x640 splat texture filled asynchronously by pre-baked world_baked.zbin (~4ms decode!)
  const SPLAT_SIZE = 640;
  const splatBuf = new Uint8Array(SPLAT_SIZE * SPLAT_SIZE * 4);
  const splatTex = new THREE.DataTexture(splatBuf, SPLAT_SIZE, SPLAT_SIZE, THREE.RGBAFormat);
  splatTex.flipY = false;
  splatTex.magFilter = THREE.LinearFilter;
  splatTex.minFilter = THREE.LinearFilter;
  splatTex.wrapS = THREE.ClampToEdgeWrapping;
  splatTex.wrapT = THREE.ClampToEdgeWrapping;
  splatTex.needsUpdate = true;

  // ── 1. ANTI-TILED NEO-16-BIT STARDEW PASTORAL TERRAIN (4-SEASON SHIFTING!) ─
  const grassPair = assets.getTile('grass_meadow', 1, 1);
  const grassFineNorm = assets.getTile('grass_meadow', 86, 74).normalMap;
  const dirtPair = assets.getTile('dirt_trail', 1, 1);
  const cobblePair = assets.getTile('cobble_lane', 1, 1);
  const snowPair = assets.getTile('snow_meadow', 1, 1);

  const groundMat = new THREE.MeshStandardMaterial({
    map: grassPair.map,
    normalMap: grassFineNorm,
    normalScale: new THREE.Vector2(0.18, 0.18),
    roughness: 0.96,
    metalness: 0.0
  });

  groundMat.onBeforeCompile = (shader) => {
    shader.uniforms.uSplat = { value: splatTex };
    shader.uniforms.uDirtMap = { value: dirtPair.map };
    shader.uniforms.uCobbleMap = { value: cobblePair.map };
    shader.uniforms.uSnowMap = { value: snowPair.map };
    shader.uniforms.uSeasonGrassTint = { value: new THREE.Color(0.96, 1.02, 0.90) };
    shader.uniforms.uSeasonDirtTint = { value: new THREE.Color(1.0, 0.96, 0.90) };
    shader.uniforms.uSnowAmount = { value: 0.0 };
    shader.uniforms.uFallAmount = { value: 0.0 };
    shader.uniforms.uWorldMin = { value: new THREE.Vector2(WORLD_MIN_X, WORLD_MIN_Z) };
    shader.uniforms.uWorldSize = { value: new THREE.Vector2(WORLD_W, WORLD_D) };
    shader.uniforms.uTime = { value: 0 };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vWorldPos;`
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
         vWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform sampler2D uSplat;
         uniform sampler2D uDirtMap;
         uniform sampler2D uCobbleMap;
         uniform sampler2D uSnowMap;
         uniform vec3 uSeasonGrassTint;
         uniform vec3 uSeasonDirtTint;
         uniform float uSnowAmount;
         uniform float uFallAmount;
         uniform vec2 uWorldMin;
         uniform vec2 uWorldSize;
         uniform float uTime;
         varying vec3 vWorldPos;

         float tHash(vec2 p) {
           return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
         }
         float tNoise(vec2 p) {
           vec2 i = floor(p);
           vec2 f = fract(p);
           vec2 u = f * f * (3.0 - 2.0 * f);
           return mix(
             mix(tHash(i), tHash(i + vec2(1.0, 0.0)), u.x),
             mix(tHash(i + vec2(0.0, 1.0)), tHash(i + vec2(1.0, 1.0)), u.x),
             u.y
           );
         }`
      )
      .replace(
        '#include <map_fragment>',
        `vec2 splatUv = vec2(
           (vWorldPos.x - uWorldMin.x) / uWorldSize.x,
           (vWorldPos.z - uWorldMin.y) / uWorldSize.y
         );
         vec4 splat = texture2D(uSplat, clamp(splatUv, 0.0, 1.0));

         // Crisp Stardew-inspired pixel meadow tiling with sunlit warm/cool clover dapple
         vec2 gUvA = fract(vWorldPos.xz * 0.24);
         vec2 gUvB = fract(vec2(vWorldPos.z * 0.22 + 0.37, -vWorldPos.x * 0.22 + 0.61));
         float macroWave = tNoise(vWorldPos.xz * 0.052);
         float detailPatch = tNoise(vWorldPos.xz * 0.19 + 4.3);
         float grassBlend = smoothstep(0.32, 0.68, detailPatch);

         vec3 gA = texture2D(map, gUvA).rgb;
         vec3 gB = texture2D(map, gUvB).rgb;
         vec3 grassCol = mix(gA, gB, grassBlend) * uSeasonGrassTint;

         // Sun-drenched pastoral meadow dapple (warm, velvety, never neon!)
         vec3 meadowWarm = vec3(1.04, 1.02, 0.90);
         vec3 meadowCool = vec3(0.88, 0.96, 0.90);
         grassCol *= mix(meadowCool, meadowWarm, smoothstep(0.24, 0.78, macroWave));

         // True Stardew Fall burnt-amber / marigold / sienna meadow transformation (uFallAmount)!
         float grassLuma = dot(grassCol, vec3(0.30, 0.58, 0.12));
         vec3 fallMeadow = mix(vec3(0.76, 0.42, 0.19), vec3(0.95, 0.67, 0.28), smoothstep(0.22, 0.78, macroWave)) * (0.76 + grassLuma * 0.52);
         grassCol = mix(grassCol, fallMeadow, uFallAmount * 0.88);

         // Gentle regional biome accent (golden southern orchard, deep evergreen pine woods)
         float orchardBlend = smoothstep(28.0, 62.0, vWorldPos.z) * smoothstep(55.0, 20.0, vWorldPos.x);
         float pineBlend = smoothstep(55.0, 82.0, vWorldPos.x) * smoothstep(-5.0, -35.0, vWorldPos.z);
         grassCol *= mix(vec3(1.0), vec3(1.05, 1.01, 0.90), orchardBlend * 0.4);
         grassCol *= mix(vec3(1.0), vec3(0.88, 0.96, 0.94), pineBlend * 0.45);

         // Winter snow blanket across meadows!
         vec3 snowCol = texture2D(uSnowMap, fract(vWorldPos.xz * 0.22)).rgb;
         snowCol *= mix(vec3(0.90, 0.95, 1.03), vec3(1.0, 1.0, 1.0), macroWave);
         grassCol = mix(grassCol, snowCol, uSnowAmount * 0.96);

         // Gentle drifting cloud-dapple sunlight breeze across the valley
         float breezeLight = tNoise(vWorldPos.xz * 0.042 + vec2(uTime * 0.045, uTime * 0.022));
         grassCol *= mix(0.96, 1.04, breezeLight);

         // Organic pixel-stepped hand-painted edge blending for winding dirt trails, beaches & flagstones
         vec2 edgePix = floor(vWorldPos.xz * 8.0) / 8.0;
         float edgeDither = tNoise(edgePix * 1.15);
         float dirtMask = smoothstep(0.26, 0.62, splat.r + (edgeDither - 0.5) * 0.42);
         float cobbleMask = smoothstep(0.32, 0.64, splat.g + (edgeDither - 0.5) * 0.34);
         float beachMask = smoothstep(0.22, 0.68, splat.a + (edgeDither - 0.5) * 0.38);

         vec3 dirtCol = texture2D(uDirtMap, fract(vWorldPos.xz * 0.27)).rgb * uSeasonDirtTint * vec3(0.93, 0.88, 0.82);
         dirtCol *= mix(0.94, 1.04, detailPatch);
         dirtCol = mix(dirtCol, snowCol * vec3(0.93, 0.94, 0.98), uSnowAmount * 0.48);

         // Warm sunlit coastal sand dune palette
         vec3 beachSand = mix(dirtCol * vec3(1.12, 1.09, 0.96), vec3(0.88, 0.79, 0.60), 0.44);
         float sandGrain = tNoise(floor(vWorldPos.xz * 6.0) / 6.0);
         beachSand *= mix(0.96, 1.04, sandGrain);

         // Soft warm sandstone flagstones (gentle cream-tan stones so characters, flowers & campfire pop!)
         vec3 cobbleCol = texture2D(uCobbleMap, fract(vWorldPos.xz * 0.30)).rgb * vec3(0.90, 0.86, 0.81);
         cobbleCol = mix(cobbleCol, cobbleCol * vec3(1.04, 0.94, 0.84), uFallAmount * 0.55);
         cobbleCol = mix(cobbleCol, snowCol * vec3(0.96, 0.97, 1.02), uSnowAmount * 0.34);

         vec3 surfaceCol = mix(grassCol, dirtCol, dirtMask);
         surfaceCol = mix(surfaceCol, beachSand, beachMask);
         surfaceCol = mix(surfaceCol, cobbleCol, cobbleMask);

         // Damp sandy/pebbly shoreline tint right along curved riverbanks, pond, lake & ocean tide line
         float shoreBand = smoothstep(0.0, 0.14, splat.b);
         vec3 sandyBank = mix(beachSand * 0.88, vec3(0.68, 0.58, 0.42), 0.24);
         surfaceCol = mix(surfaceCol, sandyBank, shoreBand * 0.78);

         diffuseColor.rgb *= surfaceCol;`
      );
    (groundMat.userData as { shader?: THREE.WebGLProgramParametersWithUniforms }).shader = shader;
  };

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(WORLD_W, WORLD_D), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set((WORLD_MIN_X + WORLD_MAX_X) * 0.5, 0, (WORLD_MIN_Z + WORLD_MAX_Z) * 0.5);
  ground.receiveShadow = true;
  scene.add(ground);

  // ── 2. STORYBOOK HD-2D CURVED WATER & SOUTHERN OCEAN BAY SHADER ──────────
  const waterMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSplat: { value: splatTex },
      uWorldMin: { value: new THREE.Vector2(WORLD_MIN_X, WORLD_MIN_Z) },
      uWorldSize: { value: new THREE.Vector2(WORLD_W, WORLD_D) },
      uShallowCol: { value: new THREE.Color('#8cd4cd') },
      uMidCol: { value: new THREE.Color('#4794ab') },
      uDeepCol: { value: new THREE.Color('#255678') },
      uSkyReflect: { value: new THREE.Color('#d8eff6') },
      uFoamCol: { value: new THREE.Color('#edf7f5') },
      uFogColor: { value: new THREE.Color('#d9ecec') },
      uFogDensity: { value: 0.011 },
      uRainAmount: { value: 0.0 }
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying float vFogDepth;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vec4 mv = viewMatrix * wp;
        vWorldPos = wp.xyz;
        vFogDepth = -mv.z;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform sampler2D uSplat;
      uniform vec2 uWorldMin;
      uniform vec2 uWorldSize;
      uniform vec3 uShallowCol;
      uniform vec3 uMidCol;
      uniform vec3 uDeepCol;
      uniform vec3 uSkyReflect;
      uniform vec3 uFoamCol;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform float uRainAmount;
      varying vec3 vWorldPos;
      varying float vFogDepth;

      float wHash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float wNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(wHash(i), wHash(i + vec2(1.0, 0.0)), u.x),
          mix(wHash(i + vec2(0.0, 1.0)), wHash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      void main() {
        vec2 splatUv = vec2(
          (vWorldPos.x - uWorldMin.x) / uWorldSize.x,
          (vWorldPos.z - uWorldMin.y) / uWorldSize.y
        );
        float depth = texture2D(uSplat, clamp(splatUv, 0.0, 1.0)).b;
        if (depth < 0.04) discard;

        // Crisp cozy pixel-art quantization in world space (10 pixels per world unit)
        vec2 p = floor(vWorldPos.xz * 10.0) / 10.0;

        float n1 = wNoise(vec2(p.x * 0.62 + sin(p.y * 0.34 + uTime * 0.55) * 0.42, p.y * 0.44 - uTime * 0.68));
        float n2 = wNoise(vec2(p.x * 1.18 - uTime * 0.16, p.y * 0.88 - uTime * 0.98));
        float n3 = wNoise(vec2(p.x * 0.32 + uTime * 0.12, p.y * 0.25 - uTime * 0.24));

        float caustic = smoothstep(0.60, 0.81, n1 * 0.58 + n2 * 0.45);
        float glint = smoothstep(0.79, 0.90, n2) * smoothstep(0.56, 0.78, n1);

        // Soft depth-graded storybook water palette
        vec3 col = mix(uShallowCol, uMidCol, smoothstep(0.05, 0.36, depth));
        col = mix(col, uDeepCol, smoothstep(0.36, 0.84, depth));

        // Gentle sky & mirrored cloud-drift reflection
        float skyMix = (0.16 + 0.18 * n3) * smoothstep(0.08, 0.52, depth);
        col = mix(col, uSkyReflect, skyMix);

        // Luminous pixel caustic web & sunlit sparkle specks
        col = mix(col, uFoamCol, caustic * 0.26);
        col += vec3(0.45, 0.43, 0.36) * glint;

        // Rolling animated ocean surf bands gently washing up the sandy Cloverbrook Bay shore!
        float isBay = smoothstep(80.0, 96.0, vWorldPos.z);
        float surfWave = sin(depth * 24.0 + uTime * 2.2 + n1 * 2.5);
        float surfFoam = smoothstep(0.78, 0.94, surfWave) * smoothstep(0.06, 0.15, depth) * (1.0 - smoothstep(0.35, 0.62, depth)) * isBay;
        col = mix(col, uFoamCol, surfFoam * 0.62);

        // Lapping animated shoreline foam hugging all curved banks, islands & sandy beaches!
        float shoreWave = 0.098 + sin(p.y * 1.85 + p.x * 1.25 + uTime * 2.0) * 0.022 + (n1 - 0.5) * 0.042;
        float foam = smoothstep(shoreWave + 0.028, shoreWave - 0.018, depth);
        col = mix(col, uFoamCol, foam * 0.8);

        // Cozy raindrop rings on water surface
        if (uRainAmount > 0.04) {
          vec2 cell = floor(p * 0.55);
          vec2 loc = fract(p * 0.55) - 0.5;
          float rt = fract(uTime * 0.85 + wHash(cell));
          float rd = length(loc);
          if (abs(rd - rt * 0.42) < 0.052 && rt < 0.82) {
            col = mix(col, uFoamCol, (1.0 - rt) * 0.68 * uRainAmount);
          }
        }

        // Blend smoothly into atmospheric FogExp2
        float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
        col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

        float alpha = smoothstep(0.04, 0.15, depth) * 0.93;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false
  });

  const waterPlane = new THREE.Mesh(new THREE.PlaneGeometry(WORLD_W, WORLD_D), waterMat);
  waterPlane.rotation.x = -Math.PI / 2;
  waterPlane.position.set((WORLD_MIN_X + WORLD_MAX_X) * 0.5, 0.045, (WORLD_MIN_Z + WORLD_MAX_Z) * 0.5);
  waterPlane.renderOrder = 1;
  scene.add(waterPlane);

  // ── 3. GPU-INSTANCED WIND-BLOWN PIXEL GRASS & CLOVER FIELD (22,000 TUFTS) ─
  const grassAtlas = new THREE.TextureLoader().load('./assets/sprites/grass_tufts_atlas.webp');
  grassAtlas.magFilter = THREE.NearestFilter;
  grassAtlas.minFilter = THREE.NearestFilter;
  grassAtlas.generateMipmaps = false;
  grassAtlas.colorSpace = THREE.SRGBColorSpace;

  const isExcluded = (x: number, z: number) => {
    for (let i = 0; i < buildingExclusions.length; i++) {
      const c = buildingExclusions[i];
      if (x >= c.minX - 0.75 && x <= c.maxX + 0.75 && z >= c.minZ - 0.75 && z <= c.maxZ + 0.75) return true;
    }
    return false;
  };

  const bladeGeom = new THREE.PlaneGeometry(1.12, 0.86);
  bladeGeom.translate(0, 0.43, 0);

  const TARGET_TUFTS = 22000;
  const offsets = new Float32Array(TARGET_TUFTS * 3);
  const meta = new Float32Array(TARGET_TUFTS * 3);
  const colors = new Float32Array(TARGET_TUFTS * 3);

  const instGeom = new THREE.InstancedBufferGeometry();
  instGeom.index = bladeGeom.index;
  instGeom.attributes.position = bladeGeom.attributes.position;
  instGeom.attributes.uv = bladeGeom.attributes.uv;
  const offsetAttr = new THREE.InstancedBufferAttribute(offsets, 3);
  const metaAttr = new THREE.InstancedBufferAttribute(meta, 3);
  const colorAttr = new THREE.InstancedBufferAttribute(colors, 3);
  instGeom.setAttribute('aOffset', offsetAttr);
  instGeom.setAttribute('aMeta', metaAttr);
  instGeom.setAttribute('aColor', colorAttr);
  instGeom.instanceCount = 0;

  const populateGrassFromSplat = (splatData: Uint8Array, sSize: number) => {
    let seed = 1;
    const nextRand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    const invW = sSize / WORLD_W;
    const invD = sSize / WORLD_D;
    let count = 0;
    let attempts = 0;
    while (count < TARGET_TUFTS && attempts < TARGET_TUFTS * 7) {
      attempts++;
      const x = -104 + nextRand() * 242;
      const z = -102 + nextRand() * 212;

      // Fast O(1) lookup against baked valley SDF & 640x640 RGBA splat!
      if (sampleValleyRimDist(x, z) > -1.4) continue;
      const ix = Math.max(0, Math.min(sSize - 1, Math.floor((x - WORLD_MIN_X) * invW)));
      const iz = Math.max(0, Math.min(sSize - 1, Math.floor((z - WORLD_MIN_Z) * invD)));
      const sIdx = (iz * sSize + ix) * 4;
      const dirt = splatData[sIdx] / 255;
      const cobble = splatData[sIdx + 1] / 255;
      const water = splatData[sIdx + 2] / 255;
      const sand = splatData[sIdx + 3] / 255;
      if (sand > 0.42 || water > 0.004 || cobble > 0.18 || dirt > 0.36) continue;
      if (isExcluded(x, z)) continue;

      const clump = fbm2(x * 0.14 + 3.1, z * 0.14 - 5.2);
      const alongEdge = dirt > 0.08 || cobble > 0.04;
      if (!alongEdge && clump < 0.32 && nextRand() > 0.3) continue;

      const inOrchard = z > 35 && x < 52;
      const rVar = nextRand();
      let variant = 0;
      if (inOrchard) {
        variant = rVar < 0.38 ? 0 : rVar < 0.62 ? 1 : rVar < 0.76 ? 2 : 3;
      } else {
        variant = rVar < 0.48 ? 0 : rVar < 0.78 ? 1 : rVar < 0.91 ? 2 : 3;
      }
      const scale = 0.62 + nextRand() * 0.5;
      const flip = nextRand() > 0.5 ? 1 : -1;
      const warm = fbm2(x * 0.055, z * 0.055);

      const i3 = count * 3;
      offsets[i3] = x;
      offsets[i3 + 1] = 0.0;
      offsets[i3 + 2] = z;
      meta[i3] = scale;
      meta[i3 + 1] = flip;
      meta[i3 + 2] = variant;
      colors[i3] = 0.86 + warm * 0.18;
      colors[i3 + 1] = 0.90 + warm * 0.12;
      colors[i3 + 2] = 0.82 + (1 - warm) * 0.12;
      count++;
    }
    offsetAttr.needsUpdate = true;
    metaAttr.needsUpdate = true;
    colorAttr.needsUpdate = true;
    instGeom.instanceCount = count;
  };

  const ready = fetchAndDecodeBakedWorld().then((baked) => {
    if (baked && baked.splatSize === SPLAT_SIZE) {
      bakedSdfGrid = baked.sdfGrid;
      bakedSdfSize = baked.sdfSize;
      splatBuf.set(baked.splatData);
    } else {
      fillWorldSplatProcedural(splatBuf, SPLAT_SIZE);
    }
    splatTex.needsUpdate = true;
    populateGrassFromSplat(splatBuf, SPLAT_SIZE);
  });

  const grassMat = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: grassAtlas },
      uTime: { value: 0 },
      uWindStrength: { value: 1.0 },
      uPlayerPos: { value: new THREE.Vector3(-43.5, 0, 2.0) },
      uLightTint: { value: new THREE.Color('#e6e4cf') },
      uFogColor: { value: new THREE.Color('#d9ecec') },
      uFogDensity: { value: 0.011 }
    },
    vertexShader: /* glsl */ `
      attribute vec3 aOffset;
      attribute vec3 aMeta;
      attribute vec3 aColor;
      uniform float uTime;
      uniform float uWindStrength;
      uniform vec3 uPlayerPos;
      varying vec2 vUv;
      varying vec3 vColor;
      varying float vFogDepth;

      void main() {
        float sc = aMeta.x;
        float flip = aMeta.y;
        float variant = aMeta.z;

        float col = mod(variant, 2.0);
        float row = floor(variant * 0.5);
        vec2 localUv = vec2(flip > 0.0 ? uv.x : (1.0 - uv.x), uv.y);
        vec2 cellUv = mix(vec2(0.016), vec2(0.984), localUv);
        vUv = vec2((col + cellUv.x) * 0.5, (1.0 - row) * 0.5 + cellUv.y * 0.5);

        float tip = uv.y * uv.y;
        float gust = sin(aOffset.x * 0.14 + aOffset.z * 0.09 - uTime * 2.15) * 0.65
                   + sin(aOffset.x * 0.33 - aOffset.z * 0.22 + uTime * 3.35) * 0.35;
        float swayX = floor((gust * 0.24 * uWindStrength) * 16.0) / 16.0;

        vec2 fromP = aOffset.xz - uPlayerPos.xz;
        float dP = length(fromP);
        vec2 push = vec2(0.0);
        if (dP < 1.5 && dP > 0.01) {
          float pushAmt = (1.0 - dP / 1.5) * 0.4;
          push = (fromP / dP) * pushAmt;
        }

        vec3 pos = vec3(
          position.x * sc + (swayX + push.x) * tip,
          position.y * sc * (1.0 - length(push) * 0.26 * tip),
          position.z + push.y * tip
        );

        vec4 worldPos = vec4(aOffset + pos, 1.0);
        vec4 mvPos = viewMatrix * worldPos;
        vFogDepth = -mvPos.z;
        gl_Position = projectionMatrix * mvPos;

        float rootShade = mix(0.76, 1.05, uv.y);
        vColor = aColor * rootShade * (0.94 + 0.11 * gust * tip);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform vec3 uLightTint;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      varying vec2 vUv;
      varying vec3 vColor;
      varying float vFogDepth;

      void main() {
        vec4 tex = texture2D(uMap, vUv);
        if (tex.a < 0.5) discard;
        vec3 col = tex.rgb * vColor * uLightTint;
        float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
        col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    side: THREE.DoubleSide
  });

  const grassField = new THREE.Mesh(instGeom, grassMat);
  grassField.frustumCulled = false;
  scene.add(grassField);

  const skyPalette: Record<TimePhase, THREE.Color> = {
    morning: new THREE.Color('#c8f0ff'),
    afternoon: new THREE.Color('#bce9ff'),
    golden: new THREE.Color('#ffbe78'),
    twilight: new THREE.Color('#444f8a')
  };
  const grassTintPalette: Record<TimePhase, THREE.Color> = {
    morning: new THREE.Color('#f7f8e6'),
    afternoon: new THREE.Color('#fbfff2'),
    golden: new THREE.Color('#ffbc78'),
    twilight: new THREE.Color('#5a6aa0')
  };

  const seasonGroundPresets: Record<
    SeasonType,
    {
      grassTint: THREE.Color;
      dirtTint: THREE.Color;
      tuftMult: THREE.Color;
      snow: number;
      fall: number;
      shallow: THREE.Color;
      mid: THREE.Color;
      deep: THREE.Color;
    }
  > = {
    spring: {
      grassTint: new THREE.Color(0.94, 1.02, 0.90),
      dirtTint: new THREE.Color(0.98, 0.95, 0.90),
      tuftMult: new THREE.Color(0.92, 1.02, 0.88),
      snow: 0.0,
      fall: 0.0,
      shallow: new THREE.Color('#7ee8df'),
      mid: new THREE.Color('#3aa8cc'),
      deep: new THREE.Color('#1f6192')
    },
    summer: {
      grassTint: new THREE.Color(1.02, 1.01, 0.82),
      dirtTint: new THREE.Color(1.03, 0.97, 0.86),
      tuftMult: new THREE.Color(1.02, 1.00, 0.78),
      snow: 0.0,
      fall: 0.0,
      shallow: new THREE.Color('#73e8ec'),
      mid: new THREE.Color('#2c9bd4'),
      deep: new THREE.Color('#185a94')
    },
    fall: {
      grassTint: new THREE.Color(1.18, 0.84, 0.56),
      dirtTint: new THREE.Color(1.04, 0.90, 0.78),
      tuftMult: new THREE.Color(1.28, 0.76, 0.38),
      snow: 0.0,
      fall: 1.0,
      shallow: new THREE.Color('#80c9c2'),
      mid: new THREE.Color('#3b86a3'),
      deep: new THREE.Color('#234f73')
    },
    winter: {
      grassTint: new THREE.Color(0.92, 0.98, 1.08),
      dirtTint: new THREE.Color(0.90, 0.94, 1.02),
      tuftMult: new THREE.Color(0.96, 1.02, 1.12),
      snow: 1.0,
      fall: 0.0,
      shallow: new THREE.Color('#a4e6f7'),
      mid: new THREE.Color('#4c90bd'),
      deep: new THREE.Color('#244d78')
    }
  };

  let savedFogDensity = 0.004;
  let savedRainAmount = 0.0;
  const savedSkyReflect = new THREE.Color('#c8f0ff');

  return {
    splatTex,
    ready,
    setMapCaptureMode(capturing: boolean) {
      if (capturing) {
        grassField.visible = false;
        savedFogDensity = waterMat.uniforms.uFogDensity.value;
        savedRainAmount = waterMat.uniforms.uRainAmount.value;
        savedSkyReflect.copy(waterMat.uniforms.uSkyReflect.value);
        waterMat.uniforms.uFogDensity.value = 0.0;
        waterMat.uniforms.uRainAmount.value = 0.0;
        waterMat.uniforms.uSkyReflect.value.set('#cbe9f5');
      } else {
        grassField.visible = true;
        waterMat.uniforms.uFogDensity.value = savedFogDensity;
        waterMat.uniforms.uRainAmount.value = savedRainAmount;
        waterMat.uniforms.uSkyReflect.value.copy(savedSkyReflect);
      }
    },
    update(timeSec, dt, phase, weather, playerX, playerZ, season = 'spring') {
      const sp = seasonGroundPresets[season];
      const lerpAmt = Math.min(1, dt * 3.0);

      waterMat.uniforms.uTime.value = timeSec;
      waterMat.uniforms.uRainAmount.value = THREE.MathUtils.lerp(
        waterMat.uniforms.uRainAmount.value,
        weather === 'rain' ? 1.0 : 0.0,
        lerpAmt
      );
      waterMat.uniforms.uShallowCol.value.lerp(sp.shallow, lerpAmt);
      waterMat.uniforms.uMidCol.value.lerp(sp.mid, lerpAmt);
      waterMat.uniforms.uDeepCol.value.lerp(sp.deep, lerpAmt);

      const targetSky = skyPalette[phase].clone();
      if (weather === 'rain') targetSky.lerp(new THREE.Color('#7894a8'), 0.48);
      waterMat.uniforms.uSkyReflect.value.lerp(targetSky, lerpAmt);

      grassMat.uniforms.uTime.value = timeSec;
      grassMat.uniforms.uWindStrength.value = THREE.MathUtils.lerp(
        grassMat.uniforms.uWindStrength.value,
        weather === 'rain' ? 1.8 : 1.0,
        lerpAmt
      );
      // Hide green grass blades cleanly under deep Winter snow blanket so snowfields stay pristine!
      grassField.visible = season !== 'winter';
      grassMat.uniforms.uPlayerPos.value.set(playerX, 0, playerZ);
      const targetGrassTint = grassTintPalette[phase].clone().multiply(sp.tuftMult);
      if (weather === 'rain') targetGrassTint.lerp(new THREE.Color('#748c9e'), 0.36);
      grassMat.uniforms.uLightTint.value.lerp(targetGrassTint, lerpAmt);

      if (scene.fog instanceof THREE.FogExp2) {
        waterMat.uniforms.uFogColor.value.copy(scene.fog.color);
        waterMat.uniforms.uFogDensity.value = scene.fog.density;
        grassMat.uniforms.uFogColor.value.copy(scene.fog.color);
        grassMat.uniforms.uFogDensity.value = scene.fog.density;
      }

      const gShader = (groundMat.userData as { shader?: THREE.WebGLProgramParametersWithUniforms }).shader;
      if (gShader) {
        gShader.uniforms.uTime.value = timeSec;
        gShader.uniforms.uSeasonGrassTint.value.lerp(sp.grassTint, lerpAmt);
        gShader.uniforms.uSeasonDirtTint.value.lerp(sp.dirtTint, lerpAmt);
        gShader.uniforms.uSnowAmount.value = THREE.MathUtils.lerp(gShader.uniforms.uSnowAmount.value, sp.snow, lerpAmt);
        gShader.uniforms.uFallAmount.value = THREE.MathUtils.lerp(gShader.uniforms.uFallAmount.value, sp.fall, lerpAmt);
      }
    }
  };
}
