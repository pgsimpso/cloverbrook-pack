import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { assets } from './assetLoader';
import {
  fbm2,
  hash2,
  sampleBeachSandWeight,
  sampleCliffPresence,
  sampleOceanDepth,
  sampleValleyRimDist
} from './terrainAndWater';

interface CliffPolyCollider {
  verts: [number, number][];
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

interface BoulderCollider {
  x: number;
  z: number;
  r: number;
}

function distSqPointToSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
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

function isPointInsideOrNearPoly(px: number, pz: number, poly: CliffPolyCollider, radius: number): boolean {
  if (px < poly.minX - radius || px > poly.maxX + radius || pz < poly.minZ - radius || pz > poly.maxZ + radius) {
    return false;
  }
  const verts = poly.verts;
  const n = verts.length;
  const r2 = radius * radius;
  let inside = false;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const [xi, zi] = verts[i];
    const [xj, zj] = verts[j];
    if ((zi > pz) !== (zj > pz) && px < ((xj - xi) * (pz - zi)) / (zj - zi) + xi) {
      inside = !inside;
    }
    if (distSqPointToSegment(px, pz, xi, zi, xj, zj) <= r2) {
      return true;
    }
  }
  return inside;
}

function makePolyCollider(verts: [number, number][]): CliffPolyCollider {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const [x, z] of verts) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  return { verts, minX, maxX, minZ, maxZ };
}

/**
 * Builds an irregular faceted rocky cliff outcrop (open-ended rock strata side walls)
 * AND a matching mossy grass cap polygon so every mountain peak has crisp square
 * pixel-art cliff strata on its walls and lush sunlit meadow grass on its plateau!
 */
function buildCliffOutcropPair(
  cx: number,
  cz: number,
  radius: number,
  height: number,
  seed: number,
  sides = 7
): { rockSide: THREE.BufferGeometry; grassTop: THREE.BufferGeometry; footprint: [number, number][] } {
  const ringBot: [number, number][] = [];
  const ringTop: [number, number][] = [];
  const baseAngle = seed * 6.28318;

  for (let i = 0; i < sides; i++) {
    const a = baseAngle + (i / sides) * Math.PI * 2;
    const jitter = 0.78 + hash2(seed * 13.7 + i * 3.1, i * 7.3) * 0.42;
    const rb = radius * jitter;
    // Slight inward taper toward top so cliff walls feel naturally terraced & monumental
    const rt = rb * (0.86 + hash2(i * 5.9, seed * 11.1) * 0.08);
    ringBot.push([cx + Math.cos(a) * rb, cz + Math.sin(a) * rb]);
    ringTop.push([cx + Math.cos(a) * rt, cz + Math.sin(a) * rt]);
  }

  // 1. Rock Strata Vertical Side Walls (world-space UVs: 1 cliff tile = 5.2 world units!)
  const tileSpan = 5.2;
  const rPos: number[] = [];
  const rUv: number[] = [];
  let uCursor = (seed * 3.7) % 1;

  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    const [bx0, bz0] = ringBot[i];
    const [bx1, bz1] = ringBot[j];
    const [tx0, tz0] = ringTop[i];
    const [tx1, tz1] = ringTop[j];

    const segLen = Math.hypot(bx1 - bx0, bz1 - bz0);
    const u0 = uCursor;
    const u1 = uCursor + segLen / tileSpan;
    const v1 = height / tileSpan;
    uCursor = u1;

    // Two outward-facing triangles (CCW when viewed from outside)
    rPos.push(
      bx0, 0, bz0,
      tx0, height, tz0,
      bx1, 0, bz1,

      bx1, 0, bz1,
      tx0, height, tz0,
      tx1, height, tz1
    );
    rUv.push(
      u0, 0,
      u0, v1,
      u1, 0,

      u1, 0,
      u0, v1,
      u1, v1
    );
  }

  const rockSide = new THREE.BufferGeometry();
  rockSide.setAttribute('position', new THREE.Float32BufferAttribute(rPos, 3));
  rockSide.setAttribute('uv', new THREE.Float32BufferAttribute(rUv, 2));
  rockSide.computeVertexNormals();

  // 2. Lush Mossy Grass Plateau Cap (slightly overhanging top rim!)
  const gPos: number[] = [];
  const gUv: number[] = [];
  const capY = height + 0.04;
  const grassTileSpan = 4.4;
  const centerY = capY + 0.18; // Subtle sunlit crown doming

  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    const [tx0, tz0] = ringTop[i];
    const [tx1, tz1] = ringTop[j];
    // Overhang slightly (4%) so mossy grass lip frames the rock wall crisply
    const ox0 = cx + (tx0 - cx) * 1.04;
    const oz0 = cz + (tz0 - cz) * 1.04;
    const ox1 = cx + (tx1 - cx) * 1.04;
    const oz1 = cz + (tz1 - cz) * 1.04;

    // Upward-facing triangle (+Y normal)
    gPos.push(
      cx, centerY, cz,
      ox1, capY, oz1,
      ox0, capY, oz0
    );
    gUv.push(
      cx / grassTileSpan, cz / grassTileSpan,
      ox1 / grassTileSpan, oz1 / grassTileSpan,
      ox0 / grassTileSpan, oz0 / grassTileSpan
    );
  }

  const grassTop = new THREE.BufferGeometry();
  grassTop.setAttribute('position', new THREE.Float32BufferAttribute(gPos, 3));
  grassTop.setAttribute('uv', new THREE.Float32BufferAttribute(gUv, 2));
  grassTop.computeVertexNormals();

  return { rockSide, grassTop, footprint: ringBot };
}

export interface ValleyBoundariesHandle {
  update: (timeSec: number, dt: number) => void;
  isBlocked: (x: number, z: number, bodyRadius?: number) => boolean;
}

/**
 * Constructs the organic, non-rectangular natural boundaries enclosing Cloverbrook Valley:
 * - 3 stepped tiers of mossy pixel-art 3D mountain cliffs (West, North, East & coastal headlands)
 * - Grounded mossy granite boulders & coastal sea stacks in Cloverbrook Bay
 * - Lush alpine pine/oak/autumn rim forests perched high on cliff terraces
 * - Animated sparkling Northern Mountain Waterfall feeding Willow Creek!
 */
export function buildNaturalValleyBoundaries(scene: THREE.Scene): ValleyBoundariesHandle {
  const cliffRockPair = assets.getTile('cliff_rock', 1, 1);
  const cliffRockMat = new THREE.MeshStandardMaterial({
    map: cliffRockPair.map,
    normalMap: cliffRockPair.normalMap,
    normalScale: new THREE.Vector2(0.75, 0.75),
    color: new THREE.Color('#f4ede2'),
    roughness: 0.93,
    metalness: 0.0,
    side: THREE.DoubleSide
  });

  const grassPair = assets.getTile('grass_meadow', 1, 1);
  const cliffTopMat = new THREE.MeshStandardMaterial({
    map: grassPair.map,
    normalMap: grassPair.normalMap,
    normalScale: new THREE.Vector2(0.32, 0.32),
    color: new THREE.Color('#dce9be'),
    roughness: 0.95,
    metalness: 0.0
  });

  const rockSideGeoms: THREE.BufferGeometry[] = [];
  const grassTopGeoms: THREE.BufferGeometry[] = [];
  const boulderGeoms: THREE.BufferGeometry[] = [];
  const cliffColliders: CliffPolyCollider[] = [];
  const boulderColliders: BoulderCollider[] = [];

  const placeRimTree = (spriteId: string, x: number, y: number, z: number, sz: number, flip: number) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    const m = assets.createBillboardMesh(spriteId, sz, sz, { normalScale: 0.34, castShadow: false, receiveShadow: true });
    m.scale.x = flip;
    const s = assets.createContactShadow(sz * 0.3);
    g.add(m, s);
    scene.add(g);
  };

  // ── 1. THREE-TIER JAGGED MOUNTAIN CLIFFS (WEST, NORTH & EAST HIGHLANDS) ──
  // Sample a cohesive irregular lattice across the highland zone so front cliff walls form a continuous
  // jagged boundary with genuine walkable recessed coves (1:1 collision against every visible rock face!).
  const step = 7.4;
  for (let gx = -152; gx <= 164; gx += step) {
    for (let gz = -138; gz <= 108; gz += step) {
      const s0 = hash2(gx * 0.31, gz * 0.47);
      const s1 = hash2(gz * 0.29 + 11, gx * 0.53 - 7);
      const x = gx + (s0 - 0.5) * 3.4;
      const z = gz + (s1 - 0.5) * 3.4;

      const cliff = sampleCliffPresence(x, z);
      if (cliff < 0.25) continue;

      const rim = sampleValleyRimDist(x, z);
      // Offset cliff outcrop centers outward so front rock walls ring the valley cleanly without wide gaps
      if (rim < 4.5 || rim > 48) continue;

      // Keep the Northern Waterfall Gorge notch clean for the dedicated waterfall backing cliff & cascade!
      if (Math.abs(x - 58.5) < 10.5 && z > -88 && z < -66) continue;

      // Determine stepped mountain tier from distance outside valley rim
      const noiseH = fbm2(x * 0.07, z * 0.07);
      let height: number;
      let radius: number;
      if (rim < 14.5) {
        // Tier 1: Front valley foothill cliff crags (height 3.0..4.8)
        height = 2.9 + noiseH * 1.8 + ((rim - 4.5) / 10.0) * 1.1;
        radius = 5.2 + s0 * 1.35;
      } else if (rim < 26.0) {
        // Tier 2: Dramatic mid-highland ridge (height 5.8..8.8)
        height = 5.7 + noiseH * 2.8 + ((rim - 14.5) / 11.5) * 1.4;
        radius = 6.8 + s1 * 2.1;
      } else {
        // Tier 3: Towering distant alpine horizon peaks (height 9.2..14.0)
        height = 9.0 + noiseH * 4.6;
        radius = 8.4 + s0 * 2.8;
      }

      const { rockSide, grassTop, footprint } = buildCliffOutcropPair(x, z, radius, height, s0 + s1, rim < 15 ? 7 : 6);
      rockSideGeoms.push(rockSide);
      grassTopGeoms.push(grassTop);
      if (rim < 24) {
        cliffColliders.push(makePolyCollider(footprint));
      }

      // Crown Tier 1 & Tier 2 mossy plateaus with lush alpine rim forests!
      if (rim > 6.2 && rim < 32 && hash2(gx * 1.7, gz * 2.3) > 0.32) {
        const treeRoll = hash2(gx * 3.1, gz * 1.9);
        // More pines in northern & eastern highlands, warm oaks & autumn maples on western ridges!
        const isNorthEast = z < -30 || x > 65;
        const sprite =
          isNorthEast
            ? treeRoll < 0.68
              ? 'tree_pine'
              : treeRoll < 0.88
                ? 'tree_autumn'
                : 'tree_oak'
            : treeRoll < 0.42
              ? 'tree_pine'
              : treeRoll < 0.72
                ? 'tree_oak'
                : 'tree_autumn';
        const sz = 4.9 + s1 * 1.5;
        placeRimTree(sprite, x + (s0 - 0.5) * 2.2, height + 0.14, z + (s1 - 0.5) * 2.0, sz, s0 > 0.5 ? 1 : -1);
      }
    }
  }

  // ── 2. GROUNDED CLIFF-FOOT BOULDERS & COASTAL SEA STACKS ─────────────────
  const addBoulder = (bx: number, by: number, bz: number, rx: number, ry: number, rz: number, rotY: number) => {
    const raw = new THREE.DodecahedronGeometry(1, 0);
    const g = raw.index ? raw.toNonIndexed() : raw;
    g.scale(rx, ry, rz);
    g.rotateY(rotY);
    g.translate(bx, by, bz);
    boulderGeoms.push(g);
    boulderColliders.push({ x: bx, z: bz, r: Math.max(rx, rz) * 0.78 });
  };

  // Mossy boulders hugging the exact base seam of Tier 1 cliffs!
  for (let bx = -112; bx <= 144; bx += 5.4) {
    for (let bz = -108; bz <= 96; bz += 5.4) {
      const s0 = hash2(bx * 0.73, bz * 0.59);
      const s1 = hash2(bz * 0.41, bx * 0.83);
      const x = bx + (s0 - 0.5) * 3.2;
      const z = bz + (s1 - 0.5) * 3.2;
      const rim = sampleValleyRimDist(x, z);
      if (rim < -0.5 || rim > 2.4) continue;
      if (sampleCliffPresence(x, z) < 0.06) continue;
      if (s0 < 0.35) continue;

      const rad = 0.85 + s1 * 1.25;
      addBoulder(x, rad * 0.42, z, rad * 1.15, rad * 0.72, rad * 0.95, s0 * Math.PI * 2);
    }
  }

  // East-Central Rocky Highland Ridge sealing Pine Woods from South Ford until the Rank 2 Covered Bridge is repaired!
  // Extends naturally from the east bluff (x = 104, z = -3) to Willow Creek's east bank (x = 64, z = -3),
  // leaving Starlight Lake (z >= 34), South Ford (z = 44), and Covered Bridge (z = -24) 100% open & picturesque!
  const eastRidgeSpots: [number, number, number, number][] = [
    [66.2, -3.5, 4.9, 3.8],
    [72.4, -2.2, 5.4, 4.6],
    [79.2, -3.8, 5.8, 5.2],
    [86.5, -2.5, 5.6, 5.5],
    [93.8, -3.4, 5.8, 5.8],
    [101.2, -2.4, 6.2, 6.2],
    [75.8, 2.2, 4.6, 3.6],
    [83.0, 2.8, 4.8, 3.9],
    [90.5, 2.4, 5.1, 4.2]
  ];
  eastRidgeSpots.forEach(([ex, ez, rad, h], idx) => {
    const { rockSide, grassTop, footprint } = buildCliffOutcropPair(ex, ez, rad, h, idx * 0.61 + 0.27, 7);
    rockSideGeoms.push(rockSide);
    grassTopGeoms.push(grassTop);
    cliffColliders.push(makePolyCollider(footprint));
    addBoulder(ex - rad * 0.45, 0.55, ez + rad * 0.55, 1.4, 0.9, 1.2, idx * 1.1);
    addBoulder(ex + rad * 0.35, 0.5, ez - rad * 0.55, 1.25, 0.85, 1.1, idx * 1.7);
    if (idx % 2 === 0) {
      placeRimTree('tree_pine', ex, h + 0.14, ez, 5.1, idx % 4 === 0 ? 1 : -1);
    }
  });

  // Scenic coastal sea stacks & mossy islets rising out of Cloverbrook Bay's sparkling surf!
  const seaStackSpots: [number, number, number, number][] = [
    [-46, 102, 4.4, 2.8],
    [-22, 112, 5.2, 3.6],
    [18, 114, 4.8, 3.1],
    [48, 108, 3.8, 2.4],
    [78, 113, 5.5, 3.8],
    [122, 116, 4.6, 3.2],
    [-64, 92, 6.0, 4.2], // SW rocky headland sea stack
    [138, 96, 6.2, 4.5]  // SE rocky headland sea stack
  ];
  seaStackSpots.forEach(([sx, sz, rad, h], idx) => {
    const { rockSide, grassTop, footprint } = buildCliffOutcropPair(sx, sz, rad, h, idx * 0.47 + 0.13, 7);
    rockSideGeoms.push(rockSide);
    grassTopGeoms.push(grassTop);
    cliffColliders.push(makePolyCollider(footprint));
    addBoulder(sx + rad * 0.75, 0.55, sz + rad * 0.35, 1.35, 0.9, 1.15, idx * 1.2);
    if (idx % 2 === 0) {
      placeRimTree('tree_pine', sx, h + 0.15, sz, 4.6, idx % 4 === 0 ? 1 : -1);
    }
  });

  // Coastal beach driftwood/reeds scattered softly along Cloverbrook Bay's sandy dunes!
  for (let cx = -42; cx <= 118; cx += 9.5) {
    const s0 = hash2(cx * 0.81, 91.3);
    for (let cz = 82; cz <= 106; cz += 2.0) {
      if (sampleBeachSandWeight(cx, cz) > 0.45 && sampleOceanDepth(cx, cz) < 0.02 && sampleValleyRimDist(cx, cz) < -1.5) {
        if (s0 > 0.36) {
          const g = new THREE.Group();
          g.position.set(cx + (s0 - 0.5) * 3.0, 0, cz);
          const reed = assets.createBillboardMesh('prop_reeds', 1.38, 1.52, { normalScale: 0.34 });
          if (s0 > 0.68) reed.scale.x = -1;
          g.add(reed, assets.createContactShadow(0.38));
          scene.add(g);
        }
        break;
      }
    }
  }

  // Merge all static cliff walls, mossy grass caps & boulders into just 3 ultra-fast GPU draw calls!
  if (rockSideGeoms.length > 0) {
    const mergedRocks = mergeGeometries(rockSideGeoms, false);
    if (mergedRocks) {
      const rockMesh = new THREE.Mesh(mergedRocks, cliffRockMat);
      rockMesh.castShadow = true;
      rockMesh.receiveShadow = true;
      scene.add(rockMesh);
    }
    rockSideGeoms.forEach((g) => g.dispose());
  }

  if (grassTopGeoms.length > 0) {
    const mergedCaps = mergeGeometries(grassTopGeoms, false);
    if (mergedCaps) {
      const capMesh = new THREE.Mesh(mergedCaps, cliffTopMat);
      capMesh.receiveShadow = true;
      scene.add(capMesh);
    }
    grassTopGeoms.forEach((g) => g.dispose());
  }

  if (boulderGeoms.length > 0) {
    const mergedBoulders = mergeGeometries(boulderGeoms, false);
    if (mergedBoulders) {
      const bMesh = new THREE.Mesh(mergedBoulders, cliffRockMat);
      bMesh.castShadow = true;
      bMesh.receiveShadow = true;
      scene.add(bMesh);
    }
    boulderGeoms.forEach((g) => g.dispose());
  }

  // ── 3. SPARKLING NORTHERN MOUNTAIN WATERFALL (WILLOW CREEK SOURCE!) ──────
  // Flanking dramatic gorge cliffs right behind Willow Creek at x = 58.5, z = -76
  const wfBacking = buildCliffOutcropPair(58.5, -86.2, 8.6, 8.4, 0.77, 7);
  const wfLeft = buildCliffOutcropPair(49.2, -80.5, 6.2, 6.2, 0.21, 7);
  const wfRight = buildCliffOutcropPair(67.8, -80.5, 6.2, 6.4, 0.59, 7);
  for (const part of [wfBacking, wfLeft, wfRight]) {
    const rm = new THREE.Mesh(part.rockSide, cliffRockMat);
    const gm = new THREE.Mesh(part.grassTop, cliffTopMat);
    rm.castShadow = true;
    gm.receiveShadow = true;
    scene.add(rm, gm);
    cliffColliders.push(makePolyCollider(part.footprint));
  }
  placeRimTree('tree_pine', 54.0, 8.5, -86.5, 5.4, 1);
  placeRimTree('tree_pine', 63.0, 8.5, -86.0, 5.6, -1);
  placeRimTree('tree_pine', 48.5, 6.3, -80.5, 5.0, 1);
  placeRimTree('tree_pine', 68.5, 6.5, -80.5, 5.2, -1);

  const waterfallMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uTopCol: { value: new THREE.Color('#9ae0db') },
      uMidCol: { value: new THREE.Color('#53a6be') },
      uFoamCol: { value: new THREE.Color('#f2fbfa') }
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uTopCol;
      uniform vec3 uMidCol;
      uniform vec3 uFoamCol;
      varying vec2 vUv;

      float wfHash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }

      void main() {
        // Crisp pixel-art waterfall curtain pouring downward!
        vec2 p = floor(vUv * vec2(28.0, 44.0)) / vec2(28.0, 44.0);
        float edgeFade = smoothstep(0.0, 0.14, p.x) * smoothstep(1.0, 0.86, p.x);
        if (edgeFade < 0.08) discard;

        float stream = sin(p.x * 26.0) * 0.5 + 0.5;
        float fall1 = fract(p.y * 2.6 + uTime * 1.45 + wfHash(vec2(floor(p.x * 24.0), 1.0)));
        float fall2 = fract(p.y * 4.2 + uTime * 2.1 + stream * 0.5);
        float streak = smoothstep(0.55, 0.88, fall1) * 0.6 + smoothstep(0.65, 0.92, fall2) * 0.5;

        vec3 col = mix(uMidCol, uTopCol, p.y * 0.6 + stream * 0.3);
        col = mix(col, uFoamCol, clamp(streak * 0.65, 0.0, 0.85));

        // Churning foam lip at top crest and bottom plunge splash!
        float topCrest = smoothstep(0.86, 0.98, p.y);
        float bottomSplash = smoothstep(0.22, 0.0, p.y);
        col = mix(col, uFoamCol, max(topCrest * 0.72, bottomSplash * 0.92));

        gl_FragColor = vec4(col, 0.92 * edgeFade);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide
  });

  const waterfallCurtain = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 7.9), waterfallMat);
  waterfallCurtain.position.set(58.5, 3.95, -75.2);
  waterfallCurtain.rotation.x = -0.18;
  scene.add(waterfallCurtain);

  // Churning white foam plunge ring at the foot of the waterfall
  const plungeFoam = new THREE.Mesh(
    new THREE.CircleGeometry(4.4, 20),
    new THREE.MeshBasicMaterial({ color: '#eefaf8', transparent: true, opacity: 0.72, depthWrite: false })
  );
  plungeFoam.rotation.x = -Math.PI / 2;
  plungeFoam.position.set(58.5, 0.08, -73.4);
  scene.add(plungeFoam);

  return {
    update(timeSec, _dt) {
      waterfallMat.uniforms.uTime.value = timeSec;
      const pulse = 1.0 + Math.sin(timeSec * 4.8) * 0.07;
      plungeFoam.scale.set(pulse, 1.0 + Math.cos(timeSec * 3.6) * 0.06, 1);
    },
    isBlocked(x: number, z: number, bodyRadius = 0.45): boolean {
      for (let i = 0; i < cliffColliders.length; i++) {
        if (isPointInsideOrNearPoly(x, z, cliffColliders[i], bodyRadius)) return true;
      }
      for (let i = 0; i < boulderColliders.length; i++) {
        const b = boulderColliders[i];
        const rSum = b.r + bodyRadius;
        const dx = x - b.x;
        const dz = z - b.z;
        if (dx * dx + dz * dz < rSum * rSum) return true;
      }
      return false;
    }
  };
}
