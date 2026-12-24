import * as THREE from 'three';
import { assets } from './assetLoader';
import {
  createAncientRuinsArch,
  createBoathouseAndRowboat,
  createCoveredBridge,
  createHedgeMazeWalls,
  createOverlookGazebo,
  createWaterwheelMill,
  createWindmill,
  LandmarkBuildResult
} from './landmarks';
import {
  createOrganicTerrainAndWater,
  getCreekCenterX,
  getCreekHalfWidth,
  sampleBeachSandWeight,
  sampleCobbleWeight,
  sampleDirtWeight,
  sampleOceanDepth,
  sampleValleyRimDist,
  sampleWaterDepth
} from './terrainAndWater';
import { buildNaturalValleyBoundaries } from './valleyBoundaries';
import { IngredientId, PuzzleState, SeasonType, TimePhase, TreatId, WeatherType, ZoneId } from '../data/types';
import { BUILDING_DEFS, DAILY_TREASURE_SPOTS, RELIC_DEFS, SIGNPOSTS, YARD_PROPS } from '../data/gameData';

export interface BoxCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface ForageNode {
  id: string;
  ingredient: IngredientId;
  x: number;
  z: number;
  collected: boolean;
  requiresBridge?: boolean;
  mesh: THREE.Object3D;
  sparkle: THREE.Mesh;
}

export interface RelicSpot {
  id: string;
  x: number;
  z: number;
  method: 'digger' | 'splasher' | 'herder';
  requiresBridge?: boolean;
  group: THREE.Group;
  ring: THREE.Mesh;
}

export interface BenchSpot {
  id: string;
  label: string;
  x: number;
  z: number;
  sitX: number;
  sitZ: number;
}

export interface PuzzleInteractable {
  id: string;
  kind: 'crumb' | 'windmill_pin' | 'windmill_fix' | 'sluice_lever' | 'ridge_burrow' | 'lake_lantern' | 'rune_stone';
  index: number;
  label: string;
  x: number;
  z: number;
  mesh: THREE.Object3D;
  light?: THREE.PointLight;
  handleMesh?: THREE.Object3D;
  glowMesh?: THREE.Mesh;
}

export interface HerdDuck {
  id: number;
  x: number;
  z: number;
  vx: number;
  vz: number;
  herded: boolean;
  facing: number;
  group: THREE.Group;
  walkMesh: THREE.Mesh;
  swimMesh: THREE.Mesh;
  shadowMesh: THREE.Mesh;
  phase: number;
  setSwimming: (swimming: boolean) => void;
}

export interface DailyTreasureNode {
  id: string;
  method: 'digger' | 'splasher';
  x: number;
  z: number;
  label: string;
  activeToday: boolean;
  claimed: boolean;
  alerted: boolean;
  group: THREE.Group;
  ring: THREE.Mesh;
}

export interface TossedTreatState {
  active: boolean;
  treatId: TreatId;
  assignedDogId: string | null;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
}

export interface FetchBallState {
  id: number;
  active: boolean;
  assignedDogId: string | null;
  carriedByDogId: string | null;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  blockedTime: number;
}

export interface DistractionSpot {
  id: string;
  x: number;
  z: number;
  kind: 'flower' | 'sunflower' | 'water' | 'campfire' | 'well' | 'forage' | 'butterfly' | 'villager';
  emote: string;
}

export interface WorldHandles {
  colliders: BoxCollider[];
  forageNodes: ForageNode[];
  relicSpots: RelicSpot[];
  dailyTreasures: DailyTreasureNode[];
  benches: BenchSpot[];
  puzzleNodes: PuzzleInteractable[];
  herdDucks: HerdDuck[];
  yardPropMeshes: Map<string, THREE.Object3D>;
  windowMaterials: THREE.MeshStandardMaterial[];
  lanternLights: THREE.PointLight[];
  targetReticle: THREE.Group;
  ridgeSlabPos: { x: number; z: number };
  spyglassPos: { x: number; z: number };
  tailorWardrobePos: { x: number; z: number };
  yardGridPostPos: { x: number; z: number };
  shippingBinPos: { x: number; z: number };
  restorationHallPos: { x: number; z: number };
  pineHollowsPos: { x: number; z: number };
  starlightEndlessPos: { x: number; z: number };
  sunbeamFerryPos: { x: number; z: number };
  skimmingSpots: { id: string; x: number; z: number; zone: 'creek' | 'lake'; label: string }[];
  setFestivalActive: (active: boolean) => void;
  respawnSeasonalForage: (season: SeasonType, conservatoryUnlocked: boolean) => void;
  fetchBalls: FetchBallState[];
  tossedTreat: TossedTreatState;
  getActiveFetchBallCount: () => number;
  setRidgeSlabWeighted: (weighted: boolean) => void;
  setNoticeBoardAlert: (hasClaimable: boolean) => void;
  syncDailyTreasures: (day: number, claimedIds: string[]) => void;
  throwFetchBall: (
    fromX: number,
    fromZ: number,
    dirX: number,
    dirZ: number,
    groundY: number,
    maxActive?: number,
    isBlockedFn?: (x: number, z: number) => boolean
  ) => FetchBallState | null;
  updateFetchBalls: (
    dt: number,
    getGroundH: (x: number, z: number) => number,
    isBlockedFn: (x: number, z: number) => boolean,
    onBounce?: (x: number, y: number, z: number, intensity: number) => void
  ) => void;
  setFetchBallCarried: (ballId: number, dogId: string | null, x?: number, y?: number, z?: number) => void;
  clearFetchBall: (ballId?: number) => void;
  tossTreat: (
    fromX: number,
    fromZ: number,
    dirX: number,
    dirZ: number,
    groundY: number,
    treatId: TreatId,
    treatEmoji: string,
    isBlockedFn: (x: number, z: number) => boolean
  ) => TossedTreatState | null;
  updateTossedTreat: (
    dt: number,
    getGroundH: (x: number, z: number) => number,
    isBlockedFn: (x: number, z: number) => boolean
  ) => void;
  clearTossedTreat: () => void;
  getDynamicDistractions: () => DistractionSpot[];
  spawnFootstepPuff: (x: number, y: number, z: number) => void;
  stokeCampfire: () => void;
  isCampfireLit: () => boolean;
  updateAtmosphere: (
    timeSec: number,
    dt: number,
    phase: TimePhase,
    weather: WeatherType,
    bonfireLit: boolean,
    playerX: number,
    playerZ: number,
    puzzles: PuzzleState,
    season?: SeasonType
  ) => void;
  setTownProgress: (rank: number, bridgeRepaired: boolean, placedYardProps: string[], puzzles: PuzzleState) => void;
  spawnScentRibbon: (from: THREE.Vector3, to: THREE.Vector3) => void;
  spawnBurstParticles: (pos: THREE.Vector3, color: number, count?: number) => void;
  setMapCaptureMode: (capturing: boolean) => void;
  getZoneAt: (x: number, z: number) => ZoneId;
  getGroundHeight: (x: number, z: number, bridgeRepaired: boolean, puzzles: PuzzleState) => number;
  isBlocked: (x: number, z: number, bridgeRepaired: boolean, puzzles: PuzzleState, allowWater?: boolean) => boolean;
}

export function buildCloverbrookWorld(scene: THREE.Scene): WorldHandles {
  const colliders: BoxCollider[] = [];
  const forageNodes: ForageNode[] = [];
  const relicSpots: RelicSpot[] = [];
  const dailyTreasures: DailyTreasureNode[] = [];
  const benches: BenchSpot[] = [];
  const puzzleNodes: PuzzleInteractable[] = [];
  const herdDucks: HerdDuck[] = [];
  const staticDistractionSpots: DistractionSpot[] = [
    { id: 'spot_campfire', x: 1.0, z: 2.0, kind: 'campfire', emote: '🔥' },
    { id: 'spot_wishing_well', x: -14.4, z: 4.6, kind: 'well', emote: '✨' },
    { id: 'spot_doghouse', x: -39.6, z: -4.4, kind: 'flower', emote: '🐾' },
    // Scenic water banks along Willow Creek, Orchard Duck Pond & Starlight Lake (all guaranteed walkable!)
    { id: 'spot_water_pier', x: 47.4, z: 26.0, kind: 'water', emote: '💦' },
    { id: 'spot_water_sluice', x: 48.0, z: 14.5, kind: 'water', emote: '💦' },
    { id: 'spot_water_creek', x: 48.2, z: 3.5, kind: 'water', emote: '💦' },
    { id: 'spot_water_mill', x: 51.2, z: -5.8, kind: 'water', emote: '💦' },
    { id: 'spot_water_pond_n', x: 24.0, z: 66.2, kind: 'water', emote: '💦' },
    { id: 'spot_water_pond_w', x: 18.4, z: 72.0, kind: 'water', emote: '💦' },
    { id: 'spot_water_lake_dock', x: 89.2, z: 62.0, kind: 'water', emote: '💦' },
    { id: 'spot_water_lake_s', x: 87.5, z: 76.0, kind: 'water', emote: '💦' }
  ];
  let currentWorldSeason: SeasonType = 'spring';
  const yardPropMeshes = new Map<string, THREE.Object3D>();
  const windowMaterials: THREE.MeshStandardMaterial[] = [];
  const lanternEntries: { light: THREE.PointLight; isActive: () => boolean }[] = [];
  const lanternLights: THREE.PointLight[] = [];
  let bridgeLightsActive = false;
  let yardLanternActive = false;
  const registerLanternLight = (light: THREE.PointLight, isActive: () => boolean = () => true) => {
    lanternLights.push(light);
    lanternEntries.push({ light, isActive });
  };
  const landmarkUpdaters: { fn: (t: number, dt: number, active?: boolean) => void; isWindmill?: boolean }[] = [];
  const ambientSwimmers: {
    group: THREE.Group;
    sprite: THREE.Mesh;
    cx: number;
    cz: number;
    rx: number;
    rz: number;
    speed: number;
    phase: number;
  }[] = [];
  const floatingLilyPads: { mesh: THREE.Object3D; baseY: number; phase: number }[] = [];
  const sparkleTex1 = assets.getSprite('prop_dig_sparkle_1').map;
  const sparkleTex2 = assets.getSprite('prop_dig_sparkle_2').map;
  const twinkleSparkles: {
    mesh: THREE.Mesh;
    mat: THREE.MeshBasicMaterial;
    baseY: number;
    phase: number;
  }[] = [];

  const createPixelSparkle = (size: number, colorHex: string, baseY: number, phase: number): THREE.Mesh => {
    const mat = new THREE.MeshBasicMaterial({
      map: sparkleTex1,
      color: colorHex,
      alphaTest: 0.45,
      transparent: false,
      side: THREE.DoubleSide
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat);
    m.position.y = baseY;
    m.userData.hideOnMap = true;
    twinkleSparkles.push({ mesh: m, mat, baseY, phase });
    return m;
  };

  const registerLandmark = (res: LandmarkBuildResult, isWindmill = false) => {
    colliders.push(...res.colliders);
    for (const l of res.lanternLights) registerLanternLight(l);
    if (res.update) landmarkUpdaters.push({ fn: res.update, isWindmill });
  };

  // Shared materials (organic curved terrain, water & wind-grass are added after building colliders!)
  const stoneMat = new THREE.MeshStandardMaterial({ color: '#aba296', roughness: 0.92 });
  const plankPair = assets.getTile('wood_planks', 2, 2);
  const plankMat = new THREE.MeshStandardMaterial({
    map: plankPair.map,
    normalMap: plankPair.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.84
  });
  const postMat = new THREE.MeshStandardMaterial({ color: '#6b4730', roughness: 0.9 });

  // Shared cozy pixel-art river stepping-stone helper (replaces flat untextured 3D cylinders!)
  const stepStonePair1 = assets.getSprite('prop_stepping_stone_1');
  const stepStonePair2 = assets.getSprite('prop_stepping_stone_2');
  const stepStoneMat1 = new THREE.MeshStandardMaterial({
    map: stepStonePair1.map,
    normalMap: stepStonePair1.normalMap,
    normalScale: new THREE.Vector2(0.58, 0.58),
    alphaTest: 0.45,
    transparent: false,
    roughness: 0.88,
    side: THREE.DoubleSide
  });
  const stepStoneMat2 = new THREE.MeshStandardMaterial({
    map: stepStonePair2.map,
    normalMap: stepStonePair2.normalMap,
    normalScale: new THREE.Vector2(0.58, 0.58),
    alphaTest: 0.45,
    transparent: false,
    roughness: 0.88,
    side: THREE.DoubleSide
  });
  const makePixelSteppingStone = (sx: number, sy: number, sz: number, variantIdx: number, w = 2.55, d = 2.2) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), variantIdx % 2 === 0 ? stepStoneMat1 : stepStoneMat2);
    m.rotation.x = -Math.PI / 2;
    m.position.set(sx, sy, sz);
    if (variantIdx % 3 === 1) m.scale.x = -1;
    m.receiveShadow = true;
    return m;
  };

  // Southern Mossy Pixel-Art Stepping-Stone Ford across curving Willow Creek (always walkable at z: 44!)
  const fordCenter = getCreekCenterX(44);
  const fordHalf = getCreekHalfWidth(44);
  let fordIdx = 0;
  for (let fx = fordCenter - fordHalf - 0.3; fx <= fordCenter + fordHalf + 0.4; fx += 2.35) {
    scene.add(makePixelSteppingStone(fx, 0.085, 44 + Math.sin(fx * 1.1) * 0.32, fordIdx++, 2.65, 2.25));
  }

  // Puzzle Pixel-Art Stepping Stones to Puddles's Organic Reed Island (raised when Willow Creek Mill sluice is balanced!)
  const sluiceStonesGroup = new THREE.Group();
  [50.2, 52.1, 54.0, 55.9].forEach((sx, idx) => {
    sluiceStonesGroup.add(makePixelSteppingStone(sx, 0.1, 14.5 + Math.sin(sx * 1.4) * 0.16, idx + 1, 2.35, 2.05));
  });
  sluiceStonesGroup.visible = false;
  scene.add(sluiceStonesGroup);

  // Old Sal's Cedar Pier projecting gracefully over curved Willow Creek (x: 47.8..56.2, z: 24.5..27.5)
  const pierDeck = new THREE.Mesh(new THREE.BoxGeometry(8.4, 0.24, 3.0), plankMat);
  pierDeck.position.set(52.0, 0.14, 26);
  pierDeck.castShadow = true;
  pierDeck.receiveShadow = true;
  scene.add(pierDeck);
  for (const px of [49.0, 52.2, 55.4]) {
    for (const pz of [24.65, 27.35]) {
      const piling = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.65, 6), postMat);
      piling.position.set(px, 0.22, pz);
      scene.add(piling);
    }
  }

  // ── 3. ARTICULATED 3D LANDMARKS (BUILT VIA CODEX / GPT 6.3 ASTRA!) ───────
  // 1) Old Windmill (Sunlit Meadowlands — Maple's Puzzle!)
  registerLandmark(createWindmill(scene, -24, 62), true);
  colliders.push({ minX: -25.4, maxX: -22.6, minZ: 63.5, maxZ: 64.9 }); // Solid Windmill front doorstep

  // 2) Waterwheel Mill (Willow Creek West Bank — stone millhouse on dry land, wooden waterwheel spinning in the creek!)
  registerLandmark(createWaterwheelMill(scene, 50.8, -12));
  colliders.push({ minX: 49.0, maxX: 52.6, minZ: -10.2, maxZ: -8.85 }); // Solid Mill front doorstep

  // 3) Covered Bridge (Willow Creek Crossing at z = -24 — unlocked at Town Rank 2!)
  // Keep PointLights attached directly to scene (always visible, gated via intensity=0)
  // so unlocking Town Rank 2 NEVER changes NUM_POINT_LIGHTS or triggers a Three.js shader recompile stall!
  const coveredBridgeRes = createCoveredBridge(scene, 58.5, -24, 16);
  const repairedBridgeGroup = coveredBridgeRes.group;
  repairedBridgeGroup.updateMatrixWorld(true);
  for (const bl of coveredBridgeRes.lanternLights) {
    scene.attach(bl);
    bl.intensity = 0;
    registerLanternLight(bl, () => bridgeLightsActive);
  }
  repairedBridgeGroup.visible = false;

  // Broken bridge barricade before Town Rank 2
  const brokenBridgeBarrier = new THREE.Group();
  const brokenLeft = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.22, 3.0), plankMat);
  brokenLeft.position.set(51.8, 0.14, -24);
  const brokenRight = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.22, 3.0), plankMat);
  brokenRight.position.set(65.2, 0.14, -24);
  const barricade = new THREE.Mesh(
    new THREE.BoxGeometry(0.26, 1.0, 3.2),
    new THREE.MeshStandardMaterial({ color: '#c97b42', roughness: 0.85 })
  );
  barricade.position.set(50.6, 0.55, -24);
  brokenBridgeBarrier.add(brokenLeft, brokenRight, barricade);
  scene.add(brokenBridgeBarrier);

  // 4) Overlook Gazebo (Bramble Ridge Summit!)
  registerLandmark(createOverlookGazebo(scene, -82, -80));

  // 5) Boathouse & Gently Bobbing Rowboat (Starlight Lake!)
  registerLandmark(createBoathouseAndRowboat(scene, 86, 62));
  colliders.push({ minX: 84.4, maxX: 87.6, minZ: 63.6, maxZ: 64.8 }); // Solid Boathouse front doorstep

  // 6) Ancient Stone Ruins Archway (Whispering Pine Woods!)
  registerLandmark(createAncientRuinsArch(scene, 100, -56));

  // 7) Maren's Bakery Hedge Maze (North of Maren's Bakery — Biscuit's Puzzle!)
  registerLandmark(
    createHedgeMazeWalls(scene, [
      // Outer box with south-east entry at x=-6..+1.1, z=-18 (clean non-protruding corners, zero coplanar overlaps!)
      { x: -18, z: -26, w: 1.8, d: 17.8 },
      { x: 2, z: -26, w: 1.8, d: 17.8 },
      { x: -8, z: -34, w: 18.8, d: 1.8 },
      { x: -11.7, z: -18, w: 11.4, d: 1.8 },
      // Inner cozy maze baffles (cleanly seated 0.3u inside West/East walls — generous walkable alleys!)
      { x: -11.65, z: -23.5, w: 11.5, d: 1.6 },
      { x: -3.8, z: -28.5, w: 10.4, d: 1.6 }
    ])
  );

  // ── 4. COZY COTTAGES (SANCTUARY, MAREN'S BAKERY, JUN'S BOOKSHOP, TOBY'S CART)
  const chimneys: THREE.Vector3[] = [];

  const createLantern = (x: number, y: number, z: number, intensity = 2.2, distance = 10, flip = 1) => {
    const g = new THREE.Group();
    const postSprite = assets.createBillboardMesh('prop_lantern_post', 1.72, y * 0.9, { normalScale: 0.6 });
    postSprite.scale.x = flip;
    g.add(postSprite, assets.createContactShadow(0.45));
    g.position.set(x, 0, z);
    scene.add(g);

    const light = new THREE.PointLight('#ffbd61', intensity, distance, 1.5);
    light.position.set(x + flip * 0.34, y * 0.56, z + 0.18);
    scene.add(light);
    registerLanternLight(light);
    colliders.push({ minX: x - 0.16, maxX: x + 0.16, minZ: z - 0.16, maxZ: z + 0.16 });
    return light;
  };

  const mapOnlyRoofs: THREE.Object3D[] = [];
  const gameplayPixelBuildings: THREE.Object3D[] = [];

  const buildCottage = (opts: {
    spriteId: 'bldg_sanctuary' | 'bldg_bakery' | 'bldg_bookshop';
    x: number;
    z: number;
    w: number;
    d: number;
    spriteSize: number;
    roofTile: 'roof_terracotta' | 'roof_slate';
    hasChimney?: boolean;
  }) => {
    const group = new THREE.Group();
    group.position.set(opts.x, 0, opts.z);

    // Neo-16-bit 3/4 oblique pixel-art cottage facade anchored cleanly right behind the doorstep!
    const facade = assets.createBillboardMesh(opts.spriteId, opts.spriteSize, opts.spriteSize, {
      normalScale: 0.42,
      roughness: 0.92,
      emissiveSpriteId: opts.spriteId,
      emissiveColor: '#ffc25c',
      emissiveIntensity: 0.5
    });
    facade.position.set(0, 0, opts.d * 0.5 + 0.12);
    windowMaterials.push(facade.material as THREE.MeshStandardMaterial);
    gameplayPixelBuildings.push(facade);

    const shadow = assets.createContactShadow(opts.w * 0.58, opts.d * 0.56);
    shadow.position.set(0, 0.025, 0.25);

    // Overhead textured roof shown ONLY during top-down aerial Valley Map capture so the map shows crisp cottages!
    const roofPair = assets.getTile(opts.roofTile, 3, 2);
    const mapRoof = new THREE.Mesh(
      new THREE.BoxGeometry(opts.w + 0.6, 0.6, opts.d + 0.6),
      new THREE.MeshStandardMaterial({ map: roofPair.map, roughness: 0.85 })
    );
    mapRoof.position.set(0, 1.2, 0);
    mapRoof.visible = false;
    mapOnlyRoofs.push(mapRoof);

    group.add(facade, shadow, mapRoof);

    if (opts.hasChimney) {
      chimneys.push(new THREE.Vector3(opts.x + opts.spriteSize * 0.29, opts.spriteSize * 0.94, opts.z + opts.d * 0.5));
    }

    scene.add(group);
    // Preserve exact doorstep collision bounds so doormats & NPC positions stay 100% consistent!
    colliders.push({
      minX: opts.x - opts.w * 0.5 - 0.35,
      maxX: opts.x + opts.w * 0.5 + 0.35,
      minZ: opts.z - opts.d * 0.5 - 0.35,
      maxZ: opts.z + opts.d * 0.5 + 0.55
    });
  };

  buildCottage({ spriteId: 'bldg_sanctuary', x: -46, z: -12, w: 6.4, d: 4.5, spriteSize: 7.8, roofTile: 'roof_terracotta', hasChimney: true });
  buildCottage({ spriteId: 'bldg_bakery', x: -8, z: -14, w: 5.8, d: 4.4, spriteSize: 7.4, roofTile: 'roof_terracotta', hasChimney: true });
  buildCottage({ spriteId: 'bldg_bookshop', x: 10, z: -14, w: 5.6, d: 4.4, spriteSize: 7.3, roofTile: 'roof_slate', hasChimney: true });

  // Sanctuary Porch Bell Post (-40.5, -7.6) — cozy pixel-art bell & lantern post!
  const bellPost = new THREE.Group();
  bellPost.position.set(-40.5, 0, -7.6);
  const bellSprite = assets.createBillboardMesh('prop_porch_bell', 1.92, 2.4, { normalScale: 0.62 });
  const bellLight = new THREE.PointLight('#ffbd61', 2.2, 11, 1.45);
  bellLight.position.set(-0.32, 1.65, 0.22);
  registerLanternLight(bellLight);
  bellPost.add(bellSprite, assets.createContactShadow(0.56), bellLight);
  scene.add(bellPost);
  colliders.push({ minX: -40.72, maxX: -40.28, minZ: -7.82, maxZ: -7.38 });

  // Neo-16-bit Pixel Brick Treat Oven (-51.0, -8.2) with glowing hearth fire & chimney smoke!
  const ovenGroup = new THREE.Group();
  ovenGroup.position.set(-51.0, 0, -8.2);
  const ovenSprite = assets.createBillboardMesh('prop_brick_oven', 2.45, 2.55, {
    normalScale: 0.5,
    emissiveSpriteId: 'prop_brick_oven',
    emissiveColor: '#ff9d3b',
    emissiveIntensity: 1.35
  });
  windowMaterials.push(ovenSprite.material as THREE.MeshStandardMaterial);
  ovenGroup.add(ovenSprite, assets.createContactShadow(0.92, 0.68));
  chimneys.push(new THREE.Vector3(-50.95, 2.42, -8.2));
  scene.add(ovenGroup);
  colliders.push({ minX: -51.7, maxX: -50.3, minZ: -8.8, maxZ: -7.6 });

  // Neo-16-bit Pixel Toby's Carpenter & Yard Market Cart (14, 10)
  const cartGroup = new THREE.Group();
  cartGroup.position.set(14, 0, 10);
  const cartSprite = assets.createBillboardMesh('bldg_toby_cart', 4.85, 4.65, { normalScale: 0.45 });
  cartSprite.position.set(0, 0, 0.5);
  gameplayPixelBuildings.push(cartSprite);
  const cartMapRoof = new THREE.Mesh(
    new THREE.BoxGeometry(3.8, 0.4, 2.0),
    new THREE.MeshStandardMaterial({ map: assets.getTile('wood_planks', 2, 1).map, roughness: 0.85 })
  );
  cartMapRoof.position.y = 0.8;
  cartMapRoof.visible = false;
  mapOnlyRoofs.push(cartMapRoof);
  cartGroup.add(cartSprite, assets.createContactShadow(1.9, 1.15), cartMapRoof);
  scene.add(cartGroup);
  colliders.push({ minX: 12.2, maxX: 15.8, minZ: 9.1, maxZ: 10.9 });

  // Neo-16-bit Pixel Town Request Notice Board (1, -8) with live glowing "!" when requests are claimable!
  const boardGroup = new THREE.Group();
  boardGroup.position.set(1, 0, -8);
  const boardSprite = assets.createBillboardMesh('prop_notice_board', 2.85, 2.7, { normalScale: 0.5 });
  const boardAlertSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: assets.createEmoteCanvasTexture('❗', '#ffe47a'), transparent: true })
  );
  boardAlertSprite.scale.set(0.86, 0.86, 1);
  boardAlertSprite.position.set(0, 3.05, 0.08);
  boardAlertSprite.visible = false;
  boardAlertSprite.userData.hideOnMap = true;
  boardGroup.add(boardSprite, assets.createContactShadow(1.15, 0.58), boardAlertSprite);
  scene.add(boardGroup);
  colliders.push({ minX: -0.1, maxX: 2.1, minZ: -8.4, maxZ: -7.6 });
  const setNoticeBoardAlert = (hasClaimable: boolean) => {
    boardAlertSprite.visible = hasClaimable;
  };

  // Soft feathered radial-gradient glow texture (zero hard circle edges on cobblestones or flame heart!)
  const makeRadialGlowTex = (inner: string, mid: string) => {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d')!;
    const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
    g.addColorStop(0, inner);
    g.addColorStop(0.42, mid);
    g.addColorStop(1, 'rgba(255, 120, 20, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };
  const campfireGroundGlowTex = makeRadialGlowTex('rgba(255, 178, 72, 0.52)', 'rgba(255, 128, 34, 0.2)');
  const campfireFlameGlowTex = makeRadialGlowTex('rgba(255, 232, 138, 0.72)', 'rgba(255, 145, 42, 0.26)');

  // Cozy Animated Pixel-Art Town Square Campfire (1, 2) — crisp mossy stones + glowing crackling pixel flames + rising embers!
  const campfireUnlitPair = assets.getSprite('prop_campfire_unlit');
  const campfireLitPairs = [
    assets.getSprite('prop_campfire_lit_1'),
    assets.getSprite('prop_campfire_lit_2'),
    assets.getSprite('prop_campfire_lit_3')
  ];
  const campfireGroup = new THREE.Group();
  campfireGroup.position.set(1, 0, 2);
  const campfireMesh = assets.createBillboardMesh('prop_campfire_lit_1', 2.72, 2.72, { normalScale: 0.58 });
  const campfireMat = campfireMesh.material as THREE.MeshStandardMaterial;
  const campfireShadow = assets.createContactShadow(1.12, 0.78);
  // Soft feathered ember warmth on the cobblestones around the stone ring (zero sharp edge!)
  const campfireGlowMat = new THREE.MeshBasicMaterial({
    map: campfireGroundGlowTex,
    transparent: true,
    opacity: 0.7,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const campfireGlowDisc = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 4.4), campfireGlowMat);
  campfireGlowDisc.rotation.x = -Math.PI / 2;
  campfireGlowDisc.position.y = 0.036;
  campfireGlowDisc.userData.hideOnMap = true;
  // Soft radial flame-heart bloom sprite centered ONLY over the dancing yellow fire (keeps stone ring rich & crisp!)
  const campfireFlameHaloMat = new THREE.SpriteMaterial({
    map: campfireFlameGlowTex,
    transparent: true,
    opacity: 0.65,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const campfireFlameHalo = new THREE.Sprite(campfireFlameHaloMat);
  campfireFlameHalo.position.set(0, 0.96, 0.08);
  campfireFlameHalo.scale.set(1.65, 1.65, 1);
  campfireFlameHalo.userData.hideOnMap = true;
  campfireGroup.add(campfireMesh, campfireShadow, campfireGlowDisc, campfireFlameHalo);
  scene.add(campfireGroup);
  colliders.push({ minX: -0.18, maxX: 2.18, minZ: 0.85, maxZ: 3.05 });

  // 14 pre-allocated rising glowing pixel ember sparks (zero GC, curling gently upward!)
  const campfireEmberGeom = new THREE.BoxGeometry(0.085, 0.085, 0.085);
  const campfireEmberCols = [0xfff2a6, 0xffc652, 0xff8a33, 0xffe27a];
  const campfireEmbers = Array.from({ length: 14 }, (_, i) => {
    const mat = new THREE.MeshBasicMaterial({
      color: campfireEmberCols[i % campfireEmberCols.length],
      transparent: true,
      opacity: 0.9,
      depthWrite: false
    });
    const m = new THREE.Mesh(campfireEmberGeom, mat);
    m.position.set(1, 0.7, 2);
    m.userData.hideOnMap = true;
    scene.add(m);
    return {
      mesh: m,
      mat,
      phase: i / 14,
      speed: 0.52 + (i % 5) * 0.11,
      driftAng: i * 1.9,
      radius: 0.14 + (i % 4) * 0.11,
      maxH: 1.55 + (i % 3) * 0.45
    };
  });

  let campfireUserLit = true;
  let campfireStokeBoost = 0;

  const bonfireLight = new THREE.PointLight('#ff943b', 2.0, 15, 1.38);
  bonfireLight.position.set(1, 1.45, 2.1);
  scene.add(bonfireLight);

  // Warm ivy-draped pixel lanterns along the main valley spine (Sanctuary porch light is built into the Porch Bell Post!)
  createLantern(-10, 2.7, -8, 2.2, 10, 1);
  createLantern(12, 2.7, -8, 2.2, 10, -1);
  createLantern(46, 2.6, 24, 2.1, 10, 1);
  createLantern(48.5, 2.6, -20.8, 2.0, 10, 1);
  createLantern(-22, 2.7, 67, 2.0, 10, -1);

  // Festive String Garlands (Rank 3+ — glow warmly ONLY at dusk/twilight/bonfire, never distracting yellow dots in broad daylight!)
  let garlandUnlocked = false;
  const festiveGarlandGroup = new THREE.Group();
  const bulbMat = new THREE.MeshStandardMaterial({ color: '#fff1b8', emissive: '#ffbe4f', emissiveIntensity: 2.2 });
  const garlandPairs: [THREE.Vector3, THREE.Vector3][] = [
    [new THREE.Vector3(-10, 2.6, -8), new THREE.Vector3(12, 2.6, -8)],
    [new THREE.Vector3(-10, 2.6, -8), new THREE.Vector3(-8, 2.6, 8)],
    [new THREE.Vector3(12, 2.6, -8), new THREE.Vector3(12, 2.6, 8)]
  ];
  for (const [p1, p2] of garlandPairs) {
    for (let i = 1; i < 9; i++) {
      const t = i / 9;
      const p = new THREE.Vector3().lerpVectors(p1, p2, t);
      p.y -= Math.sin(t * Math.PI) * 0.6;
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.12, 6, 6), bulbMat);
      orb.position.copy(p);
      festiveGarlandGroup.add(orb);
    }
  }
  festiveGarlandGroup.visible = false;
  scene.add(festiveGarlandGroup);

  // ── 5. ALL 7 INTERACTIVE EXPLORATION PUZZLES! ────────────────────────────
  const placeBillboard = (spriteId: string, x: number, z: number, w: number, h: number, ns = 0.42, shadowR = w * 0.34) => {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const m = assets.createBillboardMesh(spriteId, w, h, { normalScale: ns });
    const s = assets.createContactShadow(shadowR);
    g.add(m, s);
    scene.add(g);
    return g;
  };

  // Puzzle 1 (Biscuit): Maren's Scent-Order Garden Spice Maze (0: Oats -> 1: Apple -> 2: Honey)!
  // Placed out of simple entrance order so reading Maren's Bakery chalkboard delivers a real Aha! moment!
  const spiceSpecs: { x: number; z: number; idx: number; icon: string; name: string }[] = [
    { x: -14.5, z: -21, idx: 0, icon: '🌾', name: 'Oat Spice Bowl' },
    { x: -14.5, z: -30.5, idx: 1, icon: '🍎', name: 'Apple Spice Bowl' },
    { x: -2.5, z: -21, idx: 2, icon: '🍯', name: 'Honey Spice Bowl' }
  ];
  spiceSpecs.forEach((sp) => {
    const g = new THREE.Group();
    g.position.set(sp.x, 0, sp.z);
    const ped = assets.createBillboardMesh('prop_spice_pedestal', 1.48, 1.76, { normalScale: 0.55 });
    const sh = assets.createContactShadow(0.55, 0.38);
    const badge = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: assets.createEmoteCanvasTexture(sp.icon, '#fff8e2'), transparent: true })
    );
    badge.scale.set(0.68, 0.68, 1);
    badge.position.set(0, 1.98, 0.05);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.52, 0.68, 18),
      new THREE.MeshBasicMaterial({ color: '#ffd978', side: THREE.DoubleSide, transparent: true, opacity: 0.36 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.05;
    g.add(ped, sh, badge, ring);
    scene.add(g);
    colliders.push({ minX: sp.x - 0.3, maxX: sp.x + 0.3, minZ: sp.z - 0.28, maxZ: sp.z + 0.24 });
    puzzleNodes.push({
      id: `crumb_${sp.idx}`,
      kind: 'crumb',
      index: sp.idx,
      label: `Warm ${sp.icon} ${sp.name}`,
      x: sp.x,
      z: sp.z,
      mesh: g,
      glowMesh: ring
    });
  });

  // Puzzle 2 (Maple): Windmill Buried Brass Pin (-34, 72) -> then enter Old Windmill to align the 3 clockwork gears!
  const pinMound = new THREE.Group();
  pinMound.position.set(-34, 0, 72);
  const pmSoil = assets.createBillboardMesh('prop_dig_mound', 1.74, 1.16, { normalScale: 0.56 });
  const pmShadow = assets.createContactShadow(0.7, 0.46);
  const pmGlow = createPixelSparkle(0.76, '#fff8d4', 0.94, 1.2);
  pinMound.add(pmSoil, pmShadow, pmGlow);
  scene.add(pinMound);
  puzzleNodes.push({ id: 'windmill_pin', kind: 'windmill_pin', index: 0, label: 'Dig Brass Windmill Pin 🕳️', x: -34, z: 72, mesh: pinMound, glowMesh: pmGlow });

  const windmillBrambles = new THREE.Group();
  for (const [bx, bz] of [[-21.2, 69.5], [-19, 67.6], [-16.8, 69.5]]) {
    const bm = assets.createBillboardMesh('prop_bramble', 1.9, 1.65, { normalScale: 0.45 });
    bm.position.set(bx, 0, bz);
    windmillBrambles.add(bm);
  }
  scene.add(windmillBrambles);

  // Puzzle 3: 4 Runaway Orchard Pixel-Art Ducks (walk on land, splash into cute swimming sprites in pond!)
  const duckSpawns: [number, number][] = [
    [13, 57],
    [35, 58],
    [12, 83],
    [36, 82]
  ];
  duckSpawns.forEach(([dx, dz], idx) => {
    const dg = new THREE.Group();
    const walkMesh = assets.createBillboardMesh('duck_walk', 1.12, 1.12, { normalScale: 0.48 });
    const swimMesh = assets.createBillboardMesh('duck_swim', 1.18, 1.02, {
      normalScale: 0.44,
      castShadow: false,
      receiveShadow: false
    });
    swimMesh.visible = false;
    const sh = assets.createContactShadow(0.36);
    dg.add(walkMesh, swimMesh, sh);
    dg.position.set(dx, 0, dz);
    scene.add(dg);
    const setSwimming = (swimming: boolean) => {
      walkMesh.visible = !swimming;
      sh.visible = !swimming;
      swimMesh.visible = swimming;
    };
    herdDucks.push({
      id: idx,
      x: dx,
      z: dz,
      vx: 0,
      vz: 0,
      herded: false,
      facing: idx % 2 === 0 ? 1 : -1,
      group: dg,
      walkMesh,
      swimMesh,
      shadowMesh: sh,
      phase: idx * 1.4,
      setSwimming
    });
  });

  // Serene Wild Pixel-Art Swimming Ducks gliding gracefully on Willow Creek & Starlight Lake!
  const wildDuckSpecs: [number, number, number, number, number][] = [
    [58.5, 29.0, 2.2, 3.0, 0.32],
    [59.0, -7.0, 2.0, 3.4, 0.28],
    [101.0, 65.0, 4.2, 3.2, 0.24],
    [108.0, 74.0, 3.8, 4.0, 0.21],
    [97.5, 76.0, 2.8, 3.5, 0.27]
  ];
  wildDuckSpecs.forEach(([cx, cz, rx, rz, spd], idx) => {
    const wg = new THREE.Group();
    const sp = assets.createBillboardMesh('duck_swim', 1.15, 1.0, {
      normalScale: 0.42,
      castShadow: false,
      receiveShadow: false
    });
    wg.add(sp);
    wg.position.set(cx, 0.05, cz);
    scene.add(wg);
    ambientSwimmers.push({ group: wg, sprite: sp, cx, cz, rx, rz, speed: spd, phase: idx * 1.9 });
  });

  // Puzzle 4 (Puddles): Creek Intake Valve Lever (49.5, 4) feeds water into Willow Creek Mill (45, -8.6)!
  const intakeX = 49.5;
  const intakeZ = 4;
  const lg = new THREE.Group();
  lg.position.set(intakeX, 0, intakeZ);
  const leverSprite = assets.createBillboardMesh('prop_sluice_lever', 1.65, 1.65, { normalScale: 0.65 });
  const shL = assets.createContactShadow(0.62);
  const glowRing = new THREE.Mesh(
    new THREE.RingGeometry(0.55, 0.74, 18),
    new THREE.MeshBasicMaterial({ color: '#ffe078', side: THREE.DoubleSide, transparent: true, opacity: 0.72 })
  );
  glowRing.rotation.x = -Math.PI / 2;
  glowRing.position.y = 0.05;
  lg.add(leverSprite, shL, glowRing);
  scene.add(lg);
  colliders.push({ minX: intakeX - 0.28, maxX: intakeX + 0.28, minZ: intakeZ - 0.26, maxZ: intakeZ + 0.24 });
  puzzleNodes.push({
    id: 'sluice_0',
    kind: 'sluice_lever',
    index: 0,
    label: 'Pull Creek Intake Valve ⚙️',
    x: intakeX,
    z: intakeZ,
    mesh: lg,
    handleMesh: leverSprite,
    glowMesh: glowRing
  });

  // Puzzle 5 (Pippin): Bramble Ridge Companion Pressure-Slab + Root Burrow Teamwork Puzzle!
  const ridgeBrambles = new THREE.Group();
  for (const [bx, bz] of [[-61, -72], [-64, -71], [-67, -72.5], [-60.5, -75.5], [-67.5, -75.5]]) {
    const bm = assets.createBillboardMesh('prop_bramble', 2.2, 1.85, { normalScale: 0.45 });
    bm.position.set(bx, 0, bz);
    ridgeBrambles.add(bm);
  }
  scene.add(ridgeBrambles);

  // Ancient Mossy Pixel-Art Carved Paw Counterweight Slab (-52.5, -67.5) linked visually to Root Burrow (-57, -69)!
  const ridgeSlabPos = { x: -52.5, z: -67.5 };
  const ridgeSlabGroup = new THREE.Group();
  ridgeSlabGroup.position.set(ridgeSlabPos.x, 0, ridgeSlabPos.z);
  const slabSpritePair = assets.getSprite('prop_pressure_slab');
  const slabPlateMat = new THREE.MeshStandardMaterial({
    map: slabSpritePair.map,
    normalMap: slabSpritePair.normalMap,
    normalScale: new THREE.Vector2(0.65, 0.65),
    alphaTest: 0.45,
    transparent: false,
    emissive: '#6ad47c',
    emissiveIntensity: 0.0,
    roughness: 0.88,
    side: THREE.DoubleSide
  });
  const slabPlate = new THREE.Mesh(new THREE.PlaneGeometry(2.38, 2.38), slabPlateMat);
  slabPlate.rotation.x = -Math.PI / 2;
  slabPlate.position.y = 0.085;
  slabPlate.receiveShadow = true;
  const slabGlowRing = new THREE.Mesh(
    new THREE.RingGeometry(1.06, 1.24, 20),
    new THREE.MeshBasicMaterial({ color: '#a5f29c', side: THREE.DoubleSide, transparent: true, opacity: 0.25 })
  );
  slabGlowRing.rotation.x = -Math.PI / 2;
  slabGlowRing.position.y = 0.05;
  ridgeSlabGroup.add(slabPlate, slabGlowRing);
  scene.add(ridgeSlabGroup);

  // Glowing mossy root-latch stepping stones linking the Counterweight Slab -> Root Burrow!
  const conduitMat = new THREE.MeshBasicMaterial({ color: '#6d8a64', transparent: true, opacity: 0.65 });
  const conduitNodes: THREE.Mesh[] = [];
  for (let i = 1; i <= 5; i++) {
    const t = i / 6;
    const cn = new THREE.Mesh(new THREE.CircleGeometry(0.2, 8), conduitMat);
    cn.rotation.x = -Math.PI / 2;
    cn.position.set(
      THREE.MathUtils.lerp(ridgeSlabPos.x, -57, t),
      0.048,
      THREE.MathUtils.lerp(ridgeSlabPos.z, -69, t)
    );
    scene.add(cn);
    conduitNodes.push(cn);
  }
  const setRidgeSlabWeighted = (weighted: boolean) => {
    slabPlate.position.y = THREE.MathUtils.lerp(slabPlate.position.y, weighted ? 0.045 : 0.085, 0.25);
    slabPlateMat.emissiveIntensity = weighted ? 0.52 : 0.0;
    (slabGlowRing.material as THREE.MeshBasicMaterial).opacity = weighted ? 0.85 : 0.24;
    conduitMat.color.set(weighted ? '#9bf296' : '#6d8a64');
    conduitMat.opacity = weighted ? 0.95 : 0.55;
  };

  const ridgeBurrow = new THREE.Group();
  ridgeBurrow.position.set(-57, 0, -69);
  const rbSoil = assets.createBillboardMesh('prop_root_burrow', 2.04, 1.62, { normalScale: 0.58 });
  const rbShadow = assets.createContactShadow(0.84, 0.54);
  const rbGem = createPixelSparkle(0.78, '#fff8d4', 1.24, 2.4);
  ridgeBurrow.add(rbSoil, rbShadow, rbGem);
  scene.add(ridgeBurrow);
  puzzleNodes.push({
    id: 'ridge_burrow',
    kind: 'ridge_burrow',
    index: 0,
    label: 'Dig Root Burrow 🕳️',
    x: -57,
    z: -69,
    mesh: ridgeBurrow,
    glowMesh: rbGem
  });

  // Puzzle 6 (Mochi): 4 Starlight Lake Constellation Lanterns + Glowing Water Star-Beams!
  const lakeLanternSpecs: [number, number, string, string][] = [
    [84, 54, '☽', 'Crescent'],
    [98, 49, '✦', 'Twin Star'],
    [121, 64, '🌿', 'Willow Star'],
    [91, 92, '🌕', 'Full Moon']
  ];
  const constellationBeams: THREE.Mesh[] = [];
  lakeLanternSpecs.forEach(([lx, lz, sym, sname], idx) => {
    const g = placeBillboard('prop_stone_lantern', lx, lz, 1.55, 1.9, 0.65, 0.55);
    const orb = new THREE.Mesh(
      new THREE.SphereGeometry(0.2, 8, 8),
      new THREE.MeshStandardMaterial({ color: '#ffdf88', emissive: '#ffaa38', emissiveIntensity: 3.0 })
    );
    orb.position.set(0, 1.25, 0.14);
    orb.visible = false;
    const symSpr = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: assets.createEmoteCanvasTexture(sym, '#edf2ff'), transparent: true })
    );
    symSpr.scale.set(0.66, 0.66, 1);
    symSpr.position.set(0, 2.25, 0.05);
    const pl = new THREE.PointLight('#ffbd59', 0, 12, 1.4);
    pl.position.set(0, 1.35, 0.25);
    g.add(orb, symSpr, pl);
    colliders.push({ minX: lx - 0.24, maxX: lx + 0.24, minZ: lz - 0.22, maxZ: lz + 0.22 });
    puzzleNodes.push({
      id: `lake_lantern_${idx}`,
      kind: 'lake_lantern',
      index: idx,
      label: `Light ${sym} ${sname} Lantern`,
      x: lx,
      z: lz,
      mesh: g,
      light: pl,
      glowMesh: orb
    });

    // Starlight laser-beam ribbon linking consecutive constellation lanterns across the lake!
    if (idx > 0) {
      const [px, pz] = lakeLanternSpecs[idx - 1];
      const len = Math.hypot(lx - px, lz - pz);
      const beam = new THREE.Mesh(
        new THREE.BoxGeometry(len, 0.09, 0.24),
        new THREE.MeshBasicMaterial({ color: '#ffe58c', transparent: true, opacity: 0.78 })
      );
      beam.position.set((px + lx) * 0.5, 0.52, (pz + lz) * 0.5);
      beam.rotation.y = -Math.atan2(lz - pz, lx - px);
      beam.visible = false;
      beam.userData.hideOnMap = true;
      scene.add(beam);
      constellationBeams.push(beam);
    }
  });

  // Puzzle 7 (Barnaby): 4 Ancient Musical Standing Rune Stones with Carved Symbols + Moss-Pebble Count Clues!
  const runeCoords: [number, number, string, string][] = [
    [97, -64, '🌙', 'Moon'],
    [110, -64, '🌿', 'Leaf'],
    [111, -75, '☀️', 'Sun'],
    [97, -75, '⭐', 'Star']
  ];
  runeCoords.forEach(([rx, rz, sym, sname], idx) => {
    const g = placeBillboard('prop_rune_stone', rx, rz, 1.85, 2.25, 0.72, 0.65);
    const halo = new THREE.Mesh(
      new THREE.RingGeometry(0.65, 0.85, 18),
      new THREE.MeshBasicMaterial({ color: '#ffe07a', side: THREE.DoubleSide, transparent: true, opacity: 0.45 })
    );
    halo.rotation.x = -Math.PI / 2;
    halo.position.y = 0.06;
    const symSpr = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: assets.createEmoteCanvasTexture(sym, '#fff6df'), transparent: true })
    );
    symSpr.scale.set(0.68, 0.68, 1);
    symSpr.position.set(0, 2.55, 0.05);
    // Environmental clue: 1..4 mossy glowing order pebbles ringing the stone base!
    for (let k = 0; k <= idx; k++) {
      const ang = -Math.PI * 0.2 + (k - idx * 0.5) * 0.55;
      const peb = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.13, 0),
        new THREE.MeshStandardMaterial({ color: '#c8d6a8', emissive: '#9dc472', emissiveIntensity: 0.55, roughness: 0.88 })
      );
      peb.position.set(Math.sin(ang) * 0.96, 0.1, Math.cos(ang) * 0.78 + 0.22);
      g.add(peb);
    }
    const pl = new THREE.PointLight('#ffd66b', 0, 10, 1.5);
    pl.position.set(0, 1.3, 0.3);
    g.add(halo, symSpr, pl);
    colliders.push({ minX: rx - 0.28, maxX: rx + 0.28, minZ: rz - 0.26, maxZ: rz + 0.24 });
    puzzleNodes.push({
      id: `rune_${idx}`,
      kind: 'rune_stone',
      index: idx,
      label: `Chime ${sym} ${sname} Stone`,
      x: rx,
      z: rz,
      mesh: g,
      light: pl,
      glowMesh: halo
    });
  });

  // ── 6. FAST-TRAVEL SIGNPOSTS, DOORSTEP MATS, OVERLOOK SPYGLASS & BENCHES ─
  // Warm woven pixel-art coir welcome mats at every enterable building's front door!
  const outdoorDoormatMat = new THREE.MeshStandardMaterial({ map: assets.createDoormatTexture(), roughness: 0.92 });
  for (const b of BUILDING_DEFS) {
    const mat = new THREE.Mesh(new THREE.PlaneGeometry(1.55, 0.88), outdoorDoormatMat);
    mat.rotation.x = -Math.PI / 2;
    mat.position.set(b.doorPos.x, 0.032, b.doorPos.z + 0.2);
    scene.add(mat);
  }

  // Overlook Gazebo Brass Scenic Spyglass (-82, -80.2, elevated on y=0.48 gazebo deck!)
  const spyglassPos = { x: -82, z: -80.2 };
  const spyGroup = new THREE.Group();
  spyGroup.position.set(spyglassPos.x, 0.48, spyglassPos.z);
  spyGroup.add(
    assets.createBillboardMesh('prop_brass_spyglass', 1.55, 1.62, { normalScale: 0.58 }),
    assets.createContactShadow(0.45, 0.32)
  );
  scene.add(spyGroup);

  // Toby's Tailor Cart Bandana Wardrobe Bench (16.4, 11.4)
  const tailorWardrobePos = { x: 16.4, z: 11.4 };

  // Phase 1-4 Physical World Stations (ZERO extra PointLights — shader invariant preserved!)
  const yardGridPostPos = { x: -42.6, z: -6.0 };
  const shippingBinPos = { x: -45.8, z: -5.4 };
  const restorationHallPos = { x: -4.8, z: -5.8 };
  const pineHollowsPos = { x: -66.5, z: -56.0 };
  const starlightEndlessPos = { x: 100.0, z: -54.0 };
  const sunbeamFerryPos = { x: 92.8, z: 62.6 };
  const skimmingSpots: { id: string; x: number; z: number; zone: 'creek' | 'lake'; label: string }[] = [
    { id: 'skim_creek_pier', x: 54.4, z: 26.0, zone: 'creek', label: 'Skim Willow Creek 🎣' },
    { id: 'skim_lake_dock', x: 87.6, z: 68.4, zone: 'lake', label: 'Skim Starlight Lake 🎣' }
  ];

  // Visual markers for Sanctuary Yard Easel, Shipping Bin, Valley Projects Pavilion, Trailheads, Ferry & Skimming Ripples!
  const yardMarker = placeBillboard('prop_signpost', yardGridPostPos.x, yardGridPostPos.z, 1.35, 1.6, 0.55, 0.42);
  const yardBadge = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: assets.createEmoteCanvasTexture('🏡', '#fff7e0'), transparent: true })
  );
  yardBadge.scale.set(0.68, 0.68, 1);
  yardBadge.position.set(0, 1.85, 0.05);
  yardMarker.add(yardBadge);
  colliders.push({ minX: yardGridPostPos.x - 0.18, maxX: yardGridPostPos.x + 0.18, minZ: yardGridPostPos.z - 0.18, maxZ: yardGridPostPos.z + 0.18 });

  // Classic Stardew Pixel-Art Wooden Shipping Bin beside Sanctuary Cottage porch!
  const makeShippingBinTexture = (): THREE.CanvasTexture => {
    const c = document.createElement('canvas');
    c.width = 32;
    c.height = 32;
    const ctx = c.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    // Soft ground shadow rim
    ctx.fillStyle = 'rgba(42,24,12,0.34)';
    ctx.fillRect(3, 27, 26, 4);
    // Dark wooden outline
    ctx.fillStyle = '#3b2111';
    ctx.fillRect(4, 12, 24, 16);
    ctx.fillRect(3, 7, 26, 7);
    // Hinged beveled lid (warm cedar top + darker front lip)
    ctx.fillStyle = '#c98646';
    ctx.fillRect(4, 8, 24, 3);
    ctx.fillStyle = '#df9e58';
    ctx.fillRect(5, 8, 22, 1);
    ctx.fillStyle = '#8b4e23';
    ctx.fillRect(4, 11, 24, 2);
    // Horizontal plank body with warm shading
    ctx.fillStyle = '#b47036';
    ctx.fillRect(5, 14, 22, 13);
    ctx.fillStyle = '#995826';
    ctx.fillRect(5, 17, 22, 1);
    ctx.fillRect(5, 21, 22, 1);
    ctx.fillRect(5, 25, 22, 2);
    // Plank highlight slivers
    ctx.fillStyle = '#ce8b4b';
    ctx.fillRect(6, 15, 20, 1);
    ctx.fillRect(6, 19, 20, 1);
    ctx.fillRect(6, 23, 20, 1);
    // Iron vertical straps & rivets
    ctx.fillStyle = '#504b4a';
    ctx.fillRect(7, 8, 2, 19);
    ctx.fillRect(23, 8, 2, 19);
    ctx.fillStyle = '#8d8784';
    ctx.fillRect(7, 9, 1, 2);
    ctx.fillRect(23, 9, 1, 2);
    ctx.fillRect(7, 15, 1, 1);
    ctx.fillRect(23, 15, 1, 1);
    ctx.fillRect(7, 24, 1, 1);
    ctx.fillRect(23, 24, 1, 1);
    // Brass latch + cozy golden paw badge in center
    ctx.fillStyle = '#f2c14e';
    ctx.fillRect(14, 12, 4, 3);
    ctx.fillStyle = '#a6741e';
    ctx.fillRect(15, 13, 2, 1);
    ctx.fillStyle = '#f7d97e';
    ctx.fillRect(14, 19, 4, 3);
    ctx.fillRect(13, 17, 1, 2);
    ctx.fillRect(15, 16, 2, 2);
    ctx.fillRect(18, 17, 1, 2);
    const tex = new THREE.CanvasTexture(c);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  };
  const binGroup = new THREE.Group();
  binGroup.position.set(shippingBinPos.x, 0, shippingBinPos.z);
  const binTex = makeShippingBinTexture();
  const binGeo = new THREE.PlaneGeometry(1.52, 1.52);
  binGeo.translate(0, 0.72, 0);
  const binMat = new THREE.MeshStandardMaterial({
    map: binTex,
    transparent: true,
    alphaTest: 0.4,
    roughness: 0.88,
    metalness: 0.04,
    side: THREE.DoubleSide
  });
  const binMesh = new THREE.Mesh(binGeo, binMat);
  binMesh.rotation.x = -0.18;
  binMesh.castShadow = true;
  binMesh.receiveShadow = true;
  const binBadge = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: assets.createEmoteCanvasTexture('📦', '#fff7e0'), transparent: true })
  );
  binBadge.scale.set(0.62, 0.62, 1);
  binBadge.position.set(0, 1.54, 0.04);
  binGroup.add(binMesh, binBadge, assets.createContactShadow(0.66, 0.44));
  scene.add(binGroup);
  colliders.push({ minX: shippingBinPos.x - 0.56, maxX: shippingBinPos.x + 0.56, minZ: shippingBinPos.z - 0.36, maxZ: shippingBinPos.z + 0.36 });

  // Valley Projects Pavilion (west plaza clearing, distinct green banner badge!)
  const restMarker = placeBillboard('prop_notice_board', restorationHallPos.x, restorationHallPos.z, 2.05, 2.05, 0.55, 0.65);
  const restBadge = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: assets.createEmoteCanvasTexture('🌿', '#e7f8cf'), transparent: true })
  );
  restBadge.scale.set(0.76, 0.76, 1);
  restBadge.position.set(0, 2.25, 0.08);
  restMarker.add(restBadge);
  colliders.push({ minX: restorationHallPos.x - 0.65, maxX: restorationHallPos.x + 0.65, minZ: restorationHallPos.z - 0.25, maxZ: restorationHallPos.z + 0.25 });

  // Pine Hollows Trailhead Marker
  const pineMarker = placeBillboard('prop_signpost', pineHollowsPos.x, pineHollowsPos.z, 1.6, 1.9, 0.6, 0.48);
  const pineBadge = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: assets.createEmoteCanvasTexture('🧭', '#fff7e0'), transparent: true })
  );
  pineBadge.scale.set(0.74, 0.74, 1);
  pineBadge.position.set(0, 2.1, 0.06);
  pineMarker.add(pineBadge);
  colliders.push({ minX: pineHollowsPos.x - 0.2, maxX: pineHollowsPos.x + 0.2, minZ: pineHollowsPos.z - 0.2, maxZ: pineHollowsPos.z + 0.2 });

  // Visible Starlight Endless Trail Pedestal (previously invisible grass!)
  const starMarker = placeBillboard('prop_spice_pedestal', starlightEndlessPos.x, starlightEndlessPos.z, 1.6, 1.9, 0.6, 0.52);
  const starBadge = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: assets.createEmoteCanvasTexture('🌌', '#e5e0ff'), transparent: true })
  );
  starBadge.scale.set(0.78, 0.78, 1);
  starBadge.position.set(0, 2.15, 0.06);
  starMarker.add(starBadge);
  colliders.push({ minX: starlightEndlessPos.x - 0.28, maxX: starlightEndlessPos.x + 0.28, minZ: starlightEndlessPos.z - 0.25, maxZ: starlightEndlessPos.z + 0.25 });

  // Visible Pixel-Art Brass Ferry Bell Post at Starlight Boathouse Dock tip!
  const ferryGroup = new THREE.Group();
  ferryGroup.position.set(sunbeamFerryPos.x, 0.31, sunbeamFerryPos.z);
  const ferryPost = assets.createBillboardMesh('prop_porch_bell', 1.45, 1.85, { normalScale: 0.55 });
  const ferryBell = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: assets.createEmoteCanvasTexture('⛵', '#fff5d4'), transparent: true })
  );
  ferryBell.scale.set(0.74, 0.74, 1);
  ferryBell.position.set(0, 2.02, 0.04);
  ferryGroup.add(ferryPost, ferryBell);
  scene.add(ferryGroup);

  // Shimmering Water Ripple Rings at BOTH Creek & Lake Skimming Spots!
  const skimRippleMeshes: { mesh: THREE.Mesh; phase: number }[] = [];
  for (const [idx, sk] of skimmingSpots.entries()) {
    const rx = sk.zone === 'creek' ? sk.x + 1.9 : sk.x + 1.8;
    const rz = sk.zone === 'creek' ? sk.z : sk.z + 1.2;
    const rMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.45, 0.66, 20),
      new THREE.MeshBasicMaterial({ color: '#e2f7ff', side: THREE.DoubleSide, transparent: true, opacity: 0.78 })
    );
    rMesh.rotation.x = -Math.PI / 2;
    rMesh.position.set(rx, 0.08, rz);
    scene.add(rMesh);
    skimRippleMeshes.push({ mesh: rMesh, phase: idx * 2.1 });
  }

  // Seasonal Festival Square Decorations (toggled cleanly on Festival Calendar days!)
  const festivalDecorGroup = new THREE.Group();
  const festColors = [0xff8a7a, 0xffd24c, 0x7fd482, 0x8bc9ff];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const fx = 1.0 + Math.cos(a) * 5.2;
    const fz = 2.0 + Math.sin(a) * 4.4;
    const post = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.1, 2.2, 6),
      new THREE.MeshStandardMaterial({ color: '#8a522a', roughness: 0.9 })
    );
    post.position.set(fx, 1.1, fz);
    const pennant = new THREE.Mesh(
      new THREE.ConeGeometry(0.28, 0.52, 4),
      new THREE.MeshStandardMaterial({ color: festColors[i % festColors.length], roughness: 0.75 })
    );
    pennant.position.set(fx, 2.32, fz);
    festivalDecorGroup.add(post, pennant);
  }
  festivalDecorGroup.visible = false;
  scene.add(festivalDecorGroup);
  const setFestivalActive = (active: boolean) => {
    festivalDecorGroup.visible = active;
  };

  for (const sp of SIGNPOSTS) {
    placeBillboard('prop_signpost', sp.pos.x, sp.pos.z, 1.65, 1.95, 0.65, 0.55);
    colliders.push({ minX: sp.pos.x - 0.2, maxX: sp.pos.x + 0.2, minZ: sp.pos.z - 0.18, maxZ: sp.pos.z + 0.18 });
  }

  const benchDefs: BenchSpot[] = [
    { id: 'bench_sanctuary', label: 'Sanctuary Bench', x: -48.2, z: 2.2, sitX: -48.38, sitZ: 2.28 },
    { id: 'bench_village', label: 'Square Bench', x: -7, z: 5, sitX: -7.18, sitZ: 5.08 },
    { id: 'bench_mill', label: 'Windmill Bench', x: -16, z: 57, sitX: -16.18, sitZ: 57.08 },
    { id: 'bench_creek', label: 'Creek Bench', x: 44, z: 16, sitX: 43.82, sitZ: 16.08 },
    { id: 'bench_lake', label: 'Starlight Bench', x: 84, z: 76, sitX: 83.82, sitZ: 76.08 }
  ];
  for (const b of benchDefs) {
    const bg = new THREE.Group();
    bg.position.set(b.x, 0, b.z);
    // Exact 128:88 aspect ratio (2.56 x 1.76) for crisp straight-on 3/4 oblique wooden park bench!
    const bm = assets.createBillboardMesh('prop_bench', 2.56, 1.76, { normalScale: 0.65 });
    const bs = assets.createContactShadow(1.18, 0.52);
    bg.add(bm, bs);
    scene.add(bg);
    // Collider covers bench body & backrest; standUpFromBench steps cleanly forward to b.z + 1.05!
    colliders.push({ minX: b.x - 1.12, maxX: b.x + 1.12, minZ: b.z - 0.42, maxZ: b.z + 0.16 });
    benches.push(b);
  }

  // ── 7. SEASON-SHIFTING PASTORAL TREES, COZY VILLAGE DRESSING & WILDFLOWERS ─
  const seededRand = (seed: number) => {
    const s = Math.sin(seed * 12.9898) * 43758.5453;
    return s - Math.floor(s);
  };

  type TreeKind = 'sakura' | 'apple' | 'oak' | 'willow' | 'pine';
  interface SeasonalTreeRef {
    kind: TreeKind;
    mesh: THREE.Mesh;
    mat: THREE.MeshStandardMaterial;
  }
  const seasonalTrees: SeasonalTreeRef[] = [];
  const treeSpriteCache = {
    sakura: assets.getSprite('tree_sakura'),
    apple: assets.getSprite('tree_apple_blossom'),
    oak: assets.getSprite('tree_oak'),
    autumn: assets.getSprite('tree_autumn'),
    willow: assets.getSprite('tree_willow'),
    pine: assets.getSprite('tree_pine'),
    winterPine: assets.getSprite('tree_winter_pine')
  };

  // Curated scenic groves across all 7 biomes — cherry blossoms, apple trees, oaks, willows & evergreens!
  const groves: { kind: TreeKind; x: number; z: number; sz: number }[] = [
    // Sanctuary Hollow (Cherry Blossoms & Oaks!)
    { kind: 'sakura', x: -55, z: -13, sz: 5.0 }, { kind: 'sakura', x: -35, z: -13, sz: 4.8 },
    { kind: 'apple', x: -54, z: 8, sz: 4.7 }, { kind: 'oak', x: -30, z: 14, sz: 4.6 },
    { kind: 'oak', x: -58, z: -2, sz: 4.9 }, { kind: 'sakura', x: -42, z: 16, sz: 4.6 },
    // Cloverbrook Square framing (Romantic pink sakura & blooming orchard trees!)
    { kind: 'sakura', x: -19, z: -12, sz: 5.0 }, { kind: 'sakura', x: 21, z: -12, sz: 5.0 },
    { kind: 'apple', x: 23, z: 12, sz: 4.8 }, { kind: 'sakura', x: -18, z: 13, sz: 4.8 },
    { kind: 'apple', x: -16, z: -2, sz: 4.5 }, { kind: 'sakura', x: 20, z: -1, sz: 4.7 },
    // Bramble Ridge pines & deciduous maples (NW)
    { kind: 'pine', x: -44, z: -36, sz: 5.2 }, { kind: 'pine', x: -60, z: -40, sz: 5.4 },
    { kind: 'pine', x: -72, z: -56, sz: 5.5 }, { kind: 'sakura', x: -46, z: -64, sz: 5.0 },
    { kind: 'pine', x: -90, z: -66, sz: 5.8 }, { kind: 'pine', x: -92, z: -86, sz: 5.6 },
    { kind: 'oak', x: -74, z: -90, sz: 5.2 }, { kind: 'pine', x: -56, z: -88, sz: 5.4 },
    // Sunlit Apple Orchard & Windmill (South — bursting with glossy blooming apple trees!)
    { kind: 'apple', x: 14, z: 48, sz: 4.7 }, { kind: 'apple', x: 24, z: 48, sz: 4.7 },
    { kind: 'apple', x: 34, z: 48, sz: 4.7 }, { kind: 'apple', x: 10, z: 72, sz: 4.8 },
    { kind: 'apple', x: 38, z: 72, sz: 4.8 }, { kind: 'sakura', x: -36, z: 54, sz: 5.0 },
    { kind: 'apple', x: -38, z: 78, sz: 5.0 }, { kind: 'oak', x: -6, z: 84, sz: 4.8 },
    // Willow Creek weeping willows (East river)
    { kind: 'willow', x: 48, z: -2, sz: 5.2 }, { kind: 'willow', x: 48, z: 14, sz: 5.0 },
    { kind: 'willow', x: 67, z: 6, sz: 5.4 }, { kind: 'willow', x: 67, z: 24, sz: 5.2 },
    { kind: 'willow', x: 46, z: 36, sz: 5.1 }, { kind: 'willow', x: 67, z: -12, sz: 5.3 },
    // Whispering Pine Woods & Ancient Ruins (NE)
    { kind: 'pine', x: 72, z: -48, sz: 5.8 }, { kind: 'pine', x: 82, z: -66, sz: 6.0 },
    { kind: 'oak', x: 84, z: -82, sz: 5.4 }, { kind: 'pine', x: 104, z: -90, sz: 6.0 },
    { kind: 'pine', x: 122, z: -74, sz: 5.8 }, { kind: 'oak', x: 120, z: -56, sz: 5.4 },
    { kind: 'pine', x: 114, z: -36, sz: 5.6 }, { kind: 'pine', x: 90, z: -24, sz: 5.5 },
    // Starlight Lake willows & blossoms (SE)
    { kind: 'willow', x: 82, z: 46, sz: 5.2 }, { kind: 'willow', x: 112, z: 46, sz: 5.4 },
    { kind: 'willow', x: 122, z: 76, sz: 5.6 }, { kind: 'sakura', x: 108, z: 96, sz: 5.4 },
    { kind: 'sakura', x: 80, z: 92, sz: 5.0 }, { kind: 'pine', x: 124, z: 54, sz: 5.5 }
  ];
  for (const g of groves) {
    const initialSprite =
      g.kind === 'sakura'
        ? 'tree_sakura'
        : g.kind === 'apple'
          ? 'tree_apple_blossom'
          : g.kind === 'willow'
            ? 'tree_willow'
            : g.kind === 'pine'
              ? 'tree_pine'
              : 'tree_oak';
    const grp = placeBillboard(initialSprite, g.x, g.z, g.sz, g.sz, 0.34, g.sz * 0.33);
    const mesh = grp.children[0] as THREE.Mesh;
    seasonalTrees.push({ kind: g.kind, mesh, mat: mesh.material as THREE.MeshStandardMaterial });
  }

  // ── COZY PASTORAL VILLAGE & SANCTUARY DRESSING (ZERO DOOR/TRAIL BLOCKING!) ─
  // 1) Adorable Wooden Doghouse in Sanctuary Hollow (-39.6, -4.4)
  placeBillboard('prop_doghouse', -39.6, -4.4, 2.05, 1.95, 0.45, 0.85);
  colliders.push({ minX: -40.45, maxX: -38.75, minZ: -5.1, maxZ: -3.95 });

  // 2) Mossy Stone Wishing Well in Cloverbrook Square west flank (-14.4, 4.6)
  placeBillboard('prop_wishing_well', -14.4, 4.6, 2.55, 2.75, 0.45, 1.05);
  colliders.push({ minX: -15.35, maxX: -13.45, minZ: 3.75, maxZ: 5.3 });

  // 3) Walk-through Rose-Draped Garden Archways framing the Village & Orchard paths (ZERO center block!)
  placeBillboard('prop_rose_arch', -25.8, -0.5, 3.6, 3.6, 0.36, 1.15);
  placeBillboard('prop_rose_arch', 1.0, 19.2, 3.6, 3.6, 0.36, 1.15);

  // 4) Honey-Oak Flower Planter Boxes flanking cottage walls & plaza corners (rest gracefully in Winter!)
  const flowerBoxMeshes: THREE.Object3D[] = [];
  const flowerBoxes: [number, number][] = [
    [-49.5, -9.2], [-42.5, -9.2],
    [-12.6, -11.4], [-3.8, -11.4],
    [5.8, -11.4], [14.2, -11.4],
    [-4.2, -7.8], [6.0, -7.8],
    [-11.8, 10.6], [8.6, 11.4]
  ];
  for (const [bx, bz] of flowerBoxes) {
    flowerBoxMeshes.push(placeBillboard('prop_flower_box', bx, bz, 1.65, 1.45, 0.38, 0.65));
    staticDistractionSpots.push({ id: `spot_fbox_${bx}_${bz}`, x: bx, z: bz, kind: 'flower', emote: '🌼' });
  }

  // 5) Rose-Draped Picket Fences framing Sanctuary & Village gardens (strictly outside paths!)
  const fences: [number, number][] = [
    [-53.6, -9.4], [-37.6, -9.4], [-51.8, 8.8], [-48.2, 8.8],
    [-15.6, -11.4], [16.8, -11.4], [-14.2, 11.4], [-10.8, 11.4]
  ];
  for (const [fx, fz] of fences) {
    placeBillboard('prop_picket_fence', fx, fz, 2.6, 1.7, 0.38, 0.85);
  }

  // 6) Giant Sunny Sunflowers (brightest Spring/Summer/Fall) & Autumn Pumpkins/Hay (brightest Fall)
  const sunflowerMeshes: THREE.Object3D[] = [];
  const sunflowerSpots: [number, number][] = [
    [-52.6, -6.2], [-38.4, -2.0], [-14.2, -9.8], [16.2, -9.8],
    [-16.2, 8.4], [18.8, 8.2], [-19.5, 59.5], [17.5, 53.5]
  ];
  for (const [sx, sz] of sunflowerSpots) {
    sunflowerMeshes.push(placeBillboard('prop_sunflowers', sx, sz, 1.95, 2.25, 0.32, 0.6));
    staticDistractionSpots.push({ id: `spot_sunf_${sx}_${sz}`, x: sx, z: sz, kind: 'sunflower', emote: '🌻' });
  }

  const harvestMeshes: THREE.Object3D[] = [];
  const harvestSpots: [number, number][] = [
    [-4.0, -10.5], [17.2, 11.2], [-49.8, -6.4], [-13.5, 7.6], [19.5, 56.0], [-21.5, 65.5]
  ];
  for (const [hx, hz] of harvestSpots) {
    harvestMeshes.push(placeBillboard('prop_harvest_pumpkins', hx, hz, 2.05, 1.75, 0.36, 0.78));
  }

  // 7) Lush Wildflower & Toadstool Meadow Clusters (rich pink tulips, buttercups, lavender & mushrooms!)
  const meadowFlowerMeshes: THREE.Object3D[] = [];
  for (let i = 0; i < 64; i++) {
    const fx = -88 + seededRand(i * 3.1) * 204;
    const fz = -84 + seededRand(i * 7.7) * 172;
    if (sampleValleyRimDist(fx, fz) > -2.5) continue;
    if (sampleBeachSandWeight(fx, fz) > 0.25) continue;
    if (sampleWaterDepth(fx, fz) > 0.01) continue;
    if (sampleCobbleWeight(fx, fz) > 0.10) continue;
    if (sampleDirtWeight(fx, fz) > 0.24) continue;
    const sprite = i % 2 === 0 ? 'prop_wildflower_patch' : 'flowers_meadow';
    const sc = sprite === 'prop_wildflower_patch' ? 1.65 : 1.48;
    meadowFlowerMeshes.push(placeBillboard(sprite, fx, fz, sc, sc * 0.88, 0.28, 0.45));
    staticDistractionSpots.push({ id: `spot_wildf_${i}`, x: fx, z: fz, kind: 'flower', emote: '🌼' });
  }

  // Natural Riverbank Cattail Reeds & Floating Lotus Lily Pads along curved banks!
  const placeLilyPad = (x: number, z: number, scale = 1.65, phase = 0) => {
    const m = assets.createBillboardMesh('prop_lilypads', scale * 1.25, scale * 0.96, {
      normalScale: 0.28,
      castShadow: false,
      receiveShadow: false
    });
    m.position.set(x, 0.05, z);
    m.rotation.x = -0.34; // Tilt gently toward water plane while keeping lotus blossoms crisp!
    if (Math.sin(x * 3.1 + z) > 0) m.scale.x = -1;
    scene.add(m);
    floatingLilyPads.push({ mesh: m, baseY: 0.05, phase });
  };

  // Willow Creek curving bank reeds (skip Bridge z~-24, Island/Sluice z~14.5, Pier z~26, Ford z~44)
  for (let rz = -74; rz <= 82; rz += 6.2) {
    const nearBridge = Math.abs(rz + 24) < 5.5;
    const nearMill = Math.abs(rz + 12) < 4.5;
    const nearFord = Math.abs(rz - 44) < 4.5;
    const nearPier = Math.abs(rz - 26) < 4.5;
    const nearSluice = Math.abs(rz - 14.5) < 4.5;
    const cx = getCreekCenterX(rz);
    const hw = getCreekHalfWidth(rz);
    if (!nearBridge && !nearMill && !nearFord && !nearPier && !nearSluice && seededRand(rz * 1.7) > 0.22) {
      const sz = 1.45 + seededRand(rz * 3.1) * 0.55;
      const g = placeBillboard('prop_reeds', cx - hw + 0.25, rz, sz * 0.92, sz, 0.34, 0.42);
      if (seededRand(rz * 2.3) > 0.5) g.scale.x = -1;
    }
    if (!nearBridge && !nearFord && seededRand(rz * 4.3) > 0.25) {
      const sz = 1.45 + seededRand(rz * 5.9) * 0.55;
      const g = placeBillboard('prop_reeds', cx + hw - 0.25, rz + 2.4, sz * 0.92, sz, 0.34, 0.42);
      if (seededRand(rz * 6.7) > 0.5) g.scale.x = -1;
    }
  }
  // Cattail reeds around Puddles's Reed Island, Orchard Duck Pond & Starlight Lake cove
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.4;
    if (Math.cos(a) < -0.55) continue; // Keep west sluice-stone landing open!
    placeBillboard('prop_reeds', 59.2 + Math.cos(a) * 3.85, 14.5 + Math.sin(a) * 4.05, 1.42, 1.56, 0.34, 0.38);
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.25;
    placeBillboard('prop_reeds', 24 + Math.cos(a) * 5.25, 72 + Math.sin(a) * 4.85, 1.45, 1.6, 0.34, 0.4);
  }
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + 0.15;
    // Leave western boathouse & dock entry open!
    if (Math.cos(a) < -0.6 && Math.sin(a) > -0.6 && Math.sin(a) < 0.1) continue;
    const coveMod = 1 + Math.sin(a * 3.0 + 0.6) * 0.12 + Math.cos(a * 2.0) * 0.08;
    const rx = 103.5 + Math.cos(a) * 14.3 * coveMod;
    const rz = 70.0 + Math.sin(a) * 16.8 * coveMod;
    const sz = 1.55 + seededRand(i * 9.3) * 0.55;
    placeBillboard('prop_reeds', rx, rz, sz * 0.92, sz, 0.34, 0.42);
  }

  // Floating lotus lily pads on Orchard Pond, Starlight Lake & Willow Creek!
  const lilyCoords: [number, number, number][] = [
    [21.6, 70.4, 1.45],
    [26.2, 73.6, 1.55],
    [24.4, 69.2, 1.25],
    [57.2, 34.5, 1.5],
    [60.8, 22.0, 1.4],
    [57.5, -14.0, 1.55],
    [61.2, 2.5, 1.45],
    [96.5, 62.5, 1.85],
    [106.0, 59.5, 1.75],
    [111.5, 69.0, 1.9],
    [104.5, 78.5, 1.8],
    [95.0, 79.0, 1.65],
    [108.5, 81.5, 1.6]
  ];
  lilyCoords.forEach(([lx, lz, sc], idx) => placeLilyPad(lx, lz, sc, idx * 1.1));

  // ── 8. SANCTUARY YARD PROPS (ALL CRISP PIXEL-ART SPRITES!) ───────────────
  for (const prop of YARD_PROPS) {
    const g = new THREE.Group();
    g.position.set(prop.pos.x, 0, prop.pos.z);
    if (prop.id === 'sunbeam_blanket') {
      g.add(assets.createBillboardMesh('prop_dogbed', 1.95, 1.7, { normalScale: 0.62 }), assets.createContactShadow(0.78));
    } else if (prop.id === 'splash_tub') {
      g.add(assets.createBillboardMesh('prop_splash_tub', 1.9, 1.9, { normalScale: 0.62 }), assets.createContactShadow(0.76));
    } else if (prop.id === 'woven_basket') {
      g.add(assets.createBillboardMesh('prop_toy_basket', 1.68, 1.58, { normalScale: 0.6 }), assets.createContactShadow(0.68));
    } else if (prop.id === 'treat_table') {
      g.add(assets.createBillboardMesh('prop_treat_table', 2.2, 1.78, { normalScale: 0.62 }), assets.createContactShadow(0.92));
    } else if (prop.id === 'lantern_arch') {
      const post = assets.createBillboardMesh('prop_lantern_post', 1.95, 2.6, { normalScale: 0.62 });
      // Keep PointLight directly on scene (always visible, gated via intensity=0) to avoid shader recompile on placement!
      const l = new THREE.PointLight('#ffbd63', 0, 12, 1.4);
      l.position.set(prop.pos.x + 0.36, 1.6, prop.pos.z + 0.22);
      scene.add(l);
      registerLanternLight(l, () => yardLanternActive);
      g.add(post, assets.createContactShadow(0.55));
    }
    g.visible = false;
    scene.add(g);
    yardPropMeshes.set(prop.id, g);
  }

  // ── 9. FORAGE NODES & RELIC SPOTS ACROSS ALL 7 BIOMES ────────────────────
  const forageSpecs: { id: string; ingredient: IngredientId; x: number; z: number; requiresBridge?: boolean }[] = [
    { id: 'f_berry_1', ingredient: 'blackberries', x: 34, z: -4 },
    { id: 'f_berry_2', ingredient: 'blackberries', x: -58, z: -56 },
    { id: 'f_berry_3', ingredient: 'blackberries', x: 84, z: -38, requiresBridge: true },
    { id: 'f_oats_1', ingredient: 'golden_oats', x: -28, z: 10 },
    { id: 'f_oats_2', ingredient: 'golden_oats', x: -12, z: 54 },
    { id: 'f_clover_1', ingredient: 'honey_clover', x: -34, z: -8 },
    { id: 'f_clover_2', ingredient: 'honey_clover', x: 74, z: 56 },
    { id: 'f_clover_3', ingredient: 'honey_clover', x: 96, z: -48, requiresBridge: true },
    { id: 'f_apple_1', ingredient: 'sweet_apples', x: 18, z: 54 },
    { id: 'f_apple_2', ingredient: 'sweet_apples', x: 30, z: 62 },
    { id: 'f_pumpkin_1', ingredient: 'autumn_pumpkin', x: -54.2, z: -5.2 },
    { id: 'f_pumpkin_2', ingredient: 'autumn_pumpkin', x: -28, z: 74 },
    { id: 'f_sprats_1', ingredient: 'creek_minnows', x: 48.4, z: 26.1 },
    { id: 'f_sprats_2', ingredient: 'creek_minnows', x: 87.5, z: 65.5 },
    { id: 'f_season_1', ingredient: 'spring_clover_shoot', x: -35, z: 14 },
    { id: 'f_season_2', ingredient: 'spring_clover_shoot', x: 16, z: 38 }
  ];

  const seasonalSpecialtyMap: Record<SeasonType, IngredientId> = {
    spring: 'spring_clover_shoot',
    summer: 'summer_sunberry',
    fall: 'autumn_pumpkin',
    winter: 'winter_pine_nut'
  };

  const respawnSeasonalForage = (season: SeasonType, conservatoryUnlocked: boolean) => {
    const specIng = seasonalSpecialtyMap[season];
    for (const fn of forageNodes) {
      if (fn.id === 'f_season_1' || fn.id === 'f_season_2') {
        fn.ingredient = specIng;
      }
      const inSeason =
        conservatoryUnlocked ||
        fn.ingredient === 'creek_minnows' ||
        fn.ingredient === 'golden_oats' ||
        fn.ingredient === specIng ||
        (season === 'spring' && (fn.ingredient === 'honey_clover' || fn.ingredient === 'blackberries')) ||
        (season === 'summer' && (fn.ingredient === 'blackberries' || fn.ingredient === 'sweet_apples')) ||
        (season === 'fall' && (fn.ingredient === 'sweet_apples' || fn.ingredient === 'autumn_pumpkin' || fn.ingredient === 'blackberries')) ||
        (season === 'winter' && fn.ingredient === 'honey_clover');
      fn.collected = !inSeason;
      fn.mesh.visible = inSeason;
      fn.sparkle.visible = inSeason;
      fn.mesh.scale.set(1, 1, 1);
    }
  };

  for (const fs of forageSpecs) {
    const g = new THREE.Group();
    g.position.set(fs.x, 0, fs.z);
    if (fs.ingredient === 'blackberries') {
      g.add(assets.createBillboardMesh('bush_berry', 1.65, 1.45, { normalScale: 0.42 }), assets.createContactShadow(0.65));
    } else if (fs.ingredient === 'honey_clover') {
      g.add(assets.createBillboardMesh('flowers_meadow', 1.38, 1.18, { normalScale: 0.35 }), assets.createContactShadow(0.48));
    } else if (fs.ingredient === 'autumn_pumpkin') {
      g.add(assets.createBillboardMesh('prop_pumpkins', 1.62, 1.38, { normalScale: 0.52 }), assets.createContactShadow(0.66));
    } else if (fs.ingredient === 'creek_minnows') {
      g.add(assets.createBillboardMesh('prop_fish_bucket', 1.18, 1.32, { normalScale: 0.55 }), assets.createContactShadow(0.46));
    } else if (fs.ingredient === 'sweet_apples') {
      g.add(assets.createBillboardMesh('prop_apple_basket', 1.32, 1.32, { normalScale: 0.55 }), assets.createContactShadow(0.52));
    } else {
      g.add(assets.createBillboardMesh('prop_oats', 1.5, 1.5, { normalScale: 0.4 }), assets.createContactShadow(0.56));
    }

    const sparkle = createPixelSparkle(0.54, '#fff7cc', 1.14, fs.x * 0.37);
    g.add(sparkle);
    scene.add(g);
    forageNodes.push({ id: fs.id, ingredient: fs.ingredient, x: fs.x, z: fs.z, collected: false, requiresBridge: fs.requiresBridge, mesh: g, sparkle });
  }

  // ── 9B. ORGANIC ANTI-TILED TERRAIN, CURVED WATER, OCEAN BAY & 3D CLIFF RIM ─
  // Exclude cottages, landmarks, piers, bridges, sluice plinths, signposts, forage & yard props so grass never clips!
  const grassExclusions: BoxCollider[] = [
    ...colliders,
    // Overlook Gazebo octagon floor & wooden front stairs (zero grass poking through wood!)
    { minX: -85.4, maxX: -78.6, minZ: -83.4, maxZ: -76.0 },
    // Wooden piers, bridges & docks
    { minX: 47.0, maxX: 56.6, minZ: 23.8, maxZ: 28.2 }, // Old Sal's Cedar Pier
    { minX: 87.2, maxX: 94.5, minZ: 59.8, maxZ: 64.2 }, // Starlight Boathouse Dock
    { minX: 49.0, maxX: 68.0, minZ: -26.5, maxZ: -21.5 }, // Covered Bridge deck & approaches
    // Puzzle nodes (sluice levers, lanterns, rune stones, pin/burrow mounds)
    ...puzzleNodes.map((pn) => ({ minX: pn.x - 1.15, maxX: pn.x + 1.15, minZ: pn.z - 1.0, maxZ: pn.z + 1.0 })),
    // Sanctuary yard prop pads
    ...YARD_PROPS.map((yp) => ({ minX: yp.pos.x - 1.2, maxX: yp.pos.x + 1.2, minZ: yp.pos.z - 1.0, maxZ: yp.pos.z + 1.0 })),
    // Signposts, forage spots & pixel-art dig mounds
    ...SIGNPOSTS.map((sp) => ({ minX: sp.pos.x - 1.0, maxX: sp.pos.x + 1.0, minZ: sp.pos.z - 0.9, maxZ: sp.pos.z + 0.9 })),
    ...forageNodes.map((fn) => ({ minX: fn.x - 0.95, maxX: fn.x + 0.95, minZ: fn.z - 0.85, maxZ: fn.z + 0.85 })),
    ...RELIC_DEFS.filter((r) => r.method === 'digger').map((r) => ({
      minX: r.pos.x - 0.88,
      maxX: r.pos.x + 0.88,
      minZ: r.pos.z - 0.65,
      maxZ: r.pos.z + 0.65
    }))
  ];
  const terrainWater = createOrganicTerrainAndWater(scene, grassExclusions);
  const valleyBoundaries = buildNaturalValleyBoundaries(scene);

  for (const relic of RELIC_DEFS) {
    const g = new THREE.Group();
    g.userData.hideOnMap = true;
    g.position.set(relic.pos.x, 0, relic.pos.z);
    const isDig = relic.method === 'digger';
    if (isDig) {
      const mound = assets.createBillboardMesh('prop_dig_mound', 1.62, 1.08, { normalScale: 0.56 });
      const sh = assets.createContactShadow(0.66, 0.44);
      g.add(mound, sh);
    }
    const ringColor = relic.method === 'splasher' ? '#8ce8ff' : relic.method === 'herder' ? '#ff9f6e' : '#ffe078';
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(isDig ? 0.54 : 0.3, isDig ? 0.68 : 0.48, 20),
      new THREE.MeshBasicMaterial({
        color: ringColor,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: isDig ? 0.28 : 0.64
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.04;
    const sparkColor = relic.method === 'splasher' ? '#b8f4ff' : relic.method === 'herder' ? '#ffd2a6' : '#fff8d4';
    const spark = createPixelSparkle(0.68, sparkColor, isDig ? 0.86 : 0.68, relic.pos.x * 0.33 + relic.pos.z * 0.21);
    g.add(ring, spark);
    scene.add(g);
    relicSpots.push({ id: relic.id, x: relic.pos.x, z: relic.pos.z, method: relic.method, requiresBridge: relic.requiresBridge, group: g, ring });
  }

  // Daily Rotating Pack-Alerted Buried/Creek Treasure Spots (3 active per day — fresh reasons to explore!)
  for (const dtDef of DAILY_TREASURE_SPOTS) {
    const g = new THREE.Group();
    g.userData.hideOnMap = true;
    g.position.set(dtDef.x, 0, dtDef.z);
    const isDig = dtDef.method === 'digger';
    if (isDig) {
      const mound = assets.createBillboardMesh('prop_dig_mound', 1.48, 0.98, { normalScale: 0.56 });
      const sh = assets.createContactShadow(0.58, 0.38);
      g.add(mound, sh);
    }
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(isDig ? 0.48 : 0.34, isDig ? 0.64 : 0.54, 18),
      new THREE.MeshBasicMaterial({
        color: isDig ? '#ffdf6e' : '#7ae8ff',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: isDig ? 0.42 : 0.68
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.045;
    const spark = createPixelSparkle(0.62, isDig ? '#fff7c2' : '#c0f6ff', isDig ? 0.8 : 0.62, dtDef.x * 0.41 + dtDef.z * 0.17);
    g.add(ring, spark);
    g.visible = false;
    scene.add(g);
    dailyTreasures.push({
      id: dtDef.id,
      method: dtDef.method,
      x: dtDef.x,
      z: dtDef.z,
      label: dtDef.label,
      activeToday: false,
      claimed: false,
      alerted: false,
      group: g,
      ring
    });
  }

  const syncDailyTreasures = (day: number, claimedIds: string[]) => {
    const diggers = dailyTreasures.filter((t) => t.method === 'digger');
    const splashers = dailyTreasures.filter((t) => t.method === 'splasher');
    const d1 = day % diggers.length;
    const d2 = (day + 2) % diggers.length;
    const s1 = day % splashers.length;
    const activeSet = new Set<string>([diggers[d1]?.id, diggers[d2]?.id, splashers[s1]?.id].filter(Boolean));
    for (const dt of dailyTreasures) {
      dt.activeToday = activeSet.has(dt.id);
      dt.claimed = claimedIds.includes(dt.id);
      if (!dt.activeToday) dt.alerted = false;
      dt.group.visible = dt.activeToday && !dt.claimed;
    }
  };

  // ── 10. DEDICATED WORLD TARGET ANCHOR (REPLACED YELLOW GROUND RINGS WITH FLOATING WOOD-AND-PARCHMENT BUBBLE!)
  const targetReticle = new THREE.Group();
  targetReticle.visible = false;
  targetReticle.userData.hideOnMap = true;
  scene.add(targetReticle);

  // ── 11. WORLD-ANCHORED FIREFLIES, CHIMNEY SMOKE & DIAGONAL RAIN ──────────
  // Fireflies live in true world coordinates (wrapping only when far off-screen)
  // with staggered natural blinking so they drift over meadows instead of tracking the player!
  const ffCount = 90;
  const FF_HALF_W = 28;
  const FF_HALF_D = 22;
  const ffState = Array.from({ length: ffCount }, () => ({
    wx: -43.5 + (Math.random() - 0.5) * FF_HALF_W * 2,
    wy: 0.45 + Math.random() * 2.4,
    wz: 2.0 + (Math.random() - 0.5) * FF_HALF_D * 2,
    phase: Math.random() * Math.PI * 2,
    spd: 0.35 + Math.random() * 0.55,
    blinkPhase: Math.random() * Math.PI * 2,
    blinkSpd: 1.1 + Math.random() * 1.4,
    radius: 0.65 + Math.random() * 1.15
  }));
  const ffPositions = new Float32Array(ffCount * 3);
  const ffBlinkAttr = new Float32Array(ffCount * 2);
  for (let i = 0; i < ffCount; i++) {
    ffBlinkAttr[i * 2] = ffState[i].blinkPhase;
    ffBlinkAttr[i * 2 + 1] = ffState[i].blinkSpd;
  }
  const ffGeom = new THREE.BufferGeometry();
  ffGeom.setAttribute('position', new THREE.BufferAttribute(ffPositions, 3));
  ffGeom.setAttribute('aBlink', new THREE.BufferAttribute(ffBlinkAttr, 2));

  const ffMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0.7 },
      uColorCore: { value: new THREE.Color('#fff9d6') },
      uColorHalo: { value: new THREE.Color('#ffca57') },
      uPointSize: { value: 16.0 }
    },
    vertexShader: /* glsl */ `
      attribute vec2 aBlink;
      uniform float uTime;
      uniform float uPointSize;
      varying float vPulse;
      void main() {
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPos;
        // Smooth organic firefly glow pulse (mostly dim, winking warm amber!)
        float wave = 0.5 + 0.5 * sin(uTime * aBlink.y + aBlink.x);
        vPulse = 0.18 + 0.82 * pow(wave, 2.8);
        gl_PointSize = clamp((uPointSize * (0.7 + 0.45 * vPulse)) * (18.0 / max(4.0, -mvPos.z)), 2.5, 22.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      uniform vec3 uColorCore;
      uniform vec3 uColorHalo;
      varying float vPulse;
      void main() {
        vec2 uv = gl_PointCoord - 0.5;
        float d = length(uv);
        if (d > 0.5) discard;
        // Crisp warm glowing center + soft feathered halo (no hard square edges!)
        float core = smoothstep(0.24, 0.0, d);
        float halo = smoothstep(0.5, 0.08, d) * 0.65;
        vec3 col = mix(uColorHalo, uColorCore, core);
        float alpha = (core + halo) * vPulse * uOpacity;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const firefliesMesh = new THREE.Points(ffGeom, ffMat);
  firefliesMesh.frustumCulled = false;
  firefliesMesh.userData.hideOnMap = true;
  scene.add(firefliesMesh);

  const smokePuffs: { mesh: THREE.Mesh; origin: THREE.Vector3; age: number; maxAge: number }[] = [];
  const smokeGeom = new THREE.BoxGeometry(0.34, 0.34, 0.34);
  for (const origin of chimneys) {
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(smokeGeom, new THREE.MeshBasicMaterial({ color: '#f5efe6', transparent: true, opacity: 0.45 }));
      m.userData.hideOnMap = true;
      scene.add(m);
      smokePuffs.push({ mesh: m, origin: origin.clone(), age: (i / 6) * 3.6, maxAge: 3.6 });
    }
  }

  // World-anchored diagonal rain streaks & ground puddle rings (zero sliding with player!)
  const rainCount = 260;
  const RAIN_HALF_W = 25;
  const RAIN_HALF_D = 19;
  const rainSeeds = Array.from({ length: rainCount }, () => ({
    wx: -43.5 + (Math.random() - 0.5) * RAIN_HALF_W * 2,
    y: Math.random() * 14,
    wz: 2.0 + (Math.random() - 0.5) * RAIN_HALF_D * 2,
    len: 0.65 + Math.random() * 0.4,
    spd: 14 + Math.random() * 5
  }));
  const rainPos = new Float32Array(rainCount * 6);
  const rainGeom = new THREE.BufferGeometry();
  rainGeom.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
  const rainLines = new THREE.LineSegments(
    rainGeom,
    new THREE.LineBasicMaterial({ color: '#d4eefc', transparent: true, opacity: 0.56, depthWrite: false })
  );
  rainLines.visible = false;
  rainLines.frustumCulled = false;
  rainLines.userData.hideOnMap = true;
  scene.add(rainLines);

  const rainRipples: { mesh: THREE.Mesh; age: number; maxAge: number; wx: number; wz: number }[] = [];
  const rippleGeom = new THREE.RingGeometry(0.14, 0.2, 12);
  rippleGeom.rotateX(-Math.PI / 2);
  for (let i = 0; i < 20; i++) {
    const rm = new THREE.Mesh(
      rippleGeom,
      new THREE.MeshBasicMaterial({ color: '#d8f1fc', side: THREE.DoubleSide, transparent: true, opacity: 0.55, depthWrite: false })
    );
    rm.visible = false;
    rm.userData.hideOnMap = true;
    scene.add(rm);
    rainRipples.push({
      mesh: rm,
      age: Math.random(),
      maxAge: 0.9 + Math.random() * 0.4,
      wx: -43.5 + (Math.random() - 0.5) * 26,
      wz: 2.0 + (Math.random() - 0.5) * 20
    });
  }

  // Pre-allocated pooled scent ribbons & burst particles (ZERO runtime material allocation / GC pauses!)
  const scentGeom = new THREE.SphereGeometry(0.16, 7, 7);
  const scentPoolSize = 52;
  const scentPool = Array.from({ length: scentPoolSize }, () => {
    const mat = new THREE.MeshStandardMaterial({
      color: '#ffe68c',
      emissive: '#ffbd45',
      emissiveIntensity: 3.0,
      transparent: true,
      opacity: 0.92
    });
    const mesh = new THREE.Mesh(scentGeom, mat);
    mesh.visible = false;
    mesh.userData.hideOnMap = true;
    scene.add(mesh);
    return { mesh, mat, active: false, age: 0, maxAge: 7.5, baseY: 0, idx: 0 };
  });

  const burstGeom = new THREE.BoxGeometry(0.15, 0.15, 0.15);
  const burstPoolSize = 64;
  const burstPool = Array.from({ length: burstPoolSize }, () => {
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 1 });
    const mesh = new THREE.Mesh(burstGeom, mat);
    mesh.visible = false;
    mesh.userData.hideOnMap = true;
    scene.add(mesh);
    return { mesh, mat, vel: new THREE.Vector3(), active: false, age: 0, maxAge: 0.9 };
  });

  // Pre-allocated soft pixel footstep dust puffs (zero runtime GC!)
  const puffGeom = new THREE.BoxGeometry(0.18, 0.12, 0.18);
  const puffPoolSize = 24;
  const puffPool = Array.from({ length: puffPoolSize }, () => {
    const mat = new THREE.MeshBasicMaterial({ color: '#efe2c6', transparent: true, opacity: 0.55, depthWrite: false });
    const mesh = new THREE.Mesh(puffGeom, mat);
    mesh.visible = false;
    mesh.userData.hideOnMap = true;
    scene.add(mesh);
    return { mesh, mat, age: 0, maxAge: 0.42, active: false, vx: 0, vz: 0 };
  });
  let puffCursor = 0;

  const spawnFootstepPuff = (x: number, y: number, z: number) => {
    const slot = puffPool[puffCursor];
    puffCursor = (puffCursor + 1) % puffPoolSize;
    slot.active = true;
    slot.age = 0;
    slot.vx = (Math.random() - 0.5) * 0.45;
    slot.vz = (Math.random() - 0.5) * 0.45;
    slot.mesh.position.set(x + (Math.random() - 0.5) * 0.2, y + 0.08, z + (Math.random() - 0.5) * 0.2);
    slot.mesh.scale.setScalar(0.65);
    slot.mat.opacity = 0.52;
    slot.mesh.visible = true;
  };

  // Subtle Seasonal Atmospheric Drift (Winter snowflakes + very sparse occasional Spring petal / Fall leaf; ZERO Summer pollen confetti!)
  const SEASON_DRIFT_HALF_W = 28;
  const SEASON_DRIFT_HALF_D = 22;
  const driftGeom = new THREE.PlaneGeometry(0.13, 0.09);
  const seasonalDrifters = Array.from({ length: 48 }, (_, i) => {
    const mat = new THREE.MeshBasicMaterial({
      color: i % 3 === 0 ? '#ffd1e0' : i % 3 === 1 ? '#ffabc7' : '#fff2f7',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.65,
      depthWrite: false
    });
    const mesh = new THREE.Mesh(driftGeom, mat);
    mesh.userData.hideOnMap = true;
    scene.add(mesh);
    return {
      mesh,
      mat,
      wx: -43.5 + (Math.random() - 0.5) * SEASON_DRIFT_HALF_W * 2,
      wy: 0.8 + Math.random() * 9.5,
      wz: 2.0 + (Math.random() - 0.5) * SEASON_DRIFT_HALF_D * 2,
      fallSpd: 0.35 + Math.random() * 0.4,
      driftSpd: 0.45 + Math.random() * 0.5,
      phase: Math.random() * Math.PI * 2,
      variant: i % 3
    };
  });
  let appliedSeason: SeasonType | null = null;
  const applySeasonWorldVisuals = (season: SeasonType) => {
    if (appliedSeason === season) return;
    appliedSeason = season;

    // 1) Swap tree canopies live to match the season!
    for (const tr of seasonalTrees) {
      let targetPair = treeSpriteCache.oak;
      let tint = 0xffffff;
      if (season === 'spring') {
        targetPair =
          tr.kind === 'sakura'
            ? treeSpriteCache.sakura
            : tr.kind === 'apple'
              ? treeSpriteCache.apple
              : tr.kind === 'willow'
                ? treeSpriteCache.willow
                : tr.kind === 'pine'
                  ? treeSpriteCache.pine
                  : treeSpriteCache.oak;
      } else if (season === 'summer') {
        targetPair =
          tr.kind === 'apple'
            ? treeSpriteCache.apple
            : tr.kind === 'willow'
              ? treeSpriteCache.willow
              : tr.kind === 'pine'
                ? treeSpriteCache.pine
                : treeSpriteCache.oak;
        tint = tr.kind === 'sakura' ? 0xf2ffdc : 0xffffff;
      } else if (season === 'fall') {
        targetPair =
          tr.kind === 'pine'
            ? treeSpriteCache.pine
            : tr.kind === 'willow'
              ? treeSpriteCache.willow
              : treeSpriteCache.autumn;
        tint = tr.kind === 'willow' ? 0xffcf78 : 0xffffff;
      } else {
        // Winter: frosty snow-covered pines across the valley!
        targetPair = tr.kind === 'willow' ? treeSpriteCache.willow : treeSpriteCache.winterPine;
        tint = tr.kind === 'willow' ? 0xd9ecff : 0xffffff;
      }
      tr.mat.map = targetPair.map;
      tr.mat.normalMap = targetPair.normalMap;
      tr.mat.color.setHex(tint);
      if (tr.mesh.customDepthMaterial) {
        (tr.mesh.customDepthMaterial as THREE.MeshDepthMaterial).map = targetPair.map;
      }
      tr.mat.needsUpdate = true;
    }

    // 2) Toggle seasonal flowers, planter blooms & Fall harvest displays cleanly by season!
    for (const sf of sunflowerMeshes) sf.visible = season === 'summer' || season === 'spring';
    for (const mf of meadowFlowerMeshes) mf.visible = season !== 'winter';
    for (const fb of flowerBoxMeshes) fb.visible = season !== 'winter';
    for (const hm of harvestMeshes) hm.visible = season === 'fall';

    // 3) Re-tint seasonal drifting particles!
    const palettes: Record<SeasonType, string[]> = {
      spring: ['#ffbfd6', '#ff9ec2', '#fff0f5'],
      summer: ['#fff6b8', '#ffe480', '#ffffff'],
      fall: ['#e85d2a', '#f2a434', '#c93b2b'],
      winter: ['#ffffff', '#e6f5ff', '#cbe8ff']
    };
    const pal = palettes[season];
    seasonalDrifters.forEach((d) => {
      d.mat.color.set(pal[d.variant]);
      const sc = season === 'winter' ? 0.72 : season === 'fall' ? 1.25 : season === 'summer' ? 0.62 : 0.95;
      d.mesh.scale.setScalar(sc);
    });
  };

  // Ambient Sunny Meadow Pixel-Art Butterflies (4 authentic pastoral species x 4 animated flap frames!)
  const butterflySpecies = ['bfly_monarch', 'bfly_yellow', 'bfly_morpho', 'bfly_pink'] as const;
  const butterflyBanks = butterflySpecies.map((sp) => [
    assets.getSprite(`${sp}_0`),
    assets.getSprite(`${sp}_1`),
    assets.getSprite(`${sp}_2`),
    assets.getSprite(`${sp}_3`)
  ]);

  const butterflies = Array.from({ length: 12 }, (_, i) => {
    const speciesIdx = i % butterflySpecies.length;
    const bank = butterflyBanks[speciesIdx];
    const g = new THREE.Group();
    const size = 0.5 + (i % 3) * 0.05;
    const sprite = assets.createBillboardMesh(`${butterflySpecies[speciesIdx]}_0`, size, size, {
      normalScale: 0.35,
      castShadow: false,
      receiveShadow: false
    });
    sprite.position.y = 0.9;
    const shadow = assets.createContactShadow(0.14, 0.09);
    shadow.position.y = 0.035;
    (shadow.material as THREE.MeshBasicMaterial).opacity = 0.42;
    g.add(sprite, shadow);
    g.userData.hideOnMap = true;
    scene.add(g);
    const wx = -43.5 + (Math.random() - 0.5) * 40;
    const wz = 2.0 + (Math.random() - 0.5) * 30;
    return {
      group: g,
      sprite,
      mat: sprite.material as THREE.MeshStandardMaterial,
      shadow,
      bank,
      speciesIdx,
      wx,
      wz,
      prevX: wx,
      baseY: 0.85 + Math.random() * 0.95,
      phase: Math.random() * Math.PI * 2,
      spd: 0.48 + Math.random() * 0.38,
      flapAccum: Math.random() * 4,
      facing: Math.random() > 0.5 ? 1 : -1
    };
  });

  // Playable Multi-Ball Physics Fetch Pool (throw 1 playful ball per dog on the walk!)
  const FETCH_BALL_POOL_SIZE = 8;
  const FETCH_BALL_TINTS = ['#ffffff', '#ffe46b', '#7ad8ff', '#98f2a4', '#ffa4c8', '#ffc478', '#cdb4ff', '#9cf0e0'];
  const FETCH_FAN_ANGLES = [0, -0.26, 0.26, -0.46, 0.46, -0.14, 0.14, 0.36];

  interface FetchBallSlot {
    state: FetchBallState;
    group: THREE.Group;
    sprite: THREE.Mesh;
    shadow: THREE.Mesh;
  }

  const fetchBallSlots: FetchBallSlot[] = Array.from({ length: FETCH_BALL_POOL_SIZE }, (_, idx) => {
    const ballState: FetchBallState = {
      id: idx,
      active: false,
      assignedDogId: null,
      carriedByDogId: null,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      age: 0,
      blockedTime: 0
    };
    const group = new THREE.Group();
    const sprite = assets.createBillboardMesh('prop_fetch_ball', 0.46, 0.46, {
      normalScale: 0.55,
      castShadow: true
    });
    (sprite.material as THREE.MeshStandardMaterial).color.set(FETCH_BALL_TINTS[idx % FETCH_BALL_TINTS.length]);
    sprite.position.y = 0;
    const shadow = assets.createContactShadow(0.24, 0.17);
    group.add(sprite, shadow);
    group.visible = false;
    group.userData.hideOnMap = true;
    scene.add(group);
    return { state: ballState, group, sprite, shadow };
  });

  const fetchBalls: FetchBallState[] = fetchBallSlots.map((slot) => slot.state);

  const getActiveFetchBallCount = () => {
    let count = 0;
    for (const slot of fetchBallSlots) {
      if (slot.state.active) count++;
    }
    return count;
  };

  const throwFetchBall = (
    fromX: number,
    fromZ: number,
    dirX: number,
    dirZ: number,
    groundY: number,
    maxActive = 1,
    isBlockedFn?: (x: number, z: number) => boolean
  ): FetchBallState | null => {
    const activeCount = getActiveFetchBallCount();
    const limit = Math.min(FETCH_BALL_POOL_SIZE, Math.max(1, maxActive));
    if (activeCount >= limit) return null;

    const slot = fetchBallSlots.find((s) => !s.state.active);
    if (!slot) return null;

    const len = Math.hypot(dirX, dirZ) || 1;
    const baseNx = dirX / len;
    const baseNz = dirZ / len;
    // Gently fan out consecutive multi-ball throws so every dog gets a joyful chase lane!
    const spreadAng =
      activeCount === 0
        ? (Math.random() - 0.5) * 0.08
        : FETCH_FAN_ANGLES[activeCount % FETCH_FAN_ANGLES.length] + (Math.random() - 0.5) * 0.12;
    const cosA = Math.cos(spreadAng);
    const sinA = Math.sin(spreadAng);
    const nx = baseNx * cosA - baseNz * sinA;
    const nz = baseNx * sinA + baseNz * cosA;
    const throwSpeed = 9.4 + (activeCount % 3) * 0.9 + Math.random() * 0.85;
    const throwLift = 5.1 + (activeCount % 2) * 0.65 + Math.random() * 0.4;

    const b = slot.state;
    const candX = fromX + nx * 0.72;
    const candZ = fromZ + nz * 0.72;
    const spawnBlocked = Boolean(isBlockedFn && isBlockedFn(candX, candZ));
    b.active = true;
    b.assignedDogId = null;
    b.carriedByDogId = null;
    b.age = 0;
    b.blockedTime = 0;
    b.x = spawnBlocked ? fromX : candX;
    b.y = groundY + 1.15;
    b.z = spawnBlocked ? fromZ : candZ;
    b.vx = nx * throwSpeed;
    b.vy = throwLift;
    b.vz = nz * throwSpeed;
    slot.group.visible = true;
    slot.shadow.visible = true;
    slot.group.position.set(b.x, groundY, b.z);
    slot.sprite.position.y = b.y - groundY;
    return b;
  };

  const setFetchBallCarried = (ballId: number, dogId: string | null, x = 0, y = 0, z = 0) => {
    const slot = fetchBallSlots[ballId];
    if (!slot) return;
    slot.state.carriedByDogId = dogId;
    if (dogId) {
      slot.state.assignedDogId = dogId;
      slot.state.x = x;
      slot.state.y = y;
      slot.state.z = z;
      slot.state.vx = 0;
      slot.state.vy = 0;
      slot.state.vz = 0;
      slot.group.visible = true;
      slot.group.position.set(x, y, z);
      slot.sprite.position.y = 0.25;
      slot.shadow.visible = false;
    }
  };

  const clearFetchBall = (ballId?: number) => {
    if (ballId === undefined) {
      for (const slot of fetchBallSlots) {
        slot.state.active = false;
        slot.state.assignedDogId = null;
        slot.state.carriedByDogId = null;
        slot.state.age = 0;
        slot.group.visible = false;
        slot.shadow.visible = true;
      }
      return;
    }
    const slot = fetchBallSlots[ballId];
    if (!slot) return;
    slot.state.active = false;
    slot.state.assignedDogId = null;
    slot.state.carriedByDogId = null;
    slot.state.age = 0;
    slot.group.visible = false;
    slot.shadow.visible = true;
  };

  const updateFetchBalls = (
    dt: number,
    getGroundH: (x: number, z: number) => number,
    isBlockedFn: (x: number, z: number) => boolean,
    onBounce?: (x: number, y: number, z: number, intensity: number) => void
  ) => {
    for (const slot of fetchBallSlots) {
      const b = slot.state;
      if (!b.active) continue;
      b.age += dt;
      if (b.carriedByDogId) continue;

      b.vy -= 16.5 * dt;
      const nextX = b.x + b.vx * dt;
      const nextZ = b.z + b.vz * dt;
      if (!isBlockedFn(nextX, b.z)) {
        b.x = nextX;
      } else {
        b.vx *= -0.45;
      }
      if (!isBlockedFn(b.x, nextZ)) {
        b.z = nextZ;
      } else {
        b.vz *= -0.45;
      }
      b.y += b.vy * dt;
      const gh = getGroundH(b.x, b.z);
      if (b.y <= gh) {
        b.y = gh;
        if (Math.abs(b.vy) > 1.2) {
          const intensity = Math.min(1, Math.abs(b.vy) / 6.5);
          b.vy = -b.vy * 0.54;
          b.vx *= 0.78;
          b.vz *= 0.78;
          spawnFootstepPuff(b.x, gh, b.z);
          onBounce?.(b.x, gh, b.z, intensity);
        } else {
          b.vy = 0;
          b.vx *= Math.max(0, 1 - dt * 4.5);
          b.vz *= Math.max(0, 1 - dt * 4.5);
        }
      }
      // Fast recovery if a ball ever settles inside a blocked tile (never stalls 16s!)
      if (isBlockedFn(b.x, b.z)) {
        b.blockedTime += dt;
        if (b.blockedTime > 2.4) {
          clearFetchBall(b.id);
          continue;
        }
      } else {
        b.blockedTime = 0;
      }
      slot.group.position.set(b.x, gh, b.z);
      slot.sprite.position.y = Math.max(0, b.y - gh);
      slot.sprite.rotation.z -= Math.hypot(b.vx, b.vz) * dt * 1.4;
      slot.shadow.visible = true;
      const hScale = Math.max(0.45, 1 - (b.y - gh) * 0.16);
      slot.shadow.scale.setScalar(hScale);
    }
  };

  // In-World Tossed Treat Physics (parabolic snack toss that your nearest dog sprints over to munch!)
  const tossedTreat: TossedTreatState = {
    active: false,
    treatId: 'oat_honey_biscuit',
    assignedDogId: null,
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    age: 0
  };
  const treatGroup = new THREE.Group();
  const treatSpriteMat = new THREE.SpriteMaterial({
    map: assets.createEmoteCanvasTexture('🦴', '#fff4d4'),
    transparent: true
  });
  const treatSprite = new THREE.Sprite(treatSpriteMat);
  treatSprite.scale.set(0.66, 0.66, 1);
  const treatShadow = assets.createContactShadow(0.22, 0.15);
  treatGroup.add(treatSprite, treatShadow);
  treatGroup.visible = false;
  treatGroup.userData.hideOnMap = true;
  scene.add(treatGroup);

  const tossTreat = (
    fromX: number,
    fromZ: number,
    dirX: number,
    dirZ: number,
    groundY: number,
    treatId: TreatId,
    treatEmoji: string,
    isBlockedFn: (x: number, z: number) => boolean
  ): TossedTreatState | null => {
    const len = Math.hypot(dirX, dirZ) || 1;
    const nx = dirX / len;
    const nz = dirZ / len;
    const sx = isBlockedFn(fromX + nx * 0.6, fromZ + nz * 0.6) ? fromX : fromX + nx * 0.6;
    const sz = isBlockedFn(fromX + nx * 0.6, fromZ + nz * 0.6) ? fromZ : fromZ + nz * 0.6;
    treatSpriteMat.map = assets.createEmoteCanvasTexture(treatEmoji, '#fff4d4');
    treatSpriteMat.needsUpdate = true;
    tossedTreat.active = true;
    tossedTreat.treatId = treatId;
    tossedTreat.assignedDogId = null;
    tossedTreat.age = 0;
    tossedTreat.x = sx;
    tossedTreat.y = groundY + 1.05;
    tossedTreat.z = sz;
    tossedTreat.vx = nx * 5.2;
    tossedTreat.vy = 4.2;
    tossedTreat.vz = nz * 5.2;
    treatGroup.visible = true;
    treatGroup.position.set(sx, groundY, sz);
    treatSprite.position.y = tossedTreat.y - groundY;
    return tossedTreat;
  };

  const updateTossedTreat = (
    dt: number,
    getGroundH: (x: number, z: number) => number,
    isBlockedFn: (x: number, z: number) => boolean
  ) => {
    if (!tossedTreat.active) return;
    tossedTreat.age += dt;
    tossedTreat.vy -= 15.5 * dt;
    const nx = tossedTreat.x + tossedTreat.vx * dt;
    const nz = tossedTreat.z + tossedTreat.vz * dt;
    if (!isBlockedFn(nx, tossedTreat.z)) tossedTreat.x = nx;
    else tossedTreat.vx *= -0.35;
    if (!isBlockedFn(tossedTreat.x, nz)) tossedTreat.z = nz;
    else tossedTreat.vz *= -0.35;
    tossedTreat.y += tossedTreat.vy * dt;
    const gh = getGroundH(tossedTreat.x, tossedTreat.z);
    if (tossedTreat.y <= gh + 0.16) {
      tossedTreat.y = gh + 0.16;
      if (Math.abs(tossedTreat.vy) > 1.2) {
        tossedTreat.vy = -tossedTreat.vy * 0.36;
        tossedTreat.vx *= 0.65;
        tossedTreat.vz *= 0.65;
      } else {
        tossedTreat.vy = 0;
        tossedTreat.vx *= Math.max(0, 1 - dt * 6);
        tossedTreat.vz *= Math.max(0, 1 - dt * 6);
      }
    }
    treatGroup.position.set(tossedTreat.x, gh, tossedTreat.z);
    treatSprite.position.y = Math.max(0.28, tossedTreat.y - gh + 0.18);
  };

  const clearTossedTreat = () => {
    tossedTreat.active = false;
    tossedTreat.assignedDogId = null;
    tossedTreat.age = 0;
    treatGroup.visible = false;
  };

  const getDynamicDistractions = (): DistractionSpot[] => {
    const out: DistractionSpot[] = [];
    for (const sp of staticDistractionSpots) {
      if (currentWorldSeason === 'winter' && (sp.kind === 'flower' || sp.kind === 'sunflower')) continue;
      out.push(sp);
    }
    for (const fn of forageNodes) {
      if (fn.collected) continue;
      const emote =
        fn.ingredient === 'blackberries'
          ? '🫐'
          : fn.ingredient === 'sweet_apples'
            ? '🍎'
            : fn.ingredient === 'golden_oats'
              ? '🌾'
              : fn.ingredient === 'honey_clover'
                ? '🍀'
                : fn.ingredient === 'autumn_pumpkin'
                  ? '🎃'
                  : '🐟';
      out.push({ id: `forage_${fn.id}`, x: fn.x, z: fn.z, kind: 'forage', emote });
    }
    butterflies.forEach((bf, idx) => {
      if (!bf.group.visible) return;
      out.push({
        id: `bfly_${idx}`,
        x: bf.group.position.x,
        z: bf.group.position.z,
        kind: 'butterfly',
        emote: '🦋'
      });
    });
    return out;
  };
  let burstCursor = 0;

  const spawnScentRibbon = (from: THREE.Vector3, to: THREE.Vector3) => {
    const dist = from.distanceTo(to);
    const count = Math.min(scentPoolSize - 1, Math.max(18, Math.round(dist * 0.7)));
    for (let i = 0; i < scentPoolSize; i++) {
      const slot = scentPool[i];
      if (i > count) {
        slot.active = false;
        slot.mesh.visible = false;
        continue;
      }
      const t = i / count;
      const px = THREE.MathUtils.lerp(from.x, to.x, t) + Math.sin(t * Math.PI * 5) * 0.4;
      const py = 0.85 + Math.sin(t * Math.PI) * 1.35 + Math.sin(t * Math.PI * 6) * 0.18;
      const pz = THREE.MathUtils.lerp(from.z, to.z, t);
      slot.mesh.position.set(px, py, pz);
      slot.baseY = py;
      slot.age = -t * 0.85;
      slot.maxAge = 7.5;
      slot.idx = i;
      slot.active = true;
      slot.mesh.visible = false;
    }
  };

  const spawnBurstParticles = (pos: THREE.Vector3, color: number, count = 14) => {
    const n = Math.min(count, burstPoolSize);
    for (let i = 0; i < n; i++) {
      const slot = burstPool[burstCursor];
      burstCursor = (burstCursor + 1) % burstPoolSize;
      slot.mat.color.setHex(color);
      slot.mat.opacity = 1;
      slot.mesh.position.set(pos.x, pos.y + 0.5, pos.z);
      slot.mesh.visible = true;
      const ang = Math.random() * Math.PI * 2;
      const spd = 1.2 + Math.random() * 2.4;
      slot.vel.set(Math.cos(ang) * spd, 2.3 + Math.random() * 2.4, Math.sin(ang) * spd);
      slot.age = 0;
      slot.maxAge = 0.75 + Math.random() * 0.4;
      slot.active = true;
    }
  };

  const getZoneAt = (x: number, z: number): ZoneId => {
    if (x < -25 && z < -30) return 'ridge';
    if (x < -24 && z <= 32) return 'sanctuary';
    if (x > 64 && z < -12) return 'woods';
    if (x > 64 && z > 34) return 'lake';
    if (z > 32 && x <= 46) return 'orchard';
    if (x >= 32) return 'creek';
    return 'village';
  };

  /**
   * Exact walkable surface elevation for all 3D decks, stairs, piers, bridges & stepping stones!
   * Prevents legs/paws from clipping through elevated wooden structures.
   */
  const getGroundHeight = (x: number, z: number, bridgeRepaired: boolean, puzzles: PuzzleState): number => {
    let h = 0;

    // 1) Overlook Gazebo octagon platform (y = 0.48) & front timber stairs (+Z side: z = -76.45..-77.52)
    const gdx = x - -82;
    const gdz = z - -80;
    const gDist = Math.hypot(gdx, gdz);
    if (gDist <= 2.7) {
      h = Math.max(h, 0.48);
    } else if (Math.abs(gdx) <= 1.05 && gdz >= 2.25 && gdz <= 3.65) {
      const t = THREE.MathUtils.clamp((3.55 - gdz) / 1.05, 0, 1);
      h = Math.max(h, t * 0.48);
    }

    // 2) Repaired Covered Bridge plank deck (y = 0.22 with smooth 0.45-unit approach ramps)
    if (bridgeRepaired && x >= 50.0 && x <= 67.0 && z >= -25.6 && z <= -22.4) {
      const rampIn = THREE.MathUtils.clamp((x - 50.0) / 0.55, 0, 1);
      const rampOut = THREE.MathUtils.clamp((67.0 - x) / 0.55, 0, 1);
      h = Math.max(h, Math.min(rampIn, rampOut) * 0.22);
    }

    // 3) Old Sal's Cedar Pier (y = 0.36 with smooth west shore ramp so player always sorts cleanly ABOVE pier planks!)
    if (x >= 47.3 && x <= 56.3 && z >= 24.4 && z <= 27.6) {
      const ramp = THREE.MathUtils.clamp((x - 47.3) / 0.65, 0, 1);
      h = Math.max(h, ramp * 0.36);
    }

    // 4) Starlight Lake Boathouse Wooden Dock (y = 0.31 with smooth shore step-up)
    if (x >= 87.8 && x <= 93.8 && z >= 60.6 && z <= 63.6) {
      const ramp = THREE.MathUtils.clamp((x - 87.8) / 0.7, 0, 1);
      const rampSouth = THREE.MathUtils.clamp((63.6 - z) / 0.45, 0, 1);
      h = Math.max(h, Math.min(ramp, rampSouth) * 0.31);
    }

    // 5) Southern Stepping-Stone Ford (z = 44, y = 0.15)
    if (x >= 51.4 && x <= 66.2 && z >= 42.6 && z <= 45.4) {
      h = Math.max(h, 0.15);
    }

    // 6) Raised Sluice Stepping Stones to Puddles's Island (z = 14.5, y = 0.18)
    if ((puzzles.sluiceBalanced || puzzles.sluiceLeversPulled.length >= 2) && x >= 49.6 && x <= 56.4 && z >= 13.4 && z <= 15.6) {
      h = Math.max(h, 0.18);
    }

    return h;
  };

  const isBlocked = (x: number, z: number, bridgeRepaired: boolean, puzzles: PuzzleState, allowWater = false): boolean => {
    // Emergency outer bounds (unreachable — encircled by physical 3D mountains & Cloverbrook Bay ocean!)
    if (x < -160 || x > 170 || z < -144 || z > 144) return true;

    // Exact 1:1 physical collision against the visible 3D cliff rock walls & cliff-foot boulders
    // so you can walk cleanly into every recessed cliff cove right up to the stone face (zero invisible force field!)
    if (valleyBoundaries.isBlocked(x, z, 0.44)) return true;
    // Deep mountain safety net far behind the physical cliffs (unreachable except if bypassing Tier 1+2)
    if (sampleValleyRimDist(x, z) > 16.5 && sampleOceanDepth(x, z) < 0.05) return true;

    // Overlook Gazebo (-82, -80): seamless solid octagon shell + stair cheeks; open front +Z stairway!
    const gdx = x - -82;
    const gdz = z - -80;
    const gDist = Math.hypot(gdx, gdz);
    const inGazeboStairs = Math.abs(gdx) <= 0.66 && gdz >= 1.2;
    if (!inGazeboStairs && gDist >= 1.82 && gDist <= 3.22) return true;
    // Block left/right sides of the wooden front staircase so characters only climb cleanly from the front
    if (Math.abs(gdx) > 0.66 && Math.abs(gdx) < 1.42 && gdz > 2.25 && gdz < 3.72) return true;

    // Covered Bridge side railings (when repaired) OR broken bridge barricades (before Town Rank 2)!
    if (bridgeRepaired) {
      if (x > 50.1 && x < 66.9 && ((z > -26.25 && z < -24.82) || (z > -23.18 && z < -21.75))) return true;
    } else {
      if (z > -26.0 && z < -22.0 && ((x > 49.85 && x < 53.5) || (x > 63.5 && x < 67.15))) return true;
    }

    // Old Sal's Cedar Pier north/south piling rails (keeps approach strictly on the cedar deck!)
    if (x >= 47.6 && x <= 56.5 && ((z >= 24.05 && z < 25.22) || (z > 26.98 && z <= 27.95))) return true;

    // Starlight Lake Boathouse Dock pilings & corner lantern post (leaves south-west shore entry open at x: 89.0..90.6!)
    if (x >= 88.2 && x <= 94.0 && z >= 60.15 && z < 61.15) return true;
    if (x >= 90.6 && x <= 94.0 && z > 62.85 && z <= 63.85) return true;

    // 1:1 Organic Curved Water Collision (Willow Creek, Orchard Pond & Starlight Lake!)
    // Splashers (allowWater=true) may wade into creek/lake ONLY for actions, while still colliding with cliffs & buildings!
    if (!allowWater && sampleWaterDepth(x, z) > 0.14) {
      const onPier = x >= 47.2 && x <= 55.75 && z >= 25.02 && z <= 26.98;
      const onBoathouseDock = x >= 88.2 && x <= 92.95 && z >= 61.15 && z <= 62.85;
      const onBoathouseEntry = x >= 89.0 && x <= 90.6 && z >= 62.5 && z <= 63.6;
      const onBridge = bridgeRepaired && x > 50.0 && x < 67.0 && z >= -24.82 && z <= -23.18;
      const onSouthFord = x > 50.8 && x < 66.2 && z > 42.85 && z < 45.15;
      const onPuddlesIsland = Math.hypot(x - 59.2, z - 14.5) < 4.3;
      const onSluiceStones = (puzzles.sluiceBalanced || puzzles.sluiceLeversPulled.length >= 2) && x >= 49.6 && x <= 56.8 && z > 13.45 && z < 15.55;
      if (!onPier && !onBoathouseDock && !onBoathouseEntry && !onBridge && !onSouthFord && !onPuddlesIsland && !onSluiceStones) {
        return true;
      }
    }

    // Thorny bramble ring guarding Pippin until Root Burrow is dug!
    if (!puzzles.ridgeTunnelDug && Math.hypot(x + 64, z + 74) < 3.9) return true;

    // Thorny bramble ring guarding Maple until Windmill is fixed!
    if (!puzzles.windmillFixed && Math.hypot(x + 19, z - 70) < 3.4) return true;

    // Character body collision radius (prevents sprite shoulders/feet from clipping into house doors & walls!)
    const R = 0.56;
    for (const c of colliders) {
      if (x >= c.minX - R && x <= c.maxX + R && z >= c.minZ - R && z <= c.maxZ + R) return true;
    }
    return false;
  };

  const setTownProgress = (rank: number, bridgeRepaired: boolean, placedYardProps: string[], puzzles: PuzzleState) => {
    bridgeLightsActive = bridgeRepaired;
    yardLanternActive = placedYardProps.includes('lantern_arch');
    brokenBridgeBarrier.visible = !bridgeRepaired;
    repairedBridgeGroup.visible = bridgeRepaired;
    garlandUnlocked = rank >= 3;
    const sluiceDone = puzzles.sluiceBalanced || puzzles.sluiceLeversPulled.length >= 2;
    sluiceStonesGroup.visible = sluiceDone;
    windmillBrambles.visible = !puzzles.windmillFixed;
    ridgeBrambles.visible = !puzzles.ridgeTunnelDug;
    ridgeSlabGroup.visible = !puzzles.ridgeTunnelDug;
    for (const cn of conduitNodes) cn.visible = !puzzles.ridgeTunnelDug;

    constellationBeams.forEach((beam, idx) => {
      beam.visible = puzzles.lakeLanternProgress > idx + 1;
    });

    for (const [id, mesh] of yardPropMeshes.entries()) {
      mesh.visible = placedYardProps.includes(id);
    }

    // Sync puzzle node visuals
    for (const pn of puzzleNodes) {
      if (pn.kind === 'crumb') {
        const lit = pn.index < puzzles.bakerySpiceProgress;
        pn.mesh.visible = true;
        if (pn.glowMesh) {
          const mat = pn.glowMesh.material as THREE.MeshBasicMaterial;
          mat.color.set(lit ? '#9bf296' : '#ffd978');
          mat.opacity = lit ? 0.92 : 0.35;
        }
      } else if (pn.kind === 'windmill_pin') {
        pn.mesh.visible = !puzzles.windmillPinFound;
      } else if (pn.kind === 'sluice_lever') {
        const pulled = puzzles.sluiceIntakePulled || puzzles.sluiceLeversPulled.includes(pn.index);
        if (pn.handleMesh) pn.handleMesh.scale.x = pulled ? -1 : 1;
        if (pn.glowMesh) pn.glowMesh.visible = !pulled;
      } else if (pn.kind === 'ridge_burrow') {
        pn.mesh.visible = !puzzles.ridgeTunnelDug;
      } else if (pn.kind === 'lake_lantern') {
        const lit = pn.index < puzzles.lakeLanternProgress || puzzles.lakeLanternsLit.includes(pn.index);
        if (pn.glowMesh) pn.glowMesh.visible = lit;
        if (pn.light) pn.light.intensity = lit ? 3.2 : 0;
      } else if (pn.kind === 'rune_stone') {
        const active = pn.index < puzzles.runeProgress;
        if (pn.light) pn.light.intensity = active ? 3.4 : 0;
        if (pn.glowMesh) {
          (pn.glowMesh.material as THREE.MeshBasicMaterial).opacity = active ? 0.95 : 0.32;
        }
      }
    }
  };

  const updateAtmosphere = (
    timeSec: number,
    dt: number,
    phase: TimePhase,
    weather: WeatherType,
    bonfireLit: boolean,
    playerX: number,
    playerZ: number,
    puzzles: PuzzleState,
    season: SeasonType = 'spring'
  ) => {
    applySeasonWorldVisuals(season);
    terrainWater.update(timeSec, dt, phase, weather, playerX, playerZ, season);
    valleyBoundaries.update(timeSec, dt);

    // Serene wild swimming ducks gliding gently on Willow Creek & Starlight Lake
    for (const sd of ambientSwimmers) {
      const ang = timeSec * sd.speed + sd.phase;
      const nx = sd.cx + Math.sin(ang) * sd.rx;
      const nz = sd.cz + Math.cos(ang * 0.72) * sd.rz;
      const vx = Math.cos(ang) * sd.rx * sd.speed;
      sd.group.position.set(nx, 0.05 + Math.sin(timeSec * 2.4 + sd.phase) * 0.028, nz);
      if (Math.abs(vx) > 0.04) sd.sprite.scale.x = vx > 0 ? 1 : -1;
    }
    // Gently bobbing lotus lily pads on water ripples
    for (const lp of floatingLilyPads) {
      lp.mesh.position.y = lp.baseY + Math.sin(timeSec * 1.8 + lp.phase) * 0.018;
    }

    for (const lu of landmarkUpdaters) {
      lu.fn(timeSec, dt, lu.isWindmill ? puzzles.windmillFixed : true);
    }

    const isWarmEvening = phase === 'golden' || phase === 'twilight';
    festiveGarlandGroup.visible = garlandUnlocked && (isWarmEvening || bonfireLit);
    const targetWinGlow = phase === 'twilight' ? 2.4 : phase === 'golden' ? 1.65 : weather === 'rain' || weather === 'snow' ? 1.35 : 0.55;
    for (const wm of windowMaterials) {
      wm.emissiveIntensity = THREE.MathUtils.lerp(wm.emissiveIntensity, targetWinGlow, dt * 3);
    }

    const baseLantern = phase === 'twilight' ? 3.3 : phase === 'golden' ? 2.1 : weather === 'rain' || weather === 'snow' ? 1.5 : 0.5;
    lanternEntries.forEach(({ light, isActive }, idx) => {
      light.intensity = isActive() ? Math.max(0.2, baseLantern + Math.sin(timeSec * 5.2 + idx * 1.7) * 0.16) : 0;
    });

    const fireActive = bonfireLit || phase === 'twilight' || phase === 'golden' || campfireUserLit;
    const roaring = bonfireLit || phase === 'twilight';
    if (campfireStokeBoost > 0) campfireStokeBoost = Math.max(0, campfireStokeBoost - dt * 0.75);

    if (fireActive) {
      // Lively organic 3-frame pixel flame dance (~7.5 FPS cozy crackle cadence)
      const fireSeq = [0, 1, 2, 1, 2, 0];
      const fIdx = fireSeq[Math.floor(timeSec * 7.5) % fireSeq.length];
      const pair = campfireLitPairs[fIdx];
      if (campfireMat.map !== pair.map) {
        campfireMat.map = pair.map;
        campfireMat.normalMap = pair.normalMap;
        if (campfireMesh.customDepthMaterial) {
          (campfireMesh.customDepthMaterial as THREE.MeshDepthMaterial).map = pair.map;
        }
      }
      const flicker = Math.sin(timeSec * 12.5) * 0.38 + Math.sin(timeSec * 21.3) * 0.22;
      const baseInt = roaring ? 4.8 : phase === 'golden' ? 3.2 : 1.95;
      bonfireLight.intensity = Math.max(0.8, baseInt + campfireStokeBoost * 2.4 + flicker);
      campfireGlowDisc.visible = true;
      campfireGlowMat.opacity = (roaring ? 0.85 : 0.48) + campfireStokeBoost * 0.2 + flicker * 0.08;
      campfireGlowDisc.scale.setScalar(1 + flicker * 0.05 + campfireStokeBoost * 0.12);
      campfireFlameHalo.visible = true;
      campfireFlameHaloMat.opacity = (roaring ? 0.82 : 0.5) + campfireStokeBoost * 0.25 + flicker * 0.1;
      campfireFlameHalo.scale.setScalar((roaring ? 1.8 : 1.45) + flicker * 0.16 + campfireStokeBoost * 0.35);
    } else {
      if (campfireMat.map !== campfireUnlitPair.map) {
        campfireMat.map = campfireUnlitPair.map;
        campfireMat.normalMap = campfireUnlitPair.normalMap;
        if (campfireMesh.customDepthMaterial) {
          (campfireMesh.customDepthMaterial as THREE.MeshDepthMaterial).map = campfireUnlitPair.map;
        }
      }
      bonfireLight.intensity = 0;
      campfireGlowDisc.visible = false;
      campfireFlameHalo.visible = false;
    }

    // Drifting glowing pixel ember sparks curling up from the crackling town campfire!
    for (const em of campfireEmbers) {
      em.mesh.visible = fireActive;
      if (!fireActive) continue;
      const t = (timeSec * (em.speed + campfireStokeBoost * 0.35) + em.phase) % 1;
      const swirl = em.driftAng + t * 5.0;
      em.mesh.position.set(
        1 + Math.cos(swirl) * (em.radius + t * 0.34),
        0.55 + t * (em.maxH + campfireStokeBoost * 0.5),
        2 + Math.sin(swirl) * (em.radius * 0.7)
      );
      em.mesh.scale.setScalar(Math.max(0.25, 1.15 - t * 0.85));
      em.mat.opacity = Math.sin(t * Math.PI) * (roaring ? 0.98 : 0.82);
    }

    // True world-anchored fireflies (wrap silently ONLY when far off-screen!)
    const fAttr = ffGeom.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < ffCount; i++) {
      const f = ffState[i];
      const dx = f.wx - playerX;
      if (dx > FF_HALF_W) f.wx -= Math.ceil((dx - FF_HALF_W) / (FF_HALF_W * 2)) * FF_HALF_W * 2;
      else if (dx < -FF_HALF_W) f.wx += Math.ceil((-dx - FF_HALF_W) / (FF_HALF_W * 2)) * FF_HALF_W * 2;

      const dz = f.wz - playerZ;
      if (dz > FF_HALF_D) f.wz -= Math.ceil((dz - FF_HALF_D) / (FF_HALF_D * 2)) * FF_HALF_D * 2;
      else if (dz < -FF_HALF_D) f.wz += Math.ceil((-dz - FF_HALF_D) / (FF_HALF_D * 2)) * FF_HALF_D * 2;

      // Lazy organic figure-8 drift anchored in world space
      const x = f.wx + Math.sin(timeSec * f.spd + f.phase) * f.radius;
      const y = f.wy + Math.sin(timeSec * (f.spd * 1.35) + f.phase * 1.7) * 0.42;
      const z = f.wz + Math.cos(timeSec * (f.spd * 0.85) + f.phase) * f.radius;
      fAttr.setXYZ(i, x, y, z);
    }
    fAttr.needsUpdate = true;
    ffMat.uniforms.uTime.value = timeSec;
    // Authentic Stardew rhythm: fireflies ONLY appear gently on clear Spring/Summer evenings & twilight (NEVER broad daylight!)
    const warmBugSeason = season === 'spring' || season === 'summer';
    const targetFfOpacity =
      weather === 'rain' || weather === 'snow' || !warmBugSeason
        ? 0.0
        : phase === 'twilight'
          ? 0.82
          : phase === 'golden' || bonfireLit
            ? 0.42
            : 0.0;
    ffMat.uniforms.uOpacity.value = THREE.MathUtils.lerp(ffMat.uniforms.uOpacity.value, targetFfOpacity, dt * 3.0);
    firefliesMesh.visible = ffMat.uniforms.uOpacity.value > 0.02;

    // Chimney smoke
    for (const sp of smokePuffs) {
      sp.age += dt;
      if (sp.age >= sp.maxAge) sp.age = 0;
      const t = sp.age / sp.maxAge;
      sp.mesh.position.set(sp.origin.x + Math.sin(timeSec * 1.4 + t * 5) * 0.35 + t * 0.9, sp.origin.y + t * 3.2, sp.origin.z - t * 0.5);
      sp.mesh.scale.setScalar(0.65 + t * 1.35);
      (sp.mesh.material as THREE.MeshBasicMaterial).opacity = Math.sin(t * Math.PI) * 0.45;
    }

    // World-anchored diagonal rain streaks & ground puddle rings (pinned to real world space!)
    rainLines.visible = weather === 'rain';
    if (weather === 'rain') {
      const rp = rainGeom.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < rainCount; i++) {
        const s = rainSeeds[i];
        s.y -= dt * s.spd;
        s.wx -= dt * s.spd * 0.18;
        if (s.y < 0.05) {
          s.y = 11.5 + Math.random() * 4;
          s.wx = playerX + (Math.random() - 0.5) * RAIN_HALF_W * 2;
          s.wz = playerZ + (Math.random() - 0.5) * RAIN_HALF_D * 2;
        } else {
          if (s.wx - playerX > RAIN_HALF_W) s.wx -= RAIN_HALF_W * 2;
          else if (s.wx - playerX < -RAIN_HALF_W) s.wx += RAIN_HALF_W * 2;
          if (s.wz - playerZ > RAIN_HALF_D) s.wz -= RAIN_HALF_D * 2;
          else if (s.wz - playerZ < -RAIN_HALF_D) s.wz += RAIN_HALF_D * 2;
        }
        rp.setXYZ(i * 2, s.wx, s.y, s.wz);
        rp.setXYZ(i * 2 + 1, s.wx + s.len * 0.18, s.y + s.len, s.wz);
      }
      rp.needsUpdate = true;
    }
    for (const rr of rainRipples) {
      rr.mesh.visible = weather === 'rain';
      if (weather === 'rain') {
        rr.age += dt;
        if (rr.age >= rr.maxAge) {
          rr.age = 0;
          rr.wx = playerX + (Math.random() - 0.5) * 26;
          rr.wz = playerZ + (Math.random() - 0.5) * 20;
          rr.mesh.position.set(rr.wx, 0.04, rr.wz);
        }
        const t = rr.age / rr.maxAge;
        rr.mesh.scale.setScalar(0.5 + t * 2.1);
        (rr.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.55;
      }
    }

    // Forage, relic & daily treasure pixel sparkles + crisp picked-bush squash feedback!
    for (const fn of forageNodes) {
      fn.sparkle.visible = !fn.collected;
      const targetScale = fn.collected ? 0.74 : 1.0;
      fn.mesh.scale.y = THREE.MathUtils.lerp(fn.mesh.scale.y, targetScale, Math.min(1, dt * 8));
      fn.mesh.scale.x = THREE.MathUtils.lerp(fn.mesh.scale.x, fn.collected ? 0.84 : 1.0, Math.min(1, dt * 8));
    }
    for (const rs of relicSpots) {
      if (rs.group.visible) {
        rs.ring.scale.setScalar(1 + Math.sin(timeSec * 3.0 + rs.x) * 0.1);
      }
    }
    for (const dtNode of dailyTreasures) {
      if (dtNode.group.visible) {
        dtNode.ring.scale.setScalar(1 + Math.sin(timeSec * 3.4 + dtNode.x) * 0.12);
      }
    }
    if (boardAlertSprite.visible) {
      boardAlertSprite.position.y = 3.05 + Math.sin(timeSec * 4.4) * 0.12;
    }
    for (const ts of twinkleSparkles) {
      ts.mesh.position.y = ts.baseY + Math.sin(timeSec * 3.1 + ts.phase) * 0.1;
      const pulse = 0.88 + Math.sin(timeSec * 4.2 + ts.phase) * 0.14;
      ts.mesh.scale.setScalar(pulse);
      const nextTex = Math.floor(timeSec * 3.0 + ts.phase) % 2 === 0 ? sparkleTex1 : sparkleTex2;
      if (ts.mat.map !== nextTex) {
        ts.mat.map = nextTex;
      }
    }

    // Pooled scent ribbons (zero GC)
    for (let i = 0; i < scentPoolSize; i++) {
      const o = scentPool[i];
      if (!o.active) continue;
      o.age += dt;
      if (o.age < 0) {
        o.mesh.visible = false;
        continue;
      }
      if (o.age >= o.maxAge) {
        o.active = false;
        o.mesh.visible = false;
        continue;
      }
      o.mesh.visible = true;
      const fade = 1 - o.age / o.maxAge;
      o.mesh.position.y = o.baseY + Math.sin(timeSec * 4.0 + o.idx * 0.5) * 0.16;
      o.mesh.scale.setScalar(0.5 + fade * 0.65);
      o.mat.opacity = fade * 0.9;
    }

    // Pooled burst particles (zero GC)
    for (let i = 0; i < burstPoolSize; i++) {
      const bp = burstPool[i];
      if (!bp.active) continue;
      bp.age += dt;
      if (bp.age >= bp.maxAge) {
        bp.active = false;
        bp.mesh.visible = false;
        continue;
      }
      bp.vel.y -= dt * 7.5;
      bp.mesh.position.addScaledVector(bp.vel, dt);
      bp.mat.opacity = 1 - bp.age / bp.maxAge;
    }

    // Pooled footstep dust puffs (zero GC)
    for (let i = 0; i < puffPoolSize; i++) {
      const pf = puffPool[i];
      if (!pf.active) continue;
      pf.age += dt;
      if (pf.age >= pf.maxAge) {
        pf.active = false;
        pf.mesh.visible = false;
        continue;
      }
      const t = pf.age / pf.maxAge;
      pf.mesh.position.x += pf.vx * dt;
      pf.mesh.position.y += dt * 0.48;
      pf.mesh.position.z += pf.vz * dt;
      pf.mesh.scale.setScalar(0.65 + t * 0.85);
      pf.mat.opacity = (1 - t) * 0.45;
    }

    // Gentle Seasonal Drift: soft snow in Winter, just a few subtle sparse petals/leaves in Spring/Fall, ZERO in Summer!
    const activeDriftCount =
      season === 'winter'
        ? seasonalDrifters.length
        : weather === 'sunny' && (season === 'spring' || season === 'fall')
          ? 8
          : 0;
    seasonalDrifters.forEach((d, idx) => {
      const vis = idx < activeDriftCount;
      d.mesh.visible = vis;
      if (!vis) return;
      const fallMult = season === 'winter' ? 1.1 : season === 'fall' ? 0.95 : 0.65;
      d.wy -= dt * d.fallSpd * fallMult;
      d.wx += dt * (season === 'winter' ? 0.32 : d.driftSpd * 0.72);
      d.wz += Math.sin(timeSec * 1.2 + d.phase) * dt * 0.32;
      if (d.wy < 0.2) {
        d.wy = 9.0 + Math.random() * 2.5;
        d.wx = playerX + (Math.random() - 0.5) * SEASON_DRIFT_HALF_W * 2;
        d.wz = playerZ + (Math.random() - 0.5) * SEASON_DRIFT_HALF_D * 2;
      } else {
        if (d.wx - playerX > SEASON_DRIFT_HALF_W) d.wx -= SEASON_DRIFT_HALF_W * 2;
        else if (d.wx - playerX < -SEASON_DRIFT_HALF_W) d.wx += SEASON_DRIFT_HALF_W * 2;
        if (d.wz - playerZ > SEASON_DRIFT_HALF_D) d.wz -= SEASON_DRIFT_HALF_D * 2;
        else if (d.wz - playerZ < -SEASON_DRIFT_HALF_D) d.wz += SEASON_DRIFT_HALF_D * 2;
      }
      const swayX = Math.sin(timeSec * 1.9 + d.phase) * 0.42;
      d.mesh.position.set(d.wx + swayX, d.wy, d.wz);
      d.mesh.rotation.set(
        Math.sin(timeSec * 2.2 + d.phase) * 0.7,
        timeSec * (season === 'fall' ? 1.8 : 1.1) + d.phase,
        Math.cos(timeSec * 1.9 + d.phase) * 0.5
      );
      d.mat.opacity = season === 'winter' ? 0.8 : 0.62;
    });

    for (const sr of skimRippleMeshes) {
      const pulse = 0.78 + Math.sin(timeSec * 2.8 + sr.phase) * 0.24;
      sr.mesh.scale.setScalar(pulse);
      (sr.mesh.material as THREE.MeshBasicMaterial).opacity = 0.45 + Math.sin(timeSec * 2.8 + sr.phase) * 0.3;
    }

    // Sunny meadow pixel-art butterflies (organic flutter-glide flight + tiny skimming ground shadows!)
    const showBfly = season !== 'winter' && weather === 'sunny' && phase !== 'twilight';
    currentWorldSeason = season;
    butterflies.forEach((bf, idx) => {
      // Fall features slightly fewer late-season monarchs & golden swallowtails
      const seasonalAllowed = season !== 'fall' || (idx < 7 && (bf.speciesIdx === 0 || bf.speciesIdx === 1));
      bf.group.visible = showBfly && seasonalAllowed;
      if (!bf.group.visible) return;

      const dx = bf.wx - playerX;
      if (dx > 24) bf.wx -= 48;
      else if (dx < -24) bf.wx += 48;
      const dz = bf.wz - playerZ;
      if (dz > 18) bf.wz -= 36;
      else if (dz < -18) bf.wz += 36;

      // Meandering figure-8 + secondary darting drift (feels like a real meadow butterfly, never a stiff circle!)
      const t = timeSec * bf.spd + bf.phase;
      const curX = bf.wx + Math.sin(t * 1.05) * 2.25 + Math.cos(t * 2.35 + bf.phase) * 0.65;
      const curZ = bf.wz + Math.sin(t * 0.72 + 1.1) * 1.75 + Math.sin(t * 1.9 - bf.phase) * 0.55;
      const vx = curX - bf.prevX;
      bf.prevX = curX;
      if (Math.abs(vx) > 0.0025) {
        bf.facing = vx >= 0 ? 1 : -1;
      }

      // Alternating flutter bursts (rapid wingbeats climbing gently) & brief dreamy glides (wings spread open!)
      const burstWave = Math.sin(timeSec * 1.15 + bf.phase * 2.1);
      const isGliding = burstWave < -0.58;
      let frameIdx = 0;
      if (isGliding) {
        frameIdx = 0; // Wings held serenely open while gliding!
      } else {
        bf.flapAccum += dt * (9.5 + (burstWave + 0.6) * 3.8);
        frameIdx = Math.floor(bf.flapAccum) % 4;
      }

      const pair = bf.bank[frameIdx];
      if (bf.mat.map !== pair.map) {
        bf.mat.map = pair.map;
        bf.mat.normalMap = pair.normalMap;
      }

      // Subtle aerodynamic bob synced to wingbeat + gentle hover drift
      const wingLift = isGliding ? -0.05 : Math.sin((bf.flapAccum * Math.PI) / 2) * 0.07;
      const flyY = Math.max(0.45, bf.baseY + Math.sin(t * 1.65) * 0.34 + wingLift);
      const gY = getGroundHeight(curX, curZ, true, puzzles);

      bf.group.position.set(curX, gY, curZ);
      bf.sprite.position.y = flyY;
      bf.sprite.scale.set(bf.facing, 1, 1);
      bf.sprite.rotation.z = bf.facing * (isGliding ? -0.06 : Math.sin(t * 2.6) * 0.08);
      const shScale = Math.max(0.55, 1.05 - flyY * 0.22);
      bf.shadow.scale.setScalar(shScale);
    });
  };

  return {
    colliders,
    forageNodes,
    relicSpots,
    dailyTreasures,
    benches,
    puzzleNodes,
    herdDucks,
    yardPropMeshes,
    windowMaterials,
    lanternLights,
    targetReticle,
    ridgeSlabPos,
    spyglassPos,
    tailorWardrobePos,
    yardGridPostPos,
    shippingBinPos,
    restorationHallPos,
    pineHollowsPos,
    starlightEndlessPos,
    sunbeamFerryPos,
    skimmingSpots,
    setFestivalActive,
    respawnSeasonalForage,
    fetchBalls,
    tossedTreat,
    getActiveFetchBallCount,
    setRidgeSlabWeighted,
    setNoticeBoardAlert,
    syncDailyTreasures,
    throwFetchBall,
    updateFetchBalls,
    setFetchBallCarried,
    clearFetchBall,
    tossTreat,
    updateTossedTreat,
    clearTossedTreat,
    getDynamicDistractions,
    spawnFootstepPuff,
    stokeCampfire: () => {
      campfireUserLit = true;
      campfireStokeBoost = 1.4;
      spawnBurstParticles(new THREE.Vector3(1, 0.75, 2), 0xffb74d, 16);
    },
    isCampfireLit: () => campfireUserLit,
    updateAtmosphere,
    setTownProgress,
    spawnScentRibbon,
    spawnBurstParticles,
    setMapCaptureMode: (capturing: boolean) => {
      terrainWater.setMapCaptureMode(capturing);
      for (const r of mapOnlyRoofs) r.visible = capturing;
      for (const b of gameplayPixelBuildings) b.visible = !capturing;
    },
    getZoneAt,
    getGroundHeight,
    isBlocked
  };
}
