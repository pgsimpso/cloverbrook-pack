import * as THREE from 'three';
import { assets } from './assetLoader';
import { BUILDING_DEFS, RELIC_DEFS } from '../data/gameData';
import { BuildingId, PuzzleState, SaveState, ZoneId } from '../data/types';

const INTERIOR_ZONE_LABELS: Record<ZoneId, string> = {
  sanctuary: 'Sanctuary',
  village: 'Cloverbrook',
  orchard: 'Orchard & Mill',
  creek: 'Willow Creek',
  ridge: 'Bramble Ridge',
  woods: 'Pine Ruins',
  lake: 'Starlight Lake'
};

export interface InteriorInteractable {
  id: string;
  label: string;
  x: number;
  z: number;
  reach: number;
  kind:
    | 'exit'
    | 'cottage_bed'
    | 'cottage_hearth'
    | 'cottage_scrapbook'
    | 'cottage_bulletin'
    | 'bakery_pastry'
    | 'bakery_chalkboard'
    | 'bakery_oven'
    | 'bookshop_donate'
    | 'bookshop_appraise'
    | 'bookshop_tome'
    | 'bookshop_ridge_sketch'
    | 'bookshop_pedestal'
    | 'windmill_gears'
    | 'windmill_oats'
    | 'watermill_sluice'
    | 'watermill_sprats'
    | 'boathouse_chart'
    | 'boathouse_net';
  relicId?: string;
}

interface RoomCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

interface BuiltRoom {
  id: BuildingId;
  centerX: number;
  centerZ: number;
  halfW: number;
  halfD: number;
  spawnX: number;
  spawnZ: number;
  group: THREE.Group;
  colliders: RoomCollider[];
  interactables: InteriorInteractable[];
  lightAOffset: THREE.Vector3;
  lightBOffset: THREE.Vector3;
  lightAColor: string;
  lightBColor: string;
  bgColor: string;
}

export interface InteriorSystem {
  getRoomInfo: (id: BuildingId) => { spawnX: number; spawnZ: number; centerX: number; centerZ: number; bgColor: string };
  getActiveBuilding: () => BuildingId | null;
  isRoomVisible: (id: BuildingId) => boolean;
  setActiveBuilding: (id: BuildingId | null) => void;
  isBlocked: (id: BuildingId, x: number, z: number) => boolean;
  getInteractables: (id: BuildingId, save: SaveState) => InteriorInteractable[];
  syncFromSave: (save: SaveState) => void;
  update: (timeSec: number, activeId: BuildingId | null, puzzles?: PuzzleState) => void;
}

/**
 * Builds all 6 richly decorated, warm HD-2D building interiors on an isolated off-valley stage
 * (x = 300..560, completely hidden from the top-down Valley Map!).
 * Reuses 2 invariant scene PointLights (intensity=0 outdoors) -> ZERO shader recompiles on enter/exit!
 */
export const SANCTUARY_COMPANION_NOOK_SPECS: { id: string; icon: string; color: string; spriteId: string }[] = [
  { id: 'maren', icon: '🥐', color: '#f3b788', spriteId: 'npc_maren' },
  { id: 'sal', icon: '🎣', color: '#8ac5e0', spriteId: 'npc_sal' },
  { id: 'jun', icon: '📚', color: '#9bc49c', spriteId: 'npc_jun' },
  { id: 'toby', icon: '🪵', color: '#d49a6a', spriteId: 'npc_toby' }
];

export function buildAllInteriors(scene: THREE.Scene): InteriorSystem {
  // 2 persistent warm indoor PointLights kept permanently on scene (invariant NUM_POINT_LIGHTS!)
  const interiorLightA = new THREE.PointLight('#ffbd6b', 0, 18, 1.35);
  const interiorLightB = new THREE.PointLight('#ffe2a8', 0, 16, 1.35);
  scene.add(interiorLightA, interiorLightB);

  let inner: InteriorSystem | null = null;
  let pendingSave: SaveState | null = null;

  const ensureBuilt = (): InteriorSystem => {
    if (inner) return inner;
    inner = buildAllInteriorsNow(scene, interiorLightA, interiorLightB);
    if (pendingSave) inner.syncFromSave(pendingSave);
    return inner;
  };

  return {
    getRoomInfo(id) {
      return ensureBuilt().getRoomInfo(id);
    },
    getActiveBuilding: () => (inner ? inner.getActiveBuilding() : null),
    isRoomVisible: (id) => (inner ? inner.isRoomVisible(id) : false),
    setActiveBuilding(id) {
      if (!id && !inner) return;
      ensureBuilt().setActiveBuilding(id);
    },
    isBlocked(id, x, z) {
      return ensureBuilt().isBlocked(id, x, z);
    },
    getInteractables(id, save) {
      return ensureBuilt().getInteractables(id, save);
    },
    syncFromSave(save) {
      pendingSave = save;
      if (inner) inner.syncFromSave(save);
    },
    update(timeSec, activeId, puzzles) {
      if (!activeId || !inner) return;
      inner.update(timeSec, activeId, puzzles);
    }
  };
}

function buildAllInteriorsNow(
  scene: THREE.Scene,
  interiorLightA: THREE.PointLight,
  interiorLightB: THREE.PointLight
): InteriorSystem {
  const rooms = new Map<BuildingId, BuiltRoom>();
  let currentActiveId: BuildingId | null = null;
  const museumRelicBadges = new Map<string, { sprite: THREE.Sprite; glow: THREE.Mesh }>();
  const fireplaceEmbers: { mesh: THREE.Mesh; baseX: number; baseY: number; baseZ: number; phase: number }[] = [];
  let windmillInnerShaft: THREE.Object3D | null = null;
  let watermillInnerShaft: THREE.Object3D | null = null;
  const companionNookMeshes = new Map<string, THREE.Object3D>();
  const indoorDoormatMat = new THREE.MeshStandardMaterial({ map: assets.createDoormatTexture(), roughness: 0.94 });

  const woodPair = assets.getTile('wood_planks', 5, 4);
  const woodFloorMat = new THREE.MeshStandardMaterial({
    map: woodPair.map,
    normalMap: woodPair.normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    color: '#e8c499',
    roughness: 0.85
  });
  const stonePair = assets.getTile('cobble_lane', 5, 4);
  const stoneFloorMat = new THREE.MeshStandardMaterial({
    map: stonePair.map,
    normalMap: stonePair.normalMap,
    normalScale: new THREE.Vector2(0.65, 0.65),
    color: '#cfc4b4',
    roughness: 0.92
  });
  const wallPair = assets.getTile('wall_stucco', 5, 2);
  const warmWallMat = new THREE.MeshStandardMaterial({
    map: wallPair.map,
    normalMap: wallPair.normalMap,
    normalScale: new THREE.Vector2(0.5, 0.5),
    color: '#f5e4c8',
    roughness: 0.9
  });
  const timberMat = new THREE.MeshStandardMaterial({ color: '#6b452e', roughness: 0.88 });
  const darkTrimMat = new THREE.MeshStandardMaterial({ color: '#452b1d', roughness: 0.92 });
  const winPair = assets.getTile('cottage_window', 1, 1);
  const indoorWinMat = new THREE.MeshStandardMaterial({
    map: winPair.map,
    normalMap: winPair.normalMap,
    emissiveMap: assets.getWindowEmissive(),
    emissive: new THREE.Color('#ffe2a8'),
    emissiveIntensity: 0.85,
    roughness: 0.6
  });

  const makeRoomShell = (
    id: BuildingId,
    slotIndex: number,
    halfW: number,
    halfD: number,
    opts: {
      floorMat: THREE.Material;
      wallColor: string;
      rugColor: string;
      rugTrim: string;
      bgColor: string;
      lightAColor?: string;
      lightBColor?: string;
    }
  ): BuiltRoom => {
    const cx = 300 + slotIndex * 46;
    const cz = 0;
    const group = new THREE.Group();
    group.position.set(cx, 0, cz);
    group.userData.hideOnMap = true;

    const w = halfW * 2;
    const d = halfD * 2;
    const wallH = 4.4;

    // Floor
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(w, d), opts.floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    group.add(floor);

    // Cozy outer diorama surround skirt
    const skirt = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.9, 0.4, d + 0.9),
      darkTrimMat
    );
    skirt.position.set(0, -0.22, 0);
    group.add(skirt);

    // Back wall (-Z) & Left/Right cutaway walls (-X, +X)
    const wallMat = warmWallMat.clone();
    wallMat.color.set(opts.wallColor);

    const backWall = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, wallH, 0.36), wallMat);
    backWall.position.set(0, wallH * 0.5, -halfD - 0.16);
    backWall.receiveShadow = true;
    group.add(backWall);

    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.36, wallH * 0.85, d + 0.3), wallMat);
    leftWall.position.set(-halfW - 0.16, wallH * 0.425, 0);
    leftWall.receiveShadow = true;
    group.add(leftWall);

    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.36, wallH * 0.85, d + 0.3), wallMat);
    rightWall.position.set(halfW + 0.16, wallH * 0.425, 0);
    rightWall.receiveShadow = true;
    group.add(rightWall);

    // Timber beams & wainscoting trim
    const backBeamTop = new THREE.Mesh(new THREE.BoxGeometry(w + 0.6, 0.28, 0.48), timberMat);
    backBeamTop.position.set(0, wallH, -halfD - 0.15);
    const backWainscot = new THREE.Mesh(new THREE.BoxGeometry(w + 0.1, 1.05, 0.14), timberMat);
    backWainscot.position.set(0, 0.52, -halfD + 0.04);
    group.add(backBeamTop, backWainscot);

    for (const bx of [-halfW + 0.1, 0, halfW - 0.1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.28, wallH, 0.28), timberMat);
      post.position.set(bx, wallH * 0.5, -halfD + 0.05);
      group.add(post);
    }

    // Two cozy sunlit windows along the back wall
    for (const wx of [-halfW * 0.52, halfW * 0.52]) {
      const win = new THREE.Mesh(new THREE.PlaneGeometry(1.65, 1.65), indoorWinMat);
      win.position.set(wx, 2.55, -halfD + 0.06);
      group.add(win);
    }

    // Center cozy woven rug
    const rugOuter = new THREE.Mesh(
      new THREE.PlaneGeometry(w * 0.54, d * 0.46),
      new THREE.MeshStandardMaterial({ color: opts.rugTrim, roughness: 0.95 })
    );
    rugOuter.rotation.x = -Math.PI / 2;
    rugOuter.position.set(0, 0.015, 0.2);
    const rugInner = new THREE.Mesh(
      new THREE.PlaneGeometry(w * 0.46, d * 0.38),
      new THREE.MeshStandardMaterial({ color: opts.rugColor, roughness: 0.95 })
    );
    rugInner.rotation.x = -Math.PI / 2;
    rugInner.position.set(0, 0.02, 0.2);
    group.add(rugOuter, rugInner);

    // Warm sunlit woven pixel-art Exit Doormat at South center!
    const matMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 1.18), indoorDoormatMat);
    matMesh.rotation.x = -Math.PI / 2;
    matMesh.position.set(0, 0.022, halfD - 0.65);
    const doorGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(2.0, 0.22),
      new THREE.MeshBasicMaterial({ color: '#ffe59c', transparent: true, opacity: 0.72 })
    );
    doorGlow.rotation.x = -Math.PI / 2;
    doorGlow.position.set(0, 0.028, halfD - 0.14);
    group.add(matMesh, doorGlow);

    group.visible = false;
    scene.add(group);

    const exitX = cx;
    const exitZ = cz + halfD - 0.55;

    const room: BuiltRoom = {
      id,
      centerX: cx,
      centerZ: cz,
      halfW,
      halfD,
      spawnX: cx,
      spawnZ: cz + halfD - 1.85,
      group,
      colliders: [],
      interactables: [
        { id: `${id}_exit`, label: 'Step Outside 🚪', x: exitX, z: exitZ, reach: 1.8, kind: 'exit' }
      ],
      lightAOffset: new THREE.Vector3(-2.4, 3.1, -1.2),
      lightBOffset: new THREE.Vector3(2.4, 2.8, 1.1),
      lightAColor: opts.lightAColor ?? '#ffbd69',
      lightBColor: opts.lightBColor ?? '#ffe4b0',
      bgColor: opts.bgColor
    };
    rooms.set(id, room);
    return room;
  };

  const addProp = (
    room: BuiltRoom,
    spriteId: string,
    lx: number,
    lz: number,
    w: number,
    h: number,
    collideHalfW = 0,
    collideHalfD = 0
  ) => {
    const m = assets.createBillboardMesh(spriteId, w, h, { normalScale: 0.55, castShadow: false });
    m.position.set(lx, 0, lz);
    const sh = assets.createContactShadow(w * 0.4, Math.max(0.32, w * 0.25));
    sh.position.set(lx, 0.026, lz);
    room.group.add(m, sh);
    if (collideHalfW > 0 && collideHalfD > 0) {
      room.colliders.push({
        minX: room.centerX + lx - collideHalfW,
        maxX: room.centerX + lx + collideHalfW,
        minZ: room.centerZ + lz - collideHalfD,
        maxZ: room.centerZ + lz + collideHalfD
      });
    }
    return m;
  };

  const emberGeom = new THREE.BoxGeometry(0.08, 0.08, 0.08);
  const addFlickerFire = (room: BuiltRoom, lx: number, ly: number, lz: number) => {
    // Cozy rising pixel embers dancing in front of the pixel-art fireplace hearth!
    const cols = ['#fff2a6', '#ffb74d', '#ff7b2e', '#ffe07d'];
    for (let i = 0; i < 4; i++) {
      const ember = new THREE.Mesh(
        emberGeom,
        new THREE.MeshBasicMaterial({ color: cols[i % cols.length], transparent: true, opacity: 0.9 })
      );
      ember.position.set(lx, ly, lz + 0.16);
      room.group.add(ember);
      fireplaceEmbers.push({ mesh: ember, baseX: lx, baseY: ly, baseZ: lz + 0.16, phase: i * 0.25 });
    }
  };

  // ── 1. SANCTUARY COTTAGE HOME ──────────────────────────────────────────────
  {
    const r = makeRoomShell('sanctuary', 0, 6.4, 4.6, {
      floorMat: woodFloorMat,
      wallColor: '#f6e4c6',
      rugColor: '#88a97c',
      rugTrim: '#d8a66c',
      bgColor: '#2d2018'
    });
    addProp(r, 'prop_hearth_fireplace', 0, -3.55, 2.75, 2.6, 1.05, 0.45);
    addFlickerFire(r, 0, 0.65, -3.4);
    addProp(r, 'prop_cozy_bed', -4.2, -2.55, 2.35, 2.35, 0.85, 0.72);
    addProp(r, 'prop_treat_table', 4.2, -2.8, 2.2, 1.82, 0.82, 0.52);
    addProp(r, 'prop_dogbed', -4.1, 1.45, 1.7, 1.48, 0.42, 0.36);
    addProp(r, 'prop_toy_basket', 4.4, 1.6, 1.5, 1.4, 0.42, 0.36);
    addProp(r, 'prop_reading_desk', 2.45, -3.25, 1.45, 1.5, 0.44, 0.36);

    // Cute vintage Morning Valley Radio sprite perched on the cottage side table
    const radioSpr = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: assets.createEmoteCanvasTexture('📻', '#fff5dc'), transparent: true })
    );
    radioSpr.scale.set(0.72, 0.72, 1);
    radioSpr.position.set(4.2, 1.55, -2.75);
    r.group.add(radioSpr);

    r.interactables.push(
      { id: 'cottage_bed', label: 'Rest Until Morning 🛏️', x: r.centerX - 4.2, z: r.centerZ - 1.35, reach: 2.4, kind: 'cottage_bed' },
      { id: 'cottage_hearth', label: 'Brew Daily Clover Tea ☕', x: r.centerX, z: r.centerZ - 2.35, reach: 2.5, kind: 'cottage_hearth' },
      { id: 'cottage_scrapbook', label: 'Pack Scrapbook Wall 🖼️', x: r.centerX + 2.45, z: r.centerZ - 2.25, reach: 2.3, kind: 'cottage_scrapbook' },
      { id: 'cottage_bulletin', label: 'Morning Valley Radio 📻', x: r.centerX + 4.2, z: r.centerZ - 1.55, reach: 2.4, kind: 'cottage_bulletin' }
    );

    // Character-specific Sanctuary Companion Nook modules (complete with your live-in Companion sprite!)
    for (const ns of SANCTUARY_COMPANION_NOOK_SPECS) {
      const ng = new THREE.Group();
      ng.position.set(-4.8, 0, -0.4);
      const rug = new THREE.Mesh(
        new THREE.PlaneGeometry(1.75, 1.55),
        new THREE.MeshStandardMaterial({ color: ns.color, roughness: 0.95 })
      );
      rug.rotation.x = -Math.PI / 2;
      rug.position.y = 0.028;
      const npcMesh = assets.createBillboardMesh(ns.spriteId, 1.46, 1.72, { normalScale: 0.6 });
      npcMesh.position.set(0.15, 0, -0.1);
      const badge = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: assets.createEmoteCanvasTexture(ns.icon, '#fff6df'), transparent: true })
      );
      badge.scale.set(0.75, 0.75, 1);
      badge.position.set(0.15, 2.05, 0);
      ng.add(rug, npcMesh, assets.createContactShadow(0.5, 0.36), badge);
      ng.visible = false;
      r.group.add(ng);
      companionNookMeshes.set(ns.id, ng);
    }
  }

  // ── 2. MAREN'S BAKERY ──────────────────────────────────────────────────────
  {
    const r = makeRoomShell('bakery', 1, 6.4, 4.6, {
      floorMat: woodFloorMat,
      wallColor: '#f9e3cf',
      rugColor: '#d97a68',
      rugTrim: '#f2cfa0',
      bgColor: '#321f19'
    });
    addProp(r, 'prop_hearth_fireplace', -3.9, -3.45, 2.55, 2.42, 1.0, 0.5);
    addFlickerFire(r, -3.9, 0.6, -3.3);
    const ovenBadge = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: assets.createEmoteCanvasTexture('🧁', '#fff6df'), transparent: true })
    );
    ovenBadge.scale.set(0.85, 0.85, 1);
    ovenBadge.position.set(-3.9, 2.6, -3.2);
    r.group.add(ovenBadge);
    addProp(r, 'prop_bakery_display', 0.2, -2.55, 2.85, 2.48, 1.15, 0.65);
    addProp(r, 'prop_star_chart', 4.2, -3.15, 1.85, 1.92, 0.65, 0.45);
    addProp(r, 'prop_treat_table', -4.7, 1.25, 1.9, 1.65, 0.68, 0.45);
    addProp(r, 'prop_apple_basket', 4.6, 1.3, 1.32, 1.32, 0.45, 0.4);

    // Warm bakery chalkboard header icon above the easel
    const cbNote = assets.createEmoteCanvasTexture('🌾🍎🍯', '#fff6df');
    const cbSpr = new THREE.Sprite(new THREE.SpriteMaterial({ map: cbNote, transparent: true }));
    cbSpr.scale.set(1.25, 0.95, 1);
    cbSpr.position.set(4.2, 2.45, -3.1);
    r.group.add(cbSpr);

    r.interactables.push(
      { id: 'bakery_pastry', label: 'Maren’s Daily Sample Basket 🥐', x: r.centerX + 0.2, z: r.centerZ - 1.35, reach: 2.5, kind: 'bakery_pastry' },
      { id: 'bakery_chalkboard', label: 'Maren’s Maze Spice Recipe 📋', x: r.centerX + 4.2, z: r.centerZ - 2.1, reach: 2.5, kind: 'bakery_chalkboard' },
      { id: 'bakery_oven', label: 'Artisan Bakery Oven (×3 Batch) 🧁', x: r.centerX - 3.9, z: r.centerZ - 2.1, reach: 2.5, kind: 'bakery_oven' }
    );
  }

  // ── 3. JUN'S BOOKSHOP & KEEPSAKE MUSEUM ────────────────────────────────────
  {
    const r = makeRoomShell('bookshop', 2, 7.6, 5.2, {
      floorMat: woodFloorMat,
      wallColor: '#ebe0c8',
      rugColor: '#5c856f',
      rugTrim: '#d8b472',
      bgColor: '#242228',
      lightAColor: '#ffd285',
      lightBColor: '#d9ecff'
    });
    // Towering cozy bookshelves lining the back wall!
    addProp(r, 'prop_bookshelf', -5.6, -4.15, 2.25, 2.75, 0.85, 0.45);
    addProp(r, 'prop_bookshelf', -2.8, -4.15, 2.25, 2.75, 0.85, 0.45);
    addProp(r, 'prop_bookshelf', 2.8, -4.15, 2.25, 2.75, 0.85, 0.45);
    addProp(r, 'prop_bookshelf', 5.6, -4.15, 2.25, 2.75, 0.85, 0.45);

    // Central Curator's Reading Lectern (Singing Stones Tome!) + West-Wall Ridge Easel + East Donation Desk
    addProp(r, 'prop_reading_desk', 0, -3.55, 1.85, 1.92, 0.56, 0.42);
    addProp(r, 'prop_star_chart', -6.2, 0.15, 1.7, 1.82, 0.44, 0.36);
    addProp(r, 'prop_reading_desk', 6.15, 0.15, 1.72, 1.82, 0.46, 0.38);

    // 10 PHYSICAL KEEPSAKE MUSEUM PEDESTALS (2 gallery rows of 5 with wide comfortable aisles!)
    RELIC_DEFS.forEach((relic, idx) => {
      const row = Math.floor(idx / 5);
      const col = idx % 5;
      const px = -3.8 + col * 1.9;
      const pz = row === 0 ? -1.2 : 1.45;
      addProp(r, 'prop_museum_pedestal', px, pz, 1.06, 1.3, 0.2, 0.18);

      // Floating glowing relic emblem hovering over the velvet cushion (appears when donated!)
      const tex = assets.createEmoteCanvasTexture(relic.icon, '#fff8e2');
      const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true }));
      spr.scale.set(0.76, 0.76, 1);
      spr.position.set(px, 1.52, pz);
      spr.visible = false;

      const glow = new THREE.Mesh(
        new THREE.RingGeometry(0.32, 0.44, 16),
        new THREE.MeshBasicMaterial({ color: '#ffd972', side: THREE.DoubleSide, transparent: true, opacity: 0.7 })
      );
      glow.rotation.x = -Math.PI / 2;
      glow.position.set(px, 0.035, pz);
      glow.visible = false;

      r.group.add(spr, glow);
      museumRelicBadges.set(relic.id, { sprite: spr, glow });

      r.interactables.push({
        id: `pedestal_${relic.id}`,
        label: `${relic.icon} ${relic.name}`,
        x: r.centerX + px,
        z: r.centerZ + pz,
        reach: 1.55,
        kind: 'bookshop_pedestal',
        relicId: relic.id
      });
    });

    // Visible Wooden Appraisal Workbench for cracking Geodes & River Bottles!
    addProp(r, 'prop_treat_table', -5.65, 2.85, 1.85, 1.55, 0.64, 0.45);
    const appBadge = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: assets.createEmoteCanvasTexture('🪨', '#fff6df'), transparent: true })
    );
    appBadge.scale.set(0.75, 0.75, 1);
    appBadge.position.set(-5.65, 1.95, 2.8);
    r.group.add(appBadge);

    r.interactables.push(
      { id: 'bookshop_tome', label: 'Singing Stones Tome 📖', x: r.centerX, z: r.centerZ - 2.6, reach: 2.2, kind: 'bookshop_tome' },
      { id: 'bookshop_ridge_sketch', label: 'Bramble Ridge Sketch 🗺️', x: r.centerX - 5.65, z: r.centerZ + 0.35, reach: 2.35, kind: 'bookshop_ridge_sketch' },
      { id: 'bookshop_appraise', label: 'Crack Geodes & Bottles 🪨', x: r.centerX - 5.65, z: r.centerZ + 2.85, reach: 2.35, kind: 'bookshop_appraise' },
      { id: 'bookshop_donate', label: 'Curator’s Donation Desk 🏺', x: r.centerX + 5.6, z: r.centerZ + 0.35, reach: 2.45, kind: 'bookshop_donate' }
    );
  }

  // ── 4. OLD WINDMILL INTERIOR (Maple's 3-Gear Clockwork Chamber!) ───────────
  {
    const r = makeRoomShell('windmill', 3, 5.8, 4.6, {
      floorMat: stoneFloorMat,
      wallColor: '#efe1c9',
      rugColor: '#c4864b',
      rugTrim: '#7a5233',
      bgColor: '#29221b'
    });
    // Towering spinning wooden central drive shaft
    const shaftGroup = new THREE.Group();
    shaftGroup.position.set(0, 0, -2.5);
    const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 4.5, 8), timberMat);
    axle.position.y = 2.25;
    const crownWheel = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 0.24, 12), darkTrimMat);
    crownWheel.position.y = 3.2;
    shaftGroup.add(axle, crownWheel);
    r.group.add(shaftGroup);
    windmillInnerShaft = shaftGroup;

    addProp(r, 'prop_clockwork_gears', 0, -1.65, 2.35, 2.35, 0.9, 0.65);
    addProp(r, 'prop_oats', -3.7, -2.1, 1.7, 1.7, 0.55, 0.45);
    addProp(r, 'prop_oats', -4.2, 0.6, 1.55, 1.55, 0.5, 0.45);
    addProp(r, 'prop_pumpkins', 3.8, -2.1, 1.65, 1.4, 0.55, 0.45);

    r.interactables.push(
      { id: 'windmill_gears', label: 'Windmill Clockwork Gears ⚙️', x: r.centerX, z: r.centerZ - 0.55, reach: 2.5, kind: 'windmill_gears' },
      { id: 'windmill_oats', label: 'Scoop Meadow Oats 🌾', x: r.centerX - 3.6, z: r.centerZ - 1.1, reach: 2.3, kind: 'windmill_oats' }
    );
  }

  // ── 5. WILLOW CREEK WATERWHEEL MILL (Puddles's Hydraulic Sluice Chamber!) ──
  {
    const r = makeRoomShell('watermill', 4, 6.2, 4.6, {
      floorMat: stoneFloorMat,
      wallColor: '#e0e7e3',
      rugColor: '#5697a8',
      rugTrim: '#a8d6df',
      bgColor: '#1b2830',
      lightAColor: '#9ce6f5',
      lightBColor: '#ffd485'
    });
    // Overhead rotating waterwheel drive beam tucked cleanly along the upper-right wall
    const wShaft = new THREE.Group();
    wShaft.position.set(4.55, 2.65, -2.65);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 2.3, 8), timberMat);
    beam.rotation.z = Math.PI / 2;
    wShaft.add(beam);
    r.group.add(wShaft);
    watermillInnerShaft = wShaft;

    addProp(r, 'prop_sluice_console', 0, -2.1, 2.55, 2.55, 0.9, 0.56);
    addProp(r, 'prop_fish_bucket', -4.0, -1.9, 1.55, 1.65, 0.5, 0.42);
    addProp(r, 'prop_lantern_post', 4.1, -2.6, 1.65, 2.25, 0.4, 0.35);

    r.interactables.push(
      { id: 'watermill_sluice', label: 'Hydraulic Sluice Console 💧', x: r.centerX, z: r.centerZ - 0.95, reach: 2.6, kind: 'watermill_sluice' },
      { id: 'watermill_sprats', label: 'Mill Ice Bucket 🐟', x: r.centerX - 3.9, z: r.centerZ - 0.9, reach: 2.3, kind: 'watermill_sprats' }
    );
  }

  // ── 6. STARLIGHT LAKE BOATHOUSE (Mochi's Constellation Chart!) ─────────────
  {
    const r = makeRoomShell('boathouse', 5, 6.2, 4.6, {
      floorMat: woodFloorMat,
      wallColor: '#dce3ee',
      rugColor: '#48668c',
      rugTrim: '#e8c47a',
      bgColor: '#192133',
      lightAColor: '#ffd87a',
      lightBColor: '#98c4f5'
    });
    addProp(r, 'prop_star_chart', 0, -2.4, 2.45, 2.55, 0.95, 0.6);
    addProp(r, 'prop_lantern_post', -4.3, -2.8, 1.65, 2.25, 0.45, 0.4);
    addProp(r, 'prop_lantern_post', 4.3, -2.8, 1.65, 2.25, 0.45, 0.4);
    addProp(r, 'prop_toy_basket', -3.8, 1.1, 1.6, 1.5, 0.46, 0.38);
    addProp(r, 'prop_fish_bucket', 3.9, 1.1, 1.55, 1.65, 0.48, 0.4);

    r.interactables.push(
      { id: 'boathouse_chart', label: 'Starlight Constellation Chart ✨', x: r.centerX, z: r.centerZ - 1.2, reach: 2.6, kind: 'boathouse_chart' },
      { id: 'boathouse_net', label: 'Boathouse Drying Net 🎣', x: r.centerX + 3.8, z: r.centerZ + 0.1, reach: 2.3, kind: 'boathouse_net' }
    );
  }

  const syncFromSave = (save: SaveState) => {
    for (const relic of RELIC_DEFS) {
      const entry = museumRelicBadges.get(relic.id);
      if (!entry) continue;
      const donated = save.donatedRelics.includes(relic.id);
      entry.sprite.visible = donated;
      entry.glow.visible = donated;
    }
    for (const [vid, mesh] of companionNookMeshes.entries()) {
      mesh.visible = save.companionVillagerId === vid;
    }
  };

  const setActiveBuilding = (id: BuildingId | null) => {
    currentActiveId = id;
    for (const [bid, room] of rooms.entries()) {
      room.group.visible = bid === id;
    }
    if (!id) {
      interiorLightA.intensity = 0;
      interiorLightB.intensity = 0;
      return;
    }
    const room = rooms.get(id)!;
    interiorLightA.color.set(room.lightAColor);
    interiorLightA.position.set(
      room.centerX + room.lightAOffset.x,
      room.lightAOffset.y,
      room.centerZ + room.lightAOffset.z
    );
    interiorLightA.intensity = 2.6;

    interiorLightB.color.set(room.lightBColor);
    interiorLightB.position.set(
      room.centerX + room.lightBOffset.x,
      room.lightBOffset.y,
      room.centerZ + room.lightBOffset.z
    );
    interiorLightB.intensity = 2.1;
  };

  const isBlocked = (id: BuildingId, x: number, z: number): boolean => {
    const r = rooms.get(id);
    if (!r) return true;
    const pad = 0.54;
    if (x < r.centerX - r.halfW + pad || x > r.centerX + r.halfW - pad) return true;
    if (z < r.centerZ - r.halfD + 0.85 || z > r.centerZ + r.halfD - 0.38) return true;
    const R = 0.34;
    for (const c of r.colliders) {
      if (x >= c.minX - R && x <= c.maxX + R && z >= c.minZ - R && z <= c.maxZ + R) return true;
    }
    return false;
  };

  const getInteractables = (id: BuildingId, save: SaveState): InteriorInteractable[] => {
    const r = rooms.get(id);
    if (!r) return [];
    return r.interactables.map((it) => {
      if (it.kind === 'bookshop_pedestal' && it.relicId) {
        const donated = save.donatedRelics.includes(it.relicId);
        const rel = RELIC_DEFS.find((x) => x.id === it.relicId)!;
        return {
          ...it,
          label: donated ? `${rel.icon} ${rel.name}` : `Empty Pedestal (${INTERIOR_ZONE_LABELS[rel.zone]})`
        };
      }
      if (it.kind === 'cottage_hearth') {
        const brewed = Boolean(save.dailyClaimed.cottage_tea);
        return {
          ...it,
          label: brewed ? 'Cozy Hearth Fire 🔥' : 'Brew Daily Clover Tea ☕'
        };
      }
      if (it.kind === 'bookshop_donate') {
        const pendingRelics = save.foundRelics.filter((rid) => !save.donatedRelics.includes(rid)).length;
        const pendingArts = save.appraisedArtifacts.filter((aid) => !save.donatedArtifacts.includes(aid)).length;
        const pending = pendingRelics + pendingArts;
        return {
          ...it,
          label: pending > 0 ? `Donate ${pending} Keepsake${pending > 1 ? 's' : ''} 🏺` : 'Curator’s Museum Registry 📚'
        };
      }
      if (it.kind === 'bookshop_appraise') {
        const cnt = (save.mysteryContainers.mossy_geode ?? 0) + (save.mysteryContainers.corked_bottle ?? 0);
        return {
          ...it,
          label: cnt > 0 ? `Crack ${cnt} Mystery Find${cnt > 1 ? 's' : ''} 🪨` : 'Mystery Appraisal Bench 🪨'
        };
      }
      if (it.kind === 'windmill_gears') {
        return {
          ...it,
          label: save.puzzles.windmillFixed
            ? 'Windmill Gears (Aligned ✓)'
            : save.puzzles.windmillPinFound
              ? 'Align Clockwork Gears ⚙️'
              : 'Clockwork Gears (Need Brass Pin)'
        };
      }
      if (it.kind === 'watermill_sluice') {
        return {
          ...it,
          label: save.puzzles.sluiceBalanced
            ? 'Sluice Balanced ✓'
            : save.puzzles.sluiceIntakePulled
              ? 'Balance Water Pressure 💧'
              : 'Sluice Console (Pull Creek Lever Outside)'
        };
      }
      return it;
    });
  };

  const update = (timeSec: number, activeId: BuildingId | null, puzzles?: PuzzleState) => {
    if (!activeId) return;
    for (const e of fireplaceEmbers) {
      const t = (timeSec * 0.85 + e.phase) % 1;
      e.mesh.position.set(
        e.baseX + Math.sin(timeSec * 5.2 + e.phase * 14) * 0.24,
        e.baseY + t * 0.72,
        e.baseZ
      );
      e.mesh.scale.setScalar(1.0 - t * 0.55);
      (e.mesh.material as THREE.MeshBasicMaterial).opacity = Math.sin(t * Math.PI) * 0.92;
    }
    if (activeId === 'windmill' && windmillInnerShaft && puzzles?.windmillFixed) {
      windmillInnerShaft.rotation.y = timeSec * 0.85;
    }
    if (activeId === 'watermill' && watermillInnerShaft && (puzzles?.sluiceIntakePulled || puzzles?.sluiceBalanced)) {
      watermillInnerShaft.rotation.x = timeSec * 1.4;
    }
    if (activeId === 'bookshop') {
      for (const [rid, entry] of museumRelicBadges.entries()) {
        if (entry.sprite.visible) {
          entry.sprite.position.y = 1.52 + Math.sin(timeSec * 2.8 + rid.length) * 0.06;
        }
      }
    }
    interiorLightA.intensity = 2.55 + Math.sin(timeSec * 6.5) * 0.15;
  };

  return {
    getRoomInfo(id) {
      const r = rooms.get(id)!;
      return { spawnX: r.spawnX, spawnZ: r.spawnZ, centerX: r.centerX, centerZ: r.centerZ, bgColor: r.bgColor };
    },
    getActiveBuilding: () => currentActiveId,
    isRoomVisible: (id) => Boolean(rooms.get(id)?.group.visible),
    setActiveBuilding,
    isBlocked,
    getInteractables,
    syncFromSave,
    update
  };
}

export { BUILDING_DEFS };
