import * as THREE from 'three';
import { assets } from './assetLoader';

export interface LandmarkCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface LandmarkBuildResult {
  group: THREE.Group;
  colliders: LandmarkCollider[];
  lanternLights: THREE.PointLight[];
  update?: (timeSec: number, dt: number, active?: boolean) => void;
}

type Point = [number, number, number];
const PI = Math.PI;
const sides = [-1, 1];
const espresso = 0x4e3529;
const oak = 0x865034;
const cedar = 0xc47b43;
const honey = 0xf0b96b;
const brass = 0xe6a344;
const iron = 0x463948;
const unitBox = new THREE.BoxGeometry();
const solid = new THREE.MeshStandardMaterial({ roughness: 0.9 });
const glow = new THREE.MeshStandardMaterial({
  color: 0xffedaa, emissive: 0xffa335, emissiveIntensity: 2.2
});

function tile(id: string, u = 1, v = 1, color = 0xffffff) {
  return new THREE.MeshStandardMaterial({
    ...assets.getTile(id, u, v), color, roughness: 0.88,
    normalScale: new THREE.Vector2(0.75, 0.75)
  });
}

function groupAt(parent: THREE.Object3D, name: string, x: number, y: number, z: number) {
  const group = new THREE.Group();
  group.name = name;
  group.position.set(x, y, z);
  parent.add(group);
  return group;
}

function footprint(x: number, z: number, w: number, d: number): LandmarkCollider {
  return { minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 };
}

function mesh(parent: THREE.Group, geometry: THREE.BufferGeometry, material: THREE.Material,
              x: number, y: number, z: number) {
  const part = new THREE.Mesh(geometry, material);
  part.position.set(x, y, z);
  part.castShadow = part.receiveShadow = true;
  parent.add(part);
  return part;
}

// Batch the planks, joinery and trim by material within each independently moving part.
class Blocks {
  private batches = new Map<THREE.Material, { pose: THREE.Object3D; color: number }[]>();

  box(finish: THREE.Material | number, x: number, y: number, z: number, w: number, h: number, d: number) {
    const pose = new THREE.Object3D();
    pose.position.set(x, y, z);
    pose.scale.set(w, h, d);
    const material = typeof finish === 'number' ? solid : finish;
    if (!this.batches.has(material)) this.batches.set(material, []);
    this.batches.get(material)!.push({ pose, color: typeof finish === 'number' ? finish : 0xffffff });
    return pose;
  }

  beam(color: number, from: Point, to: Point, width: number, depth = width) {
    const start = new THREE.Vector3(...from);
    const delta = new THREE.Vector3(...to).sub(start);
    const mid = start.addScaledVector(delta, 0.5);
    const beam = this.box(color, mid.x, mid.y, mid.z, width, delta.length(), depth);
    beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize());
    return beam;
  }

  addTo(parent: THREE.Group) {
    for (const [material, parts] of this.batches) {
      const batch = new THREE.InstancedMesh(unitBox, material, parts.length);
      parts.forEach(({ pose, color }, i) => {
        pose.updateMatrix();
        batch.setMatrixAt(i, pose.matrix);
        if (material === solid) batch.setColorAt(i, new THREE.Color(color));
      });
      batch.castShadow = batch.receiveShadow = material !== glow;
      parent.add(batch);
    }
  }
}

function lantern(group: THREE.Group, b: Blocks, x: number, hookY: number, z: number, drop = 0.55) {
  const y = hookY - drop;
  b.box(iron, x, hookY - drop / 2, z, 0.04, drop, 0.04);
  b.box(glow, x, y, z, 0.29, 0.39, 0.29);
  for (const s of sides) {
    b.box(iron, x, y + s * 0.22, z, 0.4, 0.07, 0.4);
    for (const t of sides) b.box(espresso, x + s * 0.15, y, z + t * 0.15, 0.04, 0.4, 0.04);
  }
  b.box(brass, x, y + 0.29, z, 0.23, 0.09, 0.23);
  b.box(brass, x, y - 0.29, z, 0.09, 0.09, 0.09).rotation.z = PI / 4;
  const light = new THREE.PointLight(0xffbd61, 2.4, 7, 1.5);
  light.position.set(x, y, z);
  group.add(light);
  return light;
}

function windowPane(group: THREE.Group, x: number, y: number, z: number, size: number) {
  const glass = tile('cottage_window');
  glass.emissiveMap = assets.getWindowEmissive();
  glass.emissive.setHex(0xffbe5e);
  glass.emissiveIntensity = 1.6;
  return mesh(group, new THREE.PlaneGeometry(size, size), glass, x, y, z);
}

function octagon(group: THREE.Group, finish: number | THREE.Material, y: number,
                 bottom: number, top: number, height: number) {
  const material = typeof finish === 'number' ? new THREE.MeshStandardMaterial({ color: finish }) : finish;
  const geometry = new THREE.CylinderGeometry(top, bottom, height, 8, 1, false, PI / 8);
  return mesh(group, geometry, material, 0, y, 0);
}

export function createWindmill(scene: THREE.Scene, x: number, z: number): LandmarkBuildResult {
  const group = groupAt(scene, 'Windmill', x, 0, z);
  const b = new Blocks();
  octagon(group, tile('cobble_lane', 4, 0.45, 0xd4c7b9), 0.45, 2.38, 2.19, 0.9);
  octagon(group, tile('wall_stucco', 8, 2), 3.85, 2.12, 1.51, 6);
  for (let i = 0; i < 8; i++) {
    const a = (i + 0.5) * PI / 4;
    const corner = (r: number, y: number): Point => [r * Math.sin(a), y, r * Math.cos(a)];
    b.beam(oak, corner(2.12, 0.88), corner(1.51, 6.85), 0.15);
    b.beam(espresso, corner(1.59, 6.1), corner(2.05, 6.82), 0.14);
  }
  octagon(group, espresso, 0.9, 2.27, 2.24, 0.2);
  octagon(group, oak, 3.8, 1.92, 1.9, 0.17);
  octagon(group, espresso, 6.83, 2.1, 2.14, 0.24);
  octagon(group, cedar, 7.03, 2.25, 1.96, 0.22);
  octagon(group, tile('roof_terracotta', 5, 1), 7.42, 2.3, 1.51, 0.72);
  octagon(group, espresso, 7.78, 1.6, 1.6, 0.12);
  octagon(group, tile('roof_terracotta', 4, 1), 8.63, 1.76, 0.1, 1.65);
  octagon(group, brass, 9.56, 0.18, 0.04, 0.38);

  b.box(espresso, 0, 1.23, 2.05, 1.31, 2.24, 0.29);
  b.box(tile('wood_planks'), 0, 1.2, 2.21, 1.06, 2.03, 0.06);
  b.box(brass, 0.35, 1.14, 2.27, 0.13, 0.13, 0.1);
  b.box(0xc7a88c, 0, 0.1, 2.36, 1.65, 0.2, 0.64);
  windowPane(group, 0, 3.04, 1.8, 1.23).rotation.x = -0.094;
  b.box(oak, 0, 2.44, 1.88, 1.36, 0.11, 0.26);
  for (const s of sides) {
    windowPane(group, s * 1.14, 4.65, 1.14, 1.2).rotation.set(-0.094, s * PI / 4, 0, 'YXZ');
  }
  b.box(espresso, 0, 5.96, 1.98, 0.41, 0.41, 1.43);
  b.addTo(group);

  const rotor = groupAt(group, 'Sails', 0, 5.96, 2.74);
  const sails = new Blocks();
  for (let i = 0; i < 4; i++) {
    const angle = i * PI / 2;
    const panel = (color: number, u: number, v: number, depth: number, w: number, h: number, d: number) => {
      const px = u * Math.cos(angle) - v * Math.sin(angle);
      const py = u * Math.sin(angle) + v * Math.cos(angle);
      sails.box(color, px, py, depth, w, h, d).rotation.z = angle;
    };
    panel(espresso, 0, 2.16, 0, 0.15, 4.36, 0.17);
    panel(oak, 0.95, 2.72, 0, 0.07, 3.2, 0.08);
    for (let j = 0; j < 5; j++) {
      panel(j % 2 ? 0xfff2ce : 0xf5dfb6, 0.48, 1.44 + j * 0.63, 0, 0.91, 0.62, 0.05);
      panel(cedar, 0.47, 1.13 + j * 0.63, 0.046, 1.09, 0.055, 0.07);
    }
    panel(0xb84a3e, 0.49, 4.07, 0.035, 0.86, 0.19, 0.03);
    panel(oak, 0.47, 4.29, 0.045, 1.1, 0.1, 0.1);
  }
  sails.addTo(rotor);
  mesh(rotor, new THREE.CylinderGeometry(0.34, 0.42, 0.44, 8),
    new THREE.MeshStandardMaterial({ color: oak }), 0, 0, 0.1).rotation.x = PI / 2;
  mesh(rotor, new THREE.DodecahedronGeometry(0.2),
    new THREE.MeshStandardMaterial({ color: brass }), 0, 0, 0.34);
  let angle = PI / 5;
  rotor.rotation.z = angle;
  return {
    group, colliders: [footprint(x, z, 4.82, 4.82)], lanternLights: [],
    update(timeSec, dt, active = true) {
      if (active) angle = rotor.rotation.z - dt * 0.56;
      rotor.rotation.z = active ? angle : angle + 0.038 * Math.sin(timeSec * 1.6) + 0.009 * Math.sin(timeSec * 4.7);
    }
  };
}

// Ridge runs along X. Both slopes have their scalloped tile edges facing downhill.
function gabledRoof(b: Blocks, length: number, halfDepth: number, eave: number, rise: number) {
  const slope = Math.hypot(halfDepth, rise);
  const slate = tile('roof_slate', length / 4, slope / 4);
  const pitch = Math.atan2(rise, halfDepth);
  for (const s of sides) {
    const roof = b.box(slate, 0, eave + rise / 2, s * halfDepth / 2, length, 0.17, slope);
    roof.rotation.set(pitch, s === 1 ? 0 : PI, 0, 'YXZ');
    b.box(espresso, 0, eave - 0.09, s * halfDepth, length + 0.06, 0.2, 0.18);
    for (const end of sides) {
      b.box(cedar, end * length / 2, eave + rise / 2, s * halfDepth / 2,
        0.14, 0.25, slope + 0.18).rotation.x = s * pitch;
    }
  }
  b.box(0xb84a3e, 0, eave + rise + 0.07, 0, length + 0.35, 0.21, 0.31);
}

// The mill and boathouse share a framed gable and recessed entrance.
function cottage(group: THREE.Group, b: Blocks, width: number, depth: number, wood: boolean) {
  const hx = width / 2, hz = depth / 2;
  const wall = wood ? tile('wood_planks', 1.5, 1) : tile('wall_stucco', 2, 1);
  b.box(tile('cobble_lane', 1.5, 0.22, 0xc7b7ad), 0, 0.27, 0, width + 0.22, 0.54, depth + 0.22);
  b.box(wall, 0, 1.88, 0, width, 2.82, depth);
  const pitch = 0.66;
  const gable = new THREE.Shape();
  gable.moveTo(-hz, 0);
  gable.lineTo(hz, 0);
  gable.lineTo(0, hz * pitch);
  gable.closePath();
  const infill = new THREE.ShapeGeometry(gable);
  const plaster = new THREE.MeshStandardMaterial({ color: wood ? 0xd08c52 : 0xffe8c8 });
  for (const s of sides) {
    mesh(group, infill, plaster, s * hx, 3.27, 0).rotation.y = s * PI / 2;
    b.box(espresso, hx * s, 3.23, 0, 0.2, 0.2, depth + 0.18);
    b.box(oak, hx * s, 3.24 + hz * pitch / 2, 0, 0.2, hz * pitch, 0.18);
    b.box(espresso, 0, 3.23, hz * s, width, 0.23, 0.2);
    for (const t of sides) {
      b.box(espresso, s * hx, 1.9, t * hz, 0.23, 2.95, 0.23);
      b.beam(oak, [s * hx, 2.43, t * hz], [s * (hx - 0.78), 3.24, t * hz], 0.15);
      b.beam(espresso, [s * hx, 3.25, t * hz], [s * hx, 3.27 + hz * pitch, 0], 0.15);
    }
    windowPane(group, s * width * 0.28, 1.74, hz + 0.02, 1.16);
    b.box(oak, s * width * 0.28, 1.14, hz + 0.09, 1.34, 0.12, 0.27);
  }
  gabledRoof(b, width + 0.84, hz + 0.52, 3.27 - pitch * 0.52, (hz + 0.52) * pitch);
  b.box(espresso, 0, 1.26, hz + 0.07, 1.42, 2.34, 0.16);
  b.box(wood ? 0x426c71 : oak, 0, 1.24, hz + 0.17, 1.13, 2.07, 0.08);
  for (const h of [0.59, 1.9]) b.box(iron, -0.34, h, hz + 0.22, 0.45, 0.09, 0.06);
  b.box(brass, 0.37, 1.19, hz + 0.26, 0.12, 0.14, 0.12);
  b.box(0xc3a988, 0, 0.11, hz + 0.35, 1.78, 0.22, 0.74);
}

export function createWaterwheelMill(scene: THREE.Scene, x: number, z: number): LandmarkBuildResult {
  const group = groupAt(scene, 'Waterwheel mill', x, 0, z);
  const b = new Blocks();
  cottage(group, b, 5.8, 4.4, false);
  // Mossy stone riverbank retaining foundation along the east creek-facing wall
  b.box(tile('cobble_lane', 1.4, 0.35, 0xa89f92), 2.92, 0.08, 0, 0.44, 0.78, 4.68);
  b.box(tile('cobble_lane', 0.4, 0.8, 0xc48a78), -1.73, 4.53, -0.75, 0.81, 2.46, 0.78);
  b.box(espresso, -1.73, 5.77, -0.75, 1, 0.2, 0.95);
  b.box(0xa14d39, -1.73, 5.95, -0.75, 0.69, 0.21, 0.66);
  b.box(espresso, 0, 2.98, 2.58, 0.14, 0.14, 0.88);
  const light = lantern(group, b, 0, 2.98, 2.89, 0.46);
  b.box(espresso, 3.62, 1.36, 0, 1.72, 0.29, 0.29);
  b.addTo(group);

  const wheel = groupAt(group, 'Paddle wheel', 3.85, 1.36, 0);
  const rim = new Blocks();
  const step = PI / 8;
  for (let i = 0; i < 16; i++) {
    const a = i * step;
    const radial = (dx: number, r: number, angle = a): Point => [dx, r * Math.cos(angle), r * Math.sin(angle)];
    rim.box(i % 2 ? cedar : 0xa76841, ...radial(0, 1.48), 1.15, 0.38, 0.12).rotation.x = a;
    for (const dx of [-0.44, 0.44]) {
      rim.beam(oak, radial(dx, 1.32), radial(dx, 1.32, a + step), 0.17);
      if (i % 2 === 0) rim.beam(espresso, [dx, 0, 0], radial(dx, 1.32), 0.14);
    }
    rim.box(brass, ...radial(0.54, 1.32), 0.06, 0.09, 0.09).rotation.x = a;
  }
  rim.addTo(wheel);
  mesh(wheel, new THREE.CylinderGeometry(0.32, 0.32, 1.24, 10),
    new THREE.MeshStandardMaterial({ color: cedar }), 0, 0, 0).rotation.z = PI / 2;
  mesh(wheel, new THREE.CylinderGeometry(0.18, 0.18, 0.15, 8),
    new THREE.MeshStandardMaterial({ color: iron }), 0.64, 0, 0).rotation.z = PI / 2;

  // Frothy white waterwake & churn ripple directly on the creek surface beneath the paddles!
  const wakeMat = new THREE.MeshBasicMaterial({ color: 0xeafbfa, side: THREE.DoubleSide, transparent: true, opacity: 0.68, depthWrite: false });
  const wakeRing = new THREE.Mesh(new THREE.RingGeometry(0.65, 1.05, 18), wakeMat);
  wakeRing.rotation.x = -PI / 2;
  wakeRing.scale.set(0.75, 1.38, 1);
  wakeRing.position.set(3.85, 0.06, 0.18);
  group.add(wakeRing);

  const foam = new THREE.InstancedMesh(unitBox, new THREE.MeshBasicMaterial({ color: 0xf0fffe }), 15);
  group.add(foam);
  const splash = new THREE.Object3D();
  function update(timeSec: number, dt: number) {
    wheel.rotation.x -= 0.83 * dt;
    const wakePulse = (timeSec * 0.9) % 1;
    wakeRing.scale.set(0.68 + wakePulse * 0.35, 1.15 + wakePulse * 0.55, 1);
    wakeMat.opacity = (1 - wakePulse) * 0.65;
    for (let i = 0; i < foam.count; i++) {
      const t = (timeSec * 1.55 + i * 0.381) % 1;
      splash.position.set(3.85 + Math.sin(i * 4) * 0.54, 0.07 + (1.2 + 0.5 * Math.sin(i)) * t * (1 - t),
        0.43 + t * (0.6 + 0.22 * Math.cos(i)));
      splash.rotation.set(t * 4, i, i + t * 3);
      splash.scale.setScalar(0.04 + 0.12 * (1 - t));
      splash.updateMatrix();
      foam.setMatrixAt(i, splash.matrix);
    }
    foam.instanceMatrix.needsUpdate = true;
    foam.computeBoundingSphere();
  }
  update(0, 0);
  return {
    group, colliders: [footprint(x, z, 6.02, 4.62), footprint(x + 3.85, z, 1.54, 3.34)],
    lanternLights: [light], update
  };
}

export function createCoveredBridge(scene: THREE.Scene, x: number, z: number, length = 16): LandmarkBuildResult {
  const group = groupAt(scene, 'Covered bridge', x, 0, z);
  const b = new Blocks();
  const lanternLights: THREE.PointLight[] = [];
  const bays = Math.max(1, Math.round(length / 2.65));
  const span = length / bays;
  const end = length / 2;
  b.box(tile('wood_planks', length / 4, 0.85), 0, 0.11, 0, length, 0.22, 3.4);
  for (const s of sides) {
    const rail = s * 1.55;
    b.box(espresso, 0, 0.07, rail, length, 0.34, 0.28);
    b.box(cedar, 0, 0.95, rail, length, 0.15, 0.18);
    b.box(espresso, 0, 3.19, rail, length, 0.21, 0.23);
    for (let i = 0; i <= bays; i++) {
      const px = -end + i * span;
      b.box(oak, px, 1.65, rail, 0.23, 3.25, 0.24);
      b.box(espresso, px, 0.42, rail, 0.32, 0.41, 0.32);
      b.box(honey, px, 2.93, rail, 0.28, 0.1, 0.28);
      if (i < bays) {
        const [low, high] = i % 2 ? [3.13, 0.35] : [0.35, 3.13];
        b.beam(oak, [px, low, rail], [px + span, high, rail], 0.15);
        b.box(brass, px, low, rail + s * 0.17, 0.11, 0.11, 0.055);
      }
    }
    const portal = s * end;
    b.box(espresso, portal, 3.18, 0, 0.27, 0.23, 3.54);
    b.box(cedar, portal, 3.84, 0, 0.18, 1.27, 0.18);
    for (const t of sides) {
      b.beam(oak, [portal, 2.38, t * 1.52], [portal, 3.18, t * 0.82], 0.17);
      b.beam(oak, [portal, 3.18, t * 1.17], [portal, 4.04, 0], 0.12);
    }
    lanternLights.push(lantern(group, b, portal, 3.13, 0, 0.49));
  }
  gabledRoof(b, length + 0.85, 2.07, 2.99, 1.49);
  b.addTo(group);
  return { group, colliders: [], lanternLights };
}

export function createOverlookGazebo(scene: THREE.Scene, x: number, z: number): LandmarkBuildResult {
  const group = groupAt(scene, 'Overlook gazebo', x, 0, z);
  const b = new Blocks();
  const colliders: LandmarkCollider[] = [];
  octagon(group, espresso, 0.17, 2.61, 2.61, 0.34);
  octagon(group, tile('wood_planks'), 0.4, 2.71, 2.71, 0.16);
  for (let i = 0; i < 3; i++) {
    b.box(i === 1 ? cedar : 0xd79353, 0, (3 - i) * 0.07, 2.66 + i * 0.34, 1.81, (3 - i) * 0.14, 0.34);
  }

  const radius = 2.46;
  for (let i = 0; i < 8; i++) {
    const angle = i * PI / 4;
    const side = (u: number, y: number): Point => {
      const r = radius * Math.cos(PI / 8);
      return [r * Math.sin(angle) + u * Math.cos(angle), y, r * Math.cos(angle) - u * Math.sin(angle)];
    };
    const half = radius * Math.sin(PI / 8);
    const [px, , pz] = side(-half, 0);
    b.box(oak, px, 2, pz, 0.19, 3.1, 0.19);
    b.box(espresso, px, 0.67, pz, 0.28, 0.38, 0.28);
    b.box(honey, px, 3.18, pz, 0.25, 0.1, 0.25);
    b.box(espresso, ...side(0, 3.48), half * 2 + 0.1, 0.24, 0.24).rotation.y = angle;
    for (const s of sides) b.beam(cedar, side(s * half, 2.85), side(s * (half - 0.55), 3.47), 0.12);
    if (i === 0) continue; // Leave the +Z stairway open.
    for (const h of [0.66, 1.34]) {
      b.box(cedar, ...side(0, h), half * 2, 0.12, 0.15).rotation.y = angle;
    }
    for (let j = -2; j <= 2; j++) b.box(oak, ...side(j * 0.3, 1), 0.09, 0.66, 0.09);
  }
  octagon(group, espresso, 3.59, 3.04, 3.06, 0.16);
  octagon(group, tile('roof_slate', 6, 1), 4.52, 3.17, 0.12, 1.79);
  for (let i = 0; i < 8; i++) {
    const a = (i + 0.5) * PI / 4;
    b.beam(0x485269, [3.16 * Math.sin(a), 3.65, 3.16 * Math.cos(a)], [0, 5.47, 0], 0.09);
  }
  octagon(group, brass, 5.59, 0.19, 0.03, 0.46);
  const light = lantern(group, b, 0, 3.54, 0, 0.76);
  b.addTo(group);
  // Seamless octagonal deck/railing & stair-edge collisions are handled analytically in worldBuilder.ts
  return { group, colliders: [], lanternLights: [light] };
}

export function createBoathouseAndRowboat(scene: THREE.Scene, x: number, z: number): LandmarkBuildResult {
  const group = groupAt(scene, 'Starlight boathouse', x, 0, z);
  const b = new Blocks();
  cottage(group, b, 4.6, 3.8, true);
  b.box(tile('wood_planks', 1.35, 0.64), 5, 0.19, 0, 5.4, 0.24, 2.56);
  for (const s of sides) {
    b.box(espresso, 5, 0.09, s * 1.2, 5.4, 0.28, 0.16);
    for (const px of [2.8, 5.04, 7.42]) {
      b.box(oak, px, 0.21, s * 1.22, 0.23, 0.97, 0.23);
      b.box(honey, px, 0.57, s * 1.22, 0.25, 0.08, 0.25);
    }
  }
  b.box(espresso, 7.42, 1.47, -1.22, 0.18, 2.5, 0.18);
  b.box(cedar, 7.42, 2.63, -0.91, 0.16, 0.15, 1);
  b.beam(oak, [7.42, 2.1, -1.22], [7.42, 2.62, -0.7], 0.1);
  const light = lantern(group, b, 7.42, 2.61, -0.55);
  b.addTo(group);

  const boat = groupAt(group, 'Rowboat', 5.7, 0.07, 2.2);
  const hull = new Blocks();
  // Paired gunwales trace the tapered bow and squared stern.
  const stations = [[-1.54, 0.32], [-0.87, 0.57], [0.61, 0.57], [1.22, 0.39], [1.67, 0]];
  for (const s of sides) {
    for (let i = 1; i < stations.length; i++) {
      const [x0, r0] = stations[i - 1], [x1, r1] = stations[i];
      const yaw = -Math.atan2(s * (r1 - r0), x1 - x0);
      const length = Math.hypot(x1 - x0, r1 - r0) + 0.05;
      const cx = (x0 + x1) / 2, cz = s * (r0 + r1) / 2;
      hull.box(oak, cx, 0.11, cz, length, 0.39, 0.1).rotation.y = yaw;
      hull.box(honey, cx, 0.32, cz, length, 0.07, 0.14).rotation.y = yaw;
    }
    hull.box(cedar, s * 0.61, 0.22, 0, 0.37, 0.09, 1.09);
    hull.box(0xe3b778, 0.03, 0.42, s * 0.27, 2.23, 0.06, 0.06).rotation.y = -s * 0.19;
    hull.box(0xb35339, 1.06, 0.42, s * 0.47, 0.49, 0.075, 0.17).rotation.y = -s * 0.19;
  }
  hull.box(oak, -1.54, 0.11, 0, 0.12, 0.4, 0.71);
  hull.box(honey, -1.54, 0.32, 0, 0.15, 0.07, 0.77);
  for (let i = 0; i < 16; i++) {
    const px = -1.44 + i * 0.2;
    const next = stations.findIndex(([sx]) => sx > px);
    const [x0, r0] = stations[next - 1], [x1, r1] = stations[next];
    const r = THREE.MathUtils.lerp(r0, r1, (px - x0) / (x1 - x0));
    hull.box(i % 2 ? cedar : 0xb46d3d, px, 0, 0, 0.2, 0.1, r * 2);
  }
  hull.addTo(boat);
  const rope = mesh(group, unitBox, new THREE.MeshStandardMaterial({ color: 0xd8b582 }), 0, 0, 0);
  const post = new THREE.Vector3(7.42, 0.56, 1.22);
  const up = new THREE.Vector3(0, 1, 0);
  const line = new THREE.Vector3();
  function update(timeSec: number) {
    boat.position.y = 0.07 + 0.047 * Math.sin(1.63 * timeSec);
    boat.rotation.x = 0.062 * Math.sin(1.8 * timeSec);
    boat.rotation.z = 0.032 * Math.sin(1.26 * timeSec);
    line.set(1.65, 0.32, 0).applyQuaternion(boat.quaternion).add(boat.position).sub(post);
    rope.position.copy(post).addScaledVector(line, 0.5);
    rope.scale.set(0.035, line.length(), 0.035);
    rope.quaternion.setFromUnitVectors(up, line.normalize());
  }
  update(0);
  return { group, colliders: [footprint(x, z, 4.82, 4.02)], lanternLights: [light], update };
}

export function createAncientRuinsArch(scene: THREE.Scene, x: number, z: number): LandmarkBuildResult {
  const group = groupAt(scene, 'Ancient ruins arch', x, 0, z);
  const b = new Blocks();
  const lanternLights: THREE.PointLight[] = [];
  const colliders: LandmarkCollider[] = [];
  const stone = tile('cobble_lane', 0.56, 0.55, 0xabb1ad);
  const trim = 0x83796b;
  const moss = 0x557846;
  const base = 1.68;
  const offset = (4.5 + base) / 2;
  for (const s of sides) {
    const px = s * offset;
    colliders.push(footprint(x + px, z, base + 0.22, base + 0.22));
    b.box(trim, px, 0.19, 0, base, 0.38, base);
    b.box(stone, px, 0.53, 0, 1.44, 0.33, 1.46);
    b.box(0xaba28d, px, 2.08, 0, 1.1, 2.84, 1.12);
    for (const h of [0.81, 3.34]) {
      b.box(trim, px, h, 0, 1.23, 0.19, 1.25);
      b.box(0xc6b89a, px, h + 0.12, 0, 1.19, 0.08, 1.2);
    }
    for (const face of sides) {
      const front = face * 0.58;
      b.box(0x746f61, px, 2.09, front, 0.72, 2.08, 0.06);
      for (const t of sides) {
        b.box(0xc0b297, px + t * 0.42, 2.09, front, 0.11, 2.25, 0.14);
        for (const v of sides) {
          b.beam(brass, [px, 2.18 + v * 0.43, face * 0.62], [px + t * 0.24, 2.18, face * 0.62], 0.053);
        }
      }
      b.box(brass, px, 1.6, face * 0.62, 0.054, 0.68, 0.05);
      b.box(glow, px, 2.18, face * 0.63, 0.1, 0.1, 0.06).rotation.z = PI / 4;
    }
    b.box(stone, px, 3.63, 0, 1.49, 0.34, 1.52);
    b.box(moss, px + s * 0.44, 0.41, 0.58, 0.71, 0.18, 0.48);
    lanternLights.push(lantern(group, b, s * 1.85, 3.85, 0, s > 0 ? 0.66 : 0.85));
  }
  b.box(tile('cobble_lane', 2.7, 0.4, 0xb3b3ac), 0, 4.26, 0, 8.26, 0.94, 1.47);
  b.box(trim, 0, 4.74, 0, 8.42, 0.18, 1.59);
  for (const s of sides) {
    b.box(0x706354, 0, 4.24, s * 0.75, 3.18, 0.46, 0.06);
    for (let i = -2; i <= 2; i++) {
      b.box(brass, i * 0.57, 4.24, s * 0.79, i === 0 ? 0.26 : 0.15, 0.25, 0.04).rotation.z = PI / 4;
    }
    for (let i = 0; i < 9; i++) {
      const px = s * (1.4 + 0.31 * i);
      const length = 0.17 + 0.54 * Math.pow(Math.sin(i * 2.1 + s), 2);
      b.box(i % 2 ? moss : 0x71904f, px, 4.84, 0, 0.45, length * 0.55, 1.65);
      b.box(moss, px, 4.83 - length / 2, 0.82, 0.17, length, 0.14);
      if (i % 3 === 1) b.box(glow, px, 4.75 - length, 0.85, 0.08, 0.11, 0.08);
    }
  }
  b.addTo(group);
  return { group, colliders, lanternLights };
}

/**
 * Creates a BoxGeometry whose UVs scale strictly by world-space face dimensions
 * so pixel-art foliage/stone tiles stay 100% square and crisp on walls of any length!
 */
function createWorldTiledBoxGeom(w: number, h: number, d: number, tileSpan = 2.6, uvOffX = 0, uvOffY = 0): THREE.BoxGeometry {
  const geom = new THREE.BoxGeometry(w, h, d);
  const uv = geom.attributes.uv as THREE.BufferAttribute;
  // BoxGeometry face order: +X (d,h), -X (d,h), +Y (w,d), -Y (w,d), +Z (w,h), -Z (w,h)
  const faceDims: [number, number][] = [
    [d, h],
    [d, h],
    [w, d],
    [w, d],
    [w, h],
    [w, h]
  ];
  for (let f = 0; f < 6; f++) {
    const [fw, fh] = faceDims[f];
    const su = fw / tileSpan;
    const sv = fh / tileSpan;
    const base = f * 4;
    for (let k = 0; k < 4; k++) {
      uv.setXY(base + k, uv.getX(base + k) * su + uvOffX, uv.getY(base + k) * sv + uvOffY);
    }
  }
  uv.needsUpdate = true;
  return geom;
}

export function createHedgeMazeWalls(
  scene: THREE.Scene, segments: { x: number; z: number; w: number; d: number }[]
): LandmarkBuildResult {
  const group = groupAt(scene, 'Flowering hedge maze', 0, 0, 0);
  const colliders: LandmarkCollider[] = [];

  const hedgePair = assets.getTile('hedge_foliage', 1, 1);
  const hedgeBodyMat = new THREE.MeshStandardMaterial({
    map: hedgePair.map,
    normalMap: hedgePair.normalMap,
    normalScale: new THREE.Vector2(0.42, 0.42),
    color: new THREE.Color('#eef4de'),
    roughness: 0.94,
    metalness: 0.0
  });
  const hedgeCrownMat = new THREE.MeshStandardMaterial({
    map: hedgePair.map,
    normalMap: hedgePair.normalMap,
    normalScale: new THREE.Vector2(0.36, 0.36),
    color: new THREE.Color('#f7fce8'),
    roughness: 0.92,
    metalness: 0.0
  });
  const curbPair = assets.getTile('cobble_lane', 1, 1);
  const curbMat = new THREE.MeshStandardMaterial({
    map: curbPair.map,
    normalMap: curbPair.normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    color: new THREE.Color('#98a28a'),
    roughness: 0.95,
    metalness: 0.0
  });

  const placedShrubs: { x: number; z: number }[] = [];
  const placeShrub = (
    spriteId: string,
    sx: number,
    sy: number,
    sz: number,
    w: number,
    h: number,
    flip: number,
    dedupeDist = 0
  ) => {
    if (dedupeDist > 0) {
      for (const p of placedShrubs) {
        if (Math.hypot(sx - p.x, sz - p.z) < dedupeDist) return;
      }
      placedShrubs.push({ x: sx, z: sz });
    }
    const m = assets.createBillboardMesh(spriteId, w, h, { normalScale: 0.36, castShadow: true, receiveShadow: true });
    m.position.set(sx, sy, sz);
    m.scale.x = flip;
    group.add(m);
  };

  segments.forEach(({ x, z, w, d }, segIdx) => {
    colliders.push(footprint(x, z, w, d));
    const alongX = w >= d;
    const seed = segIdx * 1.73 + x * 0.13 + z * 0.17;

    // Differentiate vertical (!alongX) vs horizontal (alongX) walls in height AND thickness so
    // intersecting corners and T-junctions NEVER share coplanar faces (zero depth z-fighting!).
    // 1. Low mossy garden stone edging curb grounding the hedge naturally in the bakery garden
    const curbW = alongX ? w : w + 0.14;
    const curbD = alongX ? d + 0.06 : d + 0.14;
    const curbH = alongX ? 0.15 : 0.18;
    const curbBaseY = alongX ? 0.0 : 0.008;
    const curb = new THREE.Mesh(
      createWorldTiledBoxGeom(curbW, curbH, curbD, 2.2, seed * 0.3, 0),
      curbMat
    );
    curb.position.set(x, curbBaseY + curbH * 0.5, z);
    curb.receiveShadow = true;
    group.add(curb);

    // 2. Main lush pixel-art foliage 3D hedge body (square world-mapped pixel leaves & blossoms!)
    const bodyW = w;
    const bodyD = alongX ? Math.max(0.8, d - 0.08) : d;
    const bodyH = alongX ? 1.12 : 1.18;
    const bodyBaseY = alongX ? 0.135 : 0.155;
    const body = new THREE.Mesh(
      createWorldTiledBoxGeom(bodyW, bodyH, bodyD, 2.5, (segIdx * 0.37) % 1, (segIdx * 0.21) % 1),
      hedgeBodyMat
    );
    body.position.set(x, bodyBaseY + bodyH * 0.5, z);
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    // 3. Softly stepped sunlit leafy top crown (replaces rigid flat box tops!)
    const crownW = Math.max(0.6, alongX ? bodyW - 0.14 : bodyW - 0.30);
    const crownD = Math.max(0.6, alongX ? bodyD - 0.28 : bodyD - 0.30);
    const crownH = alongX ? 0.22 : 0.25;
    const crownBaseY = alongX ? 1.22 : 1.29;
    const crown = new THREE.Mesh(
      createWorldTiledBoxGeom(crownW, crownH, crownD, 2.4, (segIdx * 0.53) % 1, 0.4),
      hedgeCrownMat
    );
    crown.position.set(x, crownBaseY + crownH * 0.5, z);
    crown.castShadow = true;
    crown.receiveShadow = true;
    group.add(crown);

    // 4. Organic pixel-art bush & meadow-flower clusters hugging corners, ends & edges
    // Positioned cleanly clear of the 3D box faces and deduplicated across corners to prevent billboard flicker!
    const length = Math.max(w, d);
    const thickness = Math.min(w, d);
    const shrubSteps = Math.max(2, Math.round(length / 3.4));
    for (let i = 0; i <= shrubSteps; i++) {
      const frac = i / shrubSteps;
      const offset = (frac - 0.5) * (length - 0.8);
      const hSeed = Math.sin(segIdx * 19.3 + i * 7.13) * 43758.5453;
      const r0 = hSeed - Math.floor(hSeed);
      const r1 = (hSeed * 3.17) - Math.floor(hSeed * 3.17);
      const flip = r0 > 0.5 ? 1 : -1;
      const isEnd = i === 0 || i === shrubSteps;
      const zJitter = (((segIdx * 7 + i * 5) % 7) - 3) * 0.025;

      if (alongX) {
        // Lush leafy bush tucked cleanly along the sunny south exterior (never slicing through the front hedge face!)
        const bx = x + offset;
        const bz = z + thickness * 0.56 + zJitter;
        const bw = isEnd ? 1.72 : 1.42 + r1 * 0.38;
        const bh = isEnd ? 1.52 : 1.28 + r0 * 0.30;
        placeShrub('bush_berry', bx, 0.02, bz, bw, bh, flip, 1.55);
        if (!isEnd && i % 2 === 1) {
          placeShrub('flowers_meadow', bx + (r0 - 0.5) * 0.55, 0.02, z + thickness * 0.68 + zJitter, 1.12, 0.96, -flip);
        }
      } else {
        const sideSign = i % 2 === 0 ? -1 : 1;
        const bx = x + (isEnd ? 0 : sideSign * (thickness * 0.54));
        const bz = z + offset + (isEnd ? 0.24 : zJitter);
        const bw = isEnd ? 1.78 : 1.46 + r1 * 0.34;
        const bh = isEnd ? 1.56 : 1.32 + r0 * 0.28;
        placeShrub('bush_berry', bx, 0.02, bz, bw, bh, flip, 1.55);
        if (!isEnd && i % 2 === 0) {
          placeShrub('flowers_meadow', x + (i % 4 === 0 ? 1 : -1) * (thickness * 0.62), 0.02, bz + 0.32, 1.08, 0.94, -flip);
        }
      }
    }
  });

  return { group, colliders, lanternLights: [] };
}
