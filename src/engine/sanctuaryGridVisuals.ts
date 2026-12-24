import * as THREE from 'three';
import { getDisplayName, PROCESSING_STATIONS, SUNBEAM_ISLE_CONFIG, YARD_GRID_CONFIG } from '../data/dataRegistry';
import { SaveState } from '../data/types';
import { assets } from './assetLoader';
import { isYardTileReserved, yardTileToWorld } from '../game/lifeSimSystems';

export interface YardGridWorldInteractable {
  id: string;
  col: number;
  row: number;
  x: number;
  z: number;
  label: string;
  kind: 'yard_debris' | 'yard_machine' | 'yard_decor';
  objectId?: string;
}

export interface SanctuaryGridVisualSystem {
  group: THREE.Group;
  syncFromSave: (save: SaveState) => void;
  update: (timeSec: number) => void;
  getInteractables: (save: SaveState) => YardGridWorldInteractable[];
  isTileBlocked: (x: number, z: number, save: SaveState) => boolean;
}

function makePixelTileTex(kind: 'stone' | 'cedar' | 'clover'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 32;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 32, 32);

  if (kind === 'stone') {
    // Cozy warm Stardew cobblestone stepping stones with mossy joints (never a flat grey rectangle!)
    const stones: [number, number, number, number, string, string][] = [
      [2, 2, 13, 12, '#cbbba0', '#a9967a'],
      [17, 3, 13, 10, '#bfa98d', '#9c866a'],
      [3, 16, 11, 13, '#bfa98d', '#9c866a'],
      [16, 15, 14, 14, '#d3c3a8', '#ac9a7f']
    ];
    for (const [x, y, w, h, fill, edge] of stones) {
      ctx.fillStyle = edge;
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = fill;
      ctx.fillRect(x + 1, y + 1, w - 2, h - 2);
      ctx.fillStyle = '#e5d8c0';
      ctx.fillRect(x + 2, y + 2, w - 5, 2);
    }
    // Tiny moss flecks between stones
    ctx.fillStyle = '#6da154';
    ctx.fillRect(15, 7, 2, 3);
    ctx.fillRect(9, 14, 4, 2);
    ctx.fillRect(14, 22, 2, 4);
  } else if (kind === 'cedar') {
    // Warm beveled cedar plank deck with grain & brass nail heads
    for (let p = 0; p < 4; p++) {
      const py = p * 8;
      ctx.fillStyle = '#7c4824';
      ctx.fillRect(0, py, 32, 8);
      ctx.fillStyle = p % 2 === 0 ? '#be7c45' : '#b2703b';
      ctx.fillRect(1, py + 1, 30, 6);
      ctx.fillStyle = '#d4955a';
      ctx.fillRect(2, py + 1, 28, 1);
      ctx.fillStyle = '#5a3117';
      ctx.fillRect(3, py + 3, 2, 2);
      ctx.fillRect(27, py + 3, 2, 2);
    }
  } else {
    // Lush flowering clover garden bed
    ctx.fillStyle = '#5a9949';
    ctx.fillRect(1, 1, 30, 30);
    ctx.fillStyle = '#70b359';
    ctx.fillRect(2, 2, 28, 28);
    const blooms: [number, number, string][] = [
      [6, 7, '#fff7d6'],
      [21, 9, '#ffd66b'],
      [12, 19, '#ffb7c5'],
      [24, 23, '#fff7d6'],
      [7, 25, '#ffd66b']
    ];
    for (const [bx, by, col] of blooms) {
      ctx.fillStyle = '#477c39';
      ctx.fillRect(bx - 1, by + 2, 4, 2);
      ctx.fillStyle = col;
      ctx.fillRect(bx, by, 3, 3);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSanctuaryGridVisuals(scene: THREE.Scene): SanctuaryGridVisualSystem {
  const group = new THREE.Group();
  group.name = 'SanctuaryYardGridVisuals';
  scene.add(group);

  const dynamicLayer = new THREE.Group();
  group.add(dynamicLayer);

  const readyBadges: { sprite: THREE.Sprite; baseY: number; phase: number }[] = [];

  const stoneMat = new THREE.MeshStandardMaterial({
    map: makePixelTileTex('stone'),
    transparent: true,
    alphaTest: 0.2,
    roughness: 0.94
  });
  const cedarMat = new THREE.MeshStandardMaterial({
    map: makePixelTileTex('cedar'),
    roughness: 0.88
  });
  const cloverMat = new THREE.MeshStandardMaterial({
    map: makePixelTileTex('clover'),
    roughness: 0.94
  });
  const woodDarkMat = new THREE.MeshStandardMaterial({ color: '#6b3e22', roughness: 0.9 });
  const stoneDarkMat = new THREE.MeshStandardMaterial({ color: '#868d85', roughness: 0.95 });
  const brassMat = new THREE.MeshStandardMaterial({ color: '#e6b24c', roughness: 0.65, metalness: 0.2 });
  const leafMat = new THREE.MeshStandardMaterial({ color: '#4c8c42', roughness: 0.9 });

  const tilePlaneGeom = new THREE.PlaneGeometry(YARD_GRID_CONFIG.tileSize - 0.14, YARD_GRID_CONFIG.tileSize - 0.14);
  tilePlaneGeom.rotateX(-Math.PI / 2);

  let lastSignature = '';

  const buildDebrisMesh = (kind: string): THREE.Object3D => {
    const g = new THREE.Group();
    if (kind === 'twigs') {
      const m1 = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.11, 0.12), woodDarkMat);
      m1.position.set(0, 0.06, 0);
      m1.rotation.y = 0.45;
      const m2 = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.1, 0.1), cedarMat);
      m2.position.set(0.08, 0.12, -0.05);
      m2.rotation.y = -0.65;
      g.add(m1, m2);
    } else if (kind === 'pebbles') {
      const s1 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 0), stoneDarkMat);
      s1.scale.set(1.15, 0.62, 1.0);
      s1.position.set(-0.12, 0.12, 0.04);
      const s2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.17, 0), stoneMat);
      s2.scale.set(1.1, 0.58, 0.95);
      s2.position.set(0.16, 0.09, -0.08);
      g.add(s1, s2);
    } else if (kind === 'brambles') {
      const spr = assets.createBillboardMesh('bush_berry', 0.95, 0.85, { normalScale: 0.4 });
      g.add(spr);
    } else {
      const spr = assets.createBillboardMesh('flowers_meadow', 0.88, 0.76, { normalScale: 0.35 });
      g.add(spr);
    }
    return g;
  };

  const buildObjectMesh = (objectKind: 'machine' | 'decor', objectId: string, isReady: boolean, isBusy: boolean): THREE.Object3D => {
    const g = new THREE.Group();
    if (objectKind === 'machine') {
      if (objectId === 'honey_infuser') {
        const base = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.44, 0.78, 8), cedarMat);
        base.position.y = 0.39;
        const band = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.12, 8), brassMat);
        band.position.y = 0.45;
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 0.16, 8), woodDarkMat);
        cap.position.y = 0.84;
        g.add(base, band, cap);
      } else if (objectId === 'creek_smokehouse') {
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.92, 0.72), stoneDarkMat);
        body.position.y = 0.46;
        const roof = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.18, 0.84), woodDarkMat);
        roof.position.y = 0.98;
        const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.36, 0.24), stoneMat);
        chimney.position.set(0.2, 1.2, -0.1);
        g.add(body, roof, chimney);
      } else {
        // herbal_drying_rack
        const p1 = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.95, 0.1), woodDarkMat);
        p1.position.set(-0.42, 0.47, 0);
        const p2 = p1.clone();
        p2.position.x = 0.42;
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.08, 0.08), cedarMat);
        bar.position.y = 0.88;
        const herb = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.38, 0.16), leafMat);
        herb.position.y = 0.62;
        g.add(p1, p2, bar, herb);
      }

      if (isReady || isBusy) {
        const tex = assets.createEmoteCanvasTexture(isReady ? '✨' : '⏳', isReady ? '#fff6c2' : '#f0e2c4');
        const badge = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true }));
        badge.scale.set(0.68, 0.68, 1);
        badge.position.set(0, 1.48, 0);
        g.add(badge);
        readyBadges.push({ sprite: badge, baseY: 1.48, phase: objectId.length * 1.3 });
      }
    } else {
      // Decor items
      if (objectId === 'agility_hoop') {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.06, 6, 16), brassMat);
        ring.position.y = 0.72;
        const stand = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.12, 0.24), cedarMat);
        stand.position.y = 0.06;
        g.add(ring, stand);
      } else if (objectId === 'cozy_doghouse') {
        const box = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.68, 0.86), cedarMat);
        box.position.y = 0.34;
        const roof = new THREE.Mesh(new THREE.ConeGeometry(0.78, 0.48, 4), woodDarkMat);
        roof.rotation.y = Math.PI / 4;
        roof.position.y = 0.90;
        g.add(box, roof);
      } else if (objectId === 'stone_birdbath') {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 0.62, 8), stoneMat);
        col.position.y = 0.31;
        const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.24, 0.16, 10), stoneMat);
        bowl.position.y = 0.68;
        g.add(col, bowl);
      } else if (objectId === 'isle_hammock') {
        const p1 = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.78, 0.1), woodDarkMat);
        p1.position.set(-0.55, 0.39, 0);
        const p2 = p1.clone();
        p2.position.x = 0.55;
        const sling = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.14, 0.56), brassMat);
        sling.position.y = 0.42;
        g.add(p1, p2, sling);
      } else {
        // flower_planter
        const box = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.32, 0.6), cedarMat);
        box.position.y = 0.16;
        const fl = assets.createBillboardMesh('flowers_meadow', 0.95, 0.85, { normalScale: 0.35 });
        fl.position.y = 0.26;
        g.add(box, fl);
      }
    }
    const shadow = assets.createContactShadow(0.54, 0.42);
    g.add(shadow);
    return g;
  };

  const syncFromSave = (save: SaveState) => {
    const sig = Object.values(save.yardTiles)
      .map((t) => `${t.col},${t.row}:${t.ground}:${t.debris ?? ''}:${t.objectKind}:${t.objectId ?? ''}:${t.job ? (t.job.remainingMinutes <= 0 ? 'R' : 'B') : ''}`)
      .join('|');
    if (sig === lastSignature) return;
    lastSignature = sig;

    while (dynamicLayer.children.length > 0) {
      dynamicLayer.remove(dynamicLayer.children[0]);
    }
    readyBadges.length = 0;

    for (const tile of Object.values(save.yardTiles)) {
      const { x, z } = yardTileToWorld(tile.col, tile.row);
      if (tile.ground !== 'meadow') {
        const mat = tile.ground === 'stone_path' ? stoneMat : tile.ground === 'cedar_deck' ? cedarMat : cloverMat;
        const p = new THREE.Mesh(tilePlaneGeom, mat);
        p.position.set(x, 0.032, z);
        p.receiveShadow = true;
        dynamicLayer.add(p);
      }
      if (tile.debris) {
        const dm = buildDebrisMesh(tile.debris);
        dm.position.set(x, 0, z);
        dynamicLayer.add(dm);
      } else if (tile.objectKind !== 'none' && tile.objectId) {
        const isReady = Boolean(tile.job && tile.job.remainingMinutes <= 0);
        const isBusy = Boolean(tile.job && tile.job.remainingMinutes > 0);
        const om = buildObjectMesh(tile.objectKind, tile.objectId, isReady, isBusy);
        om.position.set(x, 0, z);
        dynamicLayer.add(om);
      }
    }
  };

  const update = (timeSec: number) => {
    for (const b of readyBadges) {
      b.sprite.position.y = b.baseY + Math.sin(timeSec * 3.4 + b.phase) * 0.08;
    }
  };

  const getInteractables = (save: SaveState): YardGridWorldInteractable[] => {
    const out: YardGridWorldInteractable[] = [];
    for (const tile of Object.values(save.yardTiles)) {
      const { x, z } = yardTileToWorld(tile.col, tile.row);
      if (tile.debris) {
        const def = YARD_GRID_CONFIG.debrisTypes.find((d) => d.id === tile.debris);
        out.push({
          id: `yard_debris_${tile.col}_${tile.row}`,
          col: tile.col,
          row: tile.row,
          x,
          z,
          label: `${def?.icon ?? '🌿'} Clear ${def?.name ?? 'Debris'}`,
          kind: 'yard_debris'
        });
      } else if (tile.objectKind === 'machine' && tile.objectId) {
        const st = PROCESSING_STATIONS.find((s) => s.id === tile.objectId);
        const label = tile.job
          ? tile.job.remainingMinutes <= 0
            ? `✨ Collect ${st?.name ?? 'Batch'}`
            : `⏳ ${st?.name ?? 'Station'} (${Math.ceil(tile.job.remainingMinutes)}m)`
          : `${st?.icon ?? '🍯'} Use ${st?.name ?? 'Station'}`;
        out.push({
          id: `yard_machine_${tile.col}_${tile.row}`,
          col: tile.col,
          row: tile.row,
          x,
          z,
          label,
          kind: 'yard_machine',
          objectId: tile.objectId
        });
      } else if (tile.objectKind === 'decor' && tile.objectId) {
        const dec = YARD_GRID_CONFIG.decorItems.find((d) => d.id === tile.objectId);
        const isleItem = SUNBEAM_ISLE_CONFIG.seaGlassShop.find((s) => s.id === tile.objectId);
        const icon = dec?.icon ?? isleItem?.icon ?? '🏡';
        const name = dec?.name ?? isleItem?.name ?? getDisplayName(tile.objectId);
        out.push({
          id: `yard_decor_${tile.col}_${tile.row}`,
          col: tile.col,
          row: tile.row,
          x,
          z,
          label: `${icon} ${name}`,
          kind: 'yard_decor',
          objectId: tile.objectId
        });
      }
    }
    return out;
  };

  const isTileBlocked = (x: number, z: number, save: SaveState): boolean => {
    for (const tile of Object.values(save.yardTiles)) {
      if (tile.objectKind === 'none' || isYardTileReserved(tile.col, tile.row)) continue;
      const { x: tx, z: tz } = yardTileToWorld(tile.col, tile.row);
      if (Math.abs(x - tx) < 0.56 && Math.abs(z - tz) < 0.46) return true;
    }
    return false;
  };

  return { group, syncFromSave, update, getInteractables, isTileBlocked };
}
