import './styles.css';
import * as THREE from 'three';
import {
  createHD2DComposer,
  getStoredGraphicsQuality,
  GraphicsQuality,
  setStoredGraphicsQuality
} from './engine/postProcessing';
import { buildCloverbrookWorld } from './engine/worldBuilder';
import { buildAllInteriors, InteriorInteractable } from './engine/interiors';
import { createSanctuaryGridVisuals } from './engine/sanctuaryGridVisuals';
import { AmbientBarkReason, DogActor, PlayerActor, VillagerActor } from './engine/entities';
import { findNearestWalkable } from './engine/dogPathfinder';
import { TopDownWorldMapRenderer } from './engine/worldMapCapture';
import { GameStateManager } from './game/gameState';
import { dayStartBus } from './game/dayBus';
import {
  awardSkillXp,
  getNextEligibleHeartEvent,
  getVillagerScheduledWaypoint,
  hasSkillPerk,
  restorePep
} from './game/lifeSimSystems';
import { CALENDAR_CONFIG, getFestivalForDate } from './data/dataRegistry';
import { ContextPromptInfo, HudController, ModalKind } from './ui/hudController';
import { canRetryCreekSkimmingNow } from './ui/lifeSimModals';
import { BarkStyle, cozyAudio } from './audio/cozyAudio';
import { glyphText, InputMode, inputManager } from './engine/gamepadInput';
import {
  BUILDING_DEFS,
  DOG_DEFS,
  getTownRank,
  INGREDIENTS,
  RELIC_DEFS,
  SEASON_META,
  SIGNPOSTS,
  TOWN_RANKS,
  TOWN_REQUESTS,
  TREAT_RECIPES,
  VILLAGER_DEFS,
  YARD_PROPS
} from './data/gameData';
import {
  BuildingId,
  ConsumableId,
  GearId,
  IngredientId,
  MysteryContainerId,
  SeasonType,
  SkillId,
  TimePhase,
  TreatId,
  ZoneId
} from './data/types';

const ZONE_LABELS: Record<ZoneId, string> = {
  sanctuary: 'Sanctuary',
  village: 'Cloverbrook',
  orchard: 'Orchard & Mill',
  creek: 'Willow Creek',
  ridge: 'Bramble Ridge',
  woods: 'Pine Ruins',
  lake: 'Starlight Lake'
};

const BOOT_T0 = performance.now();
const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const hudRoot = document.getElementById('hud-root') as HTMLElement;

// ── 1. NEO-16-BIT STARDEW-INSPIRED 3/4 OBLIQUE ORTHOGRAPHIC RENDERER ────────
let graphicsQuality: GraphicsQuality = getStoredGraphicsQuality();
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: false,
  preserveDrawingBuffer: true,
  powerPreference: 'high-performance'
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, graphicsQuality === 'performance' ? 1.0 : 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
// NoToneMapping preserves 100% rich, juicy Stardew pastoral pixel saturation (no gray filmic desaturation!)
renderer.toneMapping = THREE.NoToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#aee4fa');
scene.fog = new THREE.FogExp2('#c6ecfa', 0.0028);

// Classic crisp 3/4 top-down oblique orthographic camera (zero perspective warping, uniform chunky pixels!)
let currentOrthoH = 15.8;
const updateOrthoFrustum = (viewH: number) => {
  const aspect = window.innerWidth / Math.max(1, window.innerHeight);
  camera.left = (-viewH * aspect) * 0.5;
  camera.right = (viewH * aspect) * 0.5;
  camera.top = viewH * 0.5;
  camera.bottom = -viewH * 0.5;
  camera.updateProjectionMatrix();
};
const initAspect = window.innerWidth / Math.max(1, window.innerHeight);
const camera = new THREE.OrthographicCamera(
  (-currentOrthoH * initAspect) * 0.5,
  (currentOrthoH * initAspect) * 0.5,
  currentOrthoH * 0.5,
  -currentOrthoH * 0.5,
  0.5,
  180
);
const baseCamOffset = new THREE.Vector3(0, 17.5, 20.5);
const sitCamOffset = new THREE.Vector3(0, 17.5, 20.5);
const indoorCamOffset = new THREE.Vector3(0, 17.5, 20.5);
const camTarget = new THREE.Vector3(-43.5, 0.85, 2.0);
camera.position.copy(camTarget).add(baseCamOffset);
camera.lookAt(camTarget);

const hemiLight = new THREE.HemisphereLight('#fffbf0', '#698f5c', 0.94);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight('#fff5da', 1.12);
sunLight.position.set(-14, 26, 14);
sunLight.castShadow = true;
const initShadowSize = graphicsQuality === 'performance' ? 1024 : 2048;
sunLight.shadow.mapSize.set(initShadowSize, initShadowSize);
sunLight.shadow.camera.near = 2;
sunLight.shadow.camera.far = 85;
const sc = 28;
sunLight.shadow.camera.left = -sc;
sunLight.shadow.camera.right = sc;
sunLight.shadow.camera.top = sc;
sunLight.shadow.camera.bottom = -sc;
sunLight.shadow.bias = -0.0005;
sunLight.shadow.normalBias = 0.02;
scene.add(sunLight);
scene.add(sunLight.target);

const playerTwilightFill = new THREE.PointLight('#ffd28a', 0, 10.5, 1.4);
scene.add(playerTwilightFill);

const composerHandle = createHD2DComposer(renderer, scene, camera);
composerHandle.setQuality(graphicsQuality);

const applyGraphicsQuality = (quality: GraphicsQuality) => {
  graphicsQuality = quality;
  setStoredGraphicsQuality(quality);
  const maxDpr = quality === 'performance' ? 1.0 : 1.5;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
  renderer.setSize(window.innerWidth, window.innerHeight);

  const shadowSize = quality === 'performance' ? 1024 : 2048;
  if (sunLight.shadow.mapSize.x !== shadowSize || sunLight.shadow.mapSize.y !== shadowSize) {
    sunLight.shadow.mapSize.set(shadowSize, shadowSize);
    sunLight.shadow.map?.dispose();
    sunLight.shadow.map = null;
  }

  composerHandle.setQuality(quality);
  composerHandle.resize(window.innerWidth, window.innerHeight);
};

// ── 2. WORLD, STATE & ACTORS ─────────────────────────────────────────────────
const state = new GameStateManager();
const world = buildCloverbrookWorld(scene);
const sanctuaryGrid = createSanctuaryGridVisuals(scene);
const interiors = buildAllInteriors(scene);
const player = new PlayerActor(scene);
const dogActors = DOG_DEFS.map((def) => new DogActor(scene, def));
const dogActorMap = new Map(dogActors.map((a) => [a.def.id, a]));
const villagerActors = VILLAGER_DEFS.map((def) => new VillagerActor(scene, def));
const villagerActorMap = new Map(villagerActors.map((v) => [v.def.id, v]));

// Eagerly bind animation atlases ONLY for dogs actively walking with you at boot (typically 1-2 dogs);
// distant strays stream lazily on approach or during idle after first paint!
for (const d of state.getWalkingPack()) {
  dogActorMap.get(d.id)?.ensureAnimationsLoaded();
}
dogActorMap.get('bramble')?.ensureAnimationsLoaded();

let benchPepPersistAccum = 0;
let curfewInProgress = false;
let warnedLate11pm = false;
let warnedCurfew1am = false;

// Lazy aerial World Map renderer: zero offscreen WebGLRenderTarget / EffectComposer cost during boot!
let worldMapRendererInst: TopDownWorldMapRenderer | null = null;
const mapReadyPending = new Set<() => void>();
const getWorldMapRenderer = (): TopDownWorldMapRenderer => {
  if (!worldMapRendererInst) {
    worldMapRendererInst = new TopDownWorldMapRenderer({
      renderer,
      scene,
      sunLight,
      hemiLight,
      extraHiddenObjects: [
        player.group,
        ...dogActors.map((d) => d.group),
        ...villagerActors.map((v) => v.group)
      ],
      setMapCaptureMode: (capturing) => world.setMapCaptureMode(capturing)
    });
    for (const fn of mapReadyPending) worldMapRendererInst.onSnapshotReady(fn);
    mapReadyPending.clear();
  }
  return worldMapRendererInst;
};

const bootMetrics: Record<string, number> = {
  scriptStartMs: Math.round(BOOT_T0),
  worldBuiltMs: Math.round(performance.now() - BOOT_T0)
};
(window as unknown as { __bootMetrics?: Record<string, number> }).__bootMetrics = bootMetrics;

const scheduleIdle = (fn: () => void, delayMs = 2000) => {
  window.setTimeout(() => {
    const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => void })
      .requestIdleCallback;
    if (ric) ric(fn, { timeout: 2500 });
    else fn();
  }, delayMs);
};

world.ready.then(() => {
  bootMetrics.terrainReadyMs = Math.round(performance.now() - BOOT_T0);
  if (worldMapRendererInst) {
    worldMapRendererInst.markDirty();
    worldMapRendererInst.schedulePrewarm(160);
  }
});

let initialTexturesLogged = false;
THREE.DefaultLoadingManager.onLoad = () => {
  if (!initialTexturesLogged) {
    initialTexturesLogged = true;
    bootMetrics.coreAssetsLoadedMs = Math.round(performance.now() - BOOT_T0);
    // Warm aerial map gently once idle AFTER gameplay is already smooth at 60fps
    scheduleIdle(() => {
      const mr = getWorldMapRenderer();
      mr.markDirty();
      mr.schedulePrewarm(200);
    }, 2400);
  } else if (worldMapRendererInst) {
    worldMapRendererInst.markDirty();
    worldMapRendererInst.schedulePrewarm(240);
  }
};

let bonfireActive = false;
let packWaitMode = false;
let lastMapGeomSignature = '';
let activeBuilding: BuildingId | null = null;
let outdoorReturnPos = { x: -43.5, z: 2.0 };
let buildingTransitionBusy = false;
let doorExitGraceTimer = 0;
let fetchThrowCooldown = 0;
let lastFetchFullToastTime = -10;
let fetchStreakCount = 0;
let fetchStreakExpiresAt = 0;
let lastFetchDogId: string | null = null;
let celebrationZoomPulse = 0;
let activePepBuff: {
  label: string;
  expiresAt: number;
  speedMult: number;
  forageMult: number;
  warmthMult: number;
  treasureRangeMult: number;
  creekMaster?: boolean;
} | null = null;
let stepDistAccum = 0;
let lastDuckQuackTime = -10;
let lastCampfireCrackleTime = -10;
let nextAmbientBarkAllowedAt = 5.5;
let activeBarkBusyUntil = 0;
let lastAnyBarkTime = 0;
let nextIdleBarkDelay = 30 + Math.random() * 14;
let ridgeSlabWeighted = false;
let prevRidgeSlabWeighted = false;
const playerTrail: { x: number; z: number }[] = [{ x: -43.5, z: 2.0 }];

const projectWorldToScreen = (wx: number, wy: number, wz: number): { sx: number; sy: number } => {
  camera.updateMatrixWorld();
  const v = new THREE.Vector3(wx, wy, wz).project(camera);
  return {
    sx: (v.x * 0.5 + 0.5) * window.innerWidth,
    sy: (-v.y * 0.5 + 0.5) * window.innerHeight
  };
};

const getActiveWarmthMult = () => (activePepBuff && elapsed < activePepBuff.expiresAt ? activePepBuff.warmthMult : 1.0);
const getActiveSpeedMult = () => (activePepBuff && elapsed < activePepBuff.expiresAt ? activePepBuff.speedMult : 1.0);
const getActiveForageMult = () => (activePepBuff && elapsed < activePepBuff.expiresAt ? activePepBuff.forageMult : 1);
const getActiveTreasureRangeMult = () =>
  activePepBuff && elapsed < activePepBuff.expiresAt ? activePepBuff.treasureRangeMult : 1.0;

const checkAndCelebrateRankUp = () => {
  const rankUp = state.consumePendingRankUp();
  if (!rankUp) return;
  cozyAudio.playRankFanfare();
  celebrationZoomPulse = 0.85;
  hud.showRankUpBanner(rankUp.rank, rankUp.title, rankUp.perk);
  world.spawnBurstParticles(new THREE.Vector3(player.x, player.y + 1.2, player.z), 0xffe066, 28);
  state.getWalkingPack().forEach((d, idx) => {
    const da = dogActorMap.get(d.id);
    if (!da) return;
    da.playHappy(1.8);
    window.setTimeout(() => {
      da.triggerBark({ lookAtX: player.x, showBubble: false });
      cozyAudio.playBark(d.barkPitch, 'playful_double', 0.88);
    }, 180 + idx * 160);
  });
};

const awardWorldVisualReward = (
  kind: 'warmth' | 'renown',
  amount: number,
  wx: number,
  wy: number,
  wz: number,
  floatText?: string,
  variant: 'gold' | 'heart' | 'sage' = 'gold'
) => {
  const { sx, sy } = projectWorldToScreen(wx, wy, wz);
  if (amount > 0) hud.spawnFlyingRewards(kind, amount, sx, sy);
  if (floatText) hud.spawnWorldFloatText(floatText, sx, sy - 16, variant);
  checkAndCelebrateRankUp();
};

const placeDogSafely = (
  actor: DogActor,
  rawX: number,
  rawZ: number,
  fallbackX: number,
  fallbackZ: number,
  indoorId: BuildingId | null
) => {
  const blockedFn = indoorId
    ? (x: number, z: number) => interiors.isBlocked(indoorId, x, z)
    : (x: number, z: number) => world.isBlocked(x, z, state.save.bridgeRepaired, state.save.puzzles);
  const safe = findNearestWalkable(rawX, rawZ, blockedFn, fallbackX, fallbackZ);
  actor.x = safe.x;
  actor.z = safe.z;
  actor.vx = 0;
  actor.vz = 0;
  const gY = indoorId ? 0 : world.getGroundHeight(safe.x, safe.z, state.save.bridgeRepaired, state.save.puzzles);
  actor.y = gY;
  actor.group.position.set(safe.x, gY, safe.z);
  actor.clearPath();
};

const resetPlayerTrail = (x: number, z: number) => {
  playerTrail.length = 0;
  playerTrail.push({ x, z });
  for (const da of dogActors) {
    da.cancelDistraction(dogActors);
    da.clearPath();
  }
};

const syncWorldFromState = () => {
  const { current } = getTownRank(state.save.renown);
  const effectiveRank = Math.max(current.rank, state.save.worldFlags.lanternConservatory ? 3 : 1);
  world.setTownProgress(effectiveRank, state.save.bridgeRepaired, state.save.placedYardProps, state.save.puzzles);
  world.syncDailyTreasures(state.save.day, state.save.claimedTreasuresToday ?? []);
  world.setFestivalActive(Boolean(getFestivalForDate(state.save.season, state.save.day)));
  sanctuaryGrid.syncFromSave(state.save);
  const hasClaimableReq = TOWN_REQUESTS.some(
    (r) => !state.save.completedRequests.includes(r.id) && r.check(state.save)
  );
  world.setNoticeBoardAlert(hasClaimableReq);
  interiors.syncFromSave(state.save);

  // Only asynchronously refresh the aerial map for major aerial landmarks (Covered Bridge, Yard Props, Season)
  // — NEVER stalls gameplay when digging brambles, fixing windmill, or interacting with puzzles!
  const mapSig = `${state.getSeason()}|${state.save.bridgeRepaired ? 1 : 0}|${state.save.placedYardProps.join(',')}`;
  if (mapSig !== lastMapGeomSignature) {
    lastMapGeomSignature = mapSig;
    world.respawnSeasonalForage(state.getSeason(), state.save.worldFlags.lanternConservatory);
    if (worldMapRendererInst) {
      worldMapRendererInst.markDirty();
      worldMapRendererInst.schedulePrewarm(320);
    }
  }

  for (const rs of world.relicSpots) {
    const alreadyFound = state.save.foundRelics.includes(rs.id);
    const locked = Boolean(rs.requiresBridge && !state.save.bridgeRepaired);
    rs.group.visible = !alreadyFound && !locked;
  }

  // Sync herd ducks if already herded in saved state (count-based so out-of-order herding never steals unherded ducks!)
  let herdedInWorld = world.herdDucks.filter((d) => d.herded).length;
  for (let idx = 0; idx < world.herdDucks.length && herdedInWorld < state.save.puzzles.ducksHerded; idx++) {
    const d = world.herdDucks[idx];
    if (!d.herded) {
      d.herded = true;
      d.setSwimming(true);
      d.x = 24 + Math.cos(idx * 1.5) * 2.2;
      d.z = 72 + Math.sin(idx * 1.5) * 2.2;
      d.group.position.set(d.x, 0.06, d.z);
      herdedInWorld++;
    }
  }

  // Ensure matched dogs spawn beside their villagers AND unmatched Sanctuary dogs never strand off-map or at strayPos!
  let sanctuaryIdx = 0;
  for (const da of dogActors) {
    const ds = state.save.dogs[da.def.id];
    if (!ds?.rescued || ds.inWalkingPack) continue;
    if (ds.matchedVillagerId) {
      const vDef = VILLAGER_DEFS.find((v) => v.id === ds.matchedVillagerId);
      if (vDef && Math.hypot(da.x - vDef.pos.x, da.z - vDef.pos.z) > 6.5) {
        da.anchorToVillager(vDef.pos.x, vDef.pos.z);
      }
    } else if (da.x > 170 || Math.hypot(da.x + 43.5, da.z - 2) > 22) {
      placeDogSafely(da, -44.5 + (sanctuaryIdx % 3) * 2.2, 1.5 + Math.floor(sanctuaryIdx / 3) * 2.0, -43.5, 2.0, null);
      sanctuaryIdx++;
    }
  }
  checkAndCelebrateRankUp();
};

// ── 3. HUD & TWO-CHANNEL GAMEPLAY CALLBACKS ──────────────────────────────────
const petDogById = (dogId: string) => {
  const actor = dogActorMap.get(dogId);
  const res = state.petDog(dogId, getActiveWarmthMult());
  if (!actor || !res.name) return;
  player.playPetPose(actor.x, 0.9);
  actor.playHappy(1.5);
  actor.triggerBark({ lookAtX: player.x, showBubble: false });
  cozyAudio.playBark(actor.def.barkPitch, actor.def.barkPitch >= 1.25 ? 'yip' : 'woof');
  lastAnyBarkTime = elapsed;
  activeBarkBusyUntil = elapsed + 0.7;
  cozyAudio.playHeartChime();
  actor.showEmote('❤️', 1.6);
  world.spawnBurstParticles(new THREE.Vector3(actor.x, actor.y + 0.7, actor.z), 0xff8a7a, 10);

  if (res.boosted) {
    awardWorldVisualReward('warmth', res.warmth, actor.x, actor.y + 1.2, actor.z, `❤️ +${res.warmth} ✨`, 'heart');
    hud.pushToast(`❤️ ${res.name} +1 Heart (+${res.warmth} ✨)`);
  } else {
    const { sx, sy } = projectWorldToScreen(actor.x, actor.y + 1.2, actor.z);
    hud.spawnWorldFloatText('❤️', sx, sy - 10, 'heart');
    hud.pushToast(`❤️ ${res.name}`);
  }

  // Pack Harmony Celebration: petting every walking packmate today (2+ dogs) triggers a chorus bonus!
  const pack = state.getWalkingPack();
  if (
    pack.length >= 2 &&
    !state.save.dailyClaimed.pack_harmony &&
    pack.every((d) => state.save.dogs[d.id]?.pettedToday)
  ) {
    state.save.dailyClaimed.pack_harmony = true;
    const harmMult =
      (hasSkillPerk(state.save, 'pack_harmony_pro') ? 1.3 : 1.0) *
      (hasSkillPerk(state.save, 'sanctuary_bond') ? 1.3 : 1.0);
    const bonus = Math.round(10 * harmMult * getActiveWarmthMult());
    state.save.warmth += bonus;
    awardSkillXp(state.save, 'rescue', 20);
    state.persist();
    cozyAudio.playRescueFanfare();
    awardWorldVisualReward('warmth', bonus, player.x, player.y + 1.6, player.z, `❤️ PACK HARMONY! +${bonus} ✨`, 'heart');
    hud.pushToast(`❤️ Pack Harmony! Every walking dog feels loved (+${bonus} ✨)`);
    pack.forEach((d, idx) => {
      const da = dogActorMap.get(d.id);
      if (!da) return;
      da.playHappy(1.6);
      da.showEmote('💛', 1.8);
      window.setTimeout(() => {
        cozyAudio.playBark(d.barkPitch, d.barkPitch >= 1.25 ? 'yip' : 'woof', 0.85);
      }, 150 + idx * 140);
    });
  }
};

const petNearestPackDog = () => {
  // Smart world petting: pet ANY nearby rescued dog (walking pack, matched villager dog, OR Sanctuary yard dog!),
  // gently prioritizing un-petted nearby packmates so Pack Harmony feels effortless!
  const candidates: { id: string; dist: number; unpetted: boolean; walking: boolean }[] = [];
  for (const da of dogActors) {
    const st = state.save.dogs[da.def.id];
    if (!st?.rescued) continue;
    if (activeBuilding && !st.inWalkingPack) continue;
    const dist = Math.hypot(da.x - player.x, da.z - player.z);
    if (dist <= 5.5 || st.inWalkingPack) {
      candidates.push({ id: da.def.id, dist, unpetted: !st.pettedToday, walking: st.inWalkingPack });
    }
  }
  if (candidates.length === 0) return;
  candidates.sort((a, b) => {
    const aNearUnpetted = a.dist <= 5.2 && a.unpetted ? 0 : 1;
    const bNearUnpetted = b.dist <= 5.2 && b.unpetted ? 0 : 1;
    if (aNearUnpetted !== bNearUnpetted) return aNearUnpetted - bNearUnpetted;
    return a.dist - b.dist;
  });
  petDogById(candidates[0].id);
};

const applyTreatPepBuff = (treatId: TreatId) => {
  const rec = TREAT_RECIPES.find((r) => r.id === treatId);
  if (!rec) return;
  const satchelTier = state.save.gearTiers.satchel ?? 0;
  const baseDur = [45, 55, 65, 80, 100][satchelTier] ?? 45;
  const chefMult = hasSkillPerk(state.save, 'trail_chef') ? 1.5 : 1.0;
  const dur = Math.round((treatId === 'clover_nectar_chew' ? Math.max(60, baseDur) : baseDur) * chefMult);

  if (treatId === 'oat_honey_biscuit') {
    activePepBuff = { label: rec.buffLabel, expiresAt: elapsed + dur, speedMult: 1.18, forageMult: 1, warmthMult: 1.0, treasureRangeMult: 1.0 };
  } else if (treatId === 'apple_cinnamon_crunch') {
    activePepBuff = { label: rec.buffLabel, expiresAt: elapsed + dur, speedMult: 1.04, forageMult: 2, warmthMult: 1.0, treasureRangeMult: 1.0 };
  } else if (treatId === 'crispy_creek_chew') {
    activePepBuff = { label: rec.buffLabel, expiresAt: elapsed + dur, speedMult: 1.04, forageMult: 1, warmthMult: 1.0, treasureRangeMult: 2.0 };
  } else if (treatId === 'pumpkin_peanut_heart') {
    activePepBuff = { label: rec.buffLabel, expiresAt: elapsed + dur, speedMult: 1.0, forageMult: 1, warmthMult: 1.5, treasureRangeMult: 1.0 };
  } else if (treatId === 'clover_nectar_chew') {
    state.save.dailyLuck = Math.min(1.38, Number((state.save.dailyLuck + 0.15).toFixed(2)));
    activePepBuff = { label: rec.buffLabel, expiresAt: elapsed + dur, speedMult: 1.08, forageMult: 1, warmthMult: 1.5, treasureRangeMult: 1.25 };
  } else if (treatId === 'smoked_sprat_jerky') {
    activePepBuff = { label: rec.buffLabel, expiresAt: elapsed + dur, speedMult: 1.06, forageMult: 1, warmthMult: 1.15, treasureRangeMult: 2.0, creekMaster: true };
  } else {
    // warm_bakery_pretzel & starlight_biscuit
    activePepBuff = { label: rec.buffLabel, expiresAt: elapsed + dur, speedMult: 1.18, forageMult: 1, warmthMult: 1.5, treasureRangeMult: 1.35 };
    for (const d of state.getWalkingPack()) dogActorMap.get(d.id)?.triggerZoomies();
  }
  hud.setActivePepBuff(activePepBuff.label, dur);
};

const tossPackTreatAction = () => {
  if (buildingTransitionBusy) return;
  const pack = state.getWalkingPack();
  if (pack.length === 0) {
    hud.pushToast('🐾 Bring a dog along to share treats!');
    return;
  }
  const treatId = state.getSelectedTreat();
  const qty = state.save.treats[treatId] ?? 0;
  const rec = TREAT_RECIPES.find((r) => r.id === treatId) ?? TREAT_RECIPES[0];
  if (qty <= 0) {
    hud.pushToast('🧁 Out of treats! Bake more at your Brick Oven (×2) or Maren’s Bakery (×3)!');
    return;
  }
  if (world.tossedTreat.active) {
    hud.pushToast('🦴 A treat is already on its way to your pack!');
    return;
  }
  packWaitMode = false;
  hud.packWaitMode = false;

  const isBlockedNow = activeBuilding
    ? (x: number, z: number) => interiors.isBlocked(activeBuilding!, x, z)
    : (x: number, z: number) => world.isBlocked(x, z, state.save.bridgeRepaired, state.save.puzzles);
  const gY = activeBuilding ? 0 : world.getGroundHeight(player.x, player.z, state.save.bridgeRepaired, state.save.puzzles);
  const tossed = world.tossTreat(player.x, player.z, player.lookDirX, player.lookDirZ, gY, treatId, rec.icon, isBlockedNow);
  if (!tossed) return;

  // Prefer a walking dog whose favorite treat matches, else closest walking dog!
  let pickDog: DogActor | null = null;
  let bestScore = Infinity;
  for (const d of pack) {
    const da = dogActorMap.get(d.id);
    if (!da) continue;
    const dist = Math.hypot(da.x - tossed.x, da.z - tossed.z);
    const favBonus = d.favoriteTreat === treatId || treatId === 'warm_bakery_pretzel' ? -3.5 : 0;
    if (dist + favBonus < bestScore) {
      bestScore = dist + favBonus;
      pickDog = da;
    }
  }
  if (pickDog) {
    tossed.assignedDogId = pickDog.def.id;
    pickDog.cancelDistraction(dogActors);
    pickDog.showEmote('😋', 1.6);
  }
  cozyAudio.playBoing();
  player.playHappyPose(0.5);
};

const enterBuilding = (id: BuildingId, immediate = false) => {
  if (buildingTransitionBusy || activeBuilding === id) return;
  const bDef = BUILDING_DEFS.find((b) => b.id === id);
  if (!bDef) return;
  keys.clear();
  standUpFromBench(false);
  if (bonfireActive) {
    bonfireActive = false;
    hud.bonfireActive = false;
  }
  world.clearFetchBall();
  world.clearTossedTreat();
  outdoorReturnPos = { x: bDef.exitPos.x, z: bDef.exitPos.z };
  cozyAudio.playDoorEnter();

  const applyEnter = () => {
    activeBuilding = id;
    state.recordVisitedBuilding(id);
    interiors.setActiveBuilding(id);
    interiors.syncFromSave(state.save);
    const info = interiors.getRoomInfo(id);
    player.x = info.spawnX;
    player.z = info.spawnZ;
    player.y = 0;
    player.lookDirX = 0;
    player.lookDirZ = -1;
    player.group.position.set(player.x, 0, player.z);

    // Bring walking pack cozily inside onto guaranteed walkable floor spots!
    state.getWalkingPack().forEach((d, idx) => {
      const a = dogActorMap.get(d.id);
      if (a) {
        placeDogSafely(
          a,
          info.spawnX + (idx % 2 === 0 ? -1.35 : 1.35),
          info.spawnZ - 0.55 - Math.floor(idx / 2) * 0.75,
          info.spawnX,
          info.spawnZ,
          id
        );
      }
    });
    resetPlayerTrail(player.x, player.z);

    camTarget.set(
      THREE.MathUtils.lerp(info.centerX, player.x, 0.34),
      0.85,
      THREE.MathUtils.lerp(info.centerZ + 0.55, player.z, 0.4)
    );
    camera.position.copy(camTarget).add(indoorCamOffset);
    camera.lookAt(camTarget);
    doorExitGraceTimer = 0.85;
    buildingTransitionBusy = false;
    hud.renderHUD();
    hud.pushToast(`${bDef.icon} ${bDef.name}`);
  };

  if (immediate) {
    applyEnter();
  } else {
    buildingTransitionBusy = true;
    hud.flashDoorFade(applyEnter);
  }
};

const exitBuilding = (immediate = false) => {
  if (!activeBuilding || buildingTransitionBusy) return;
  keys.clear();
  const exitingBld = BUILDING_DEFS.find((b) => b.id === activeBuilding);
  if (exitingBld) {
    outdoorReturnPos = { x: exitingBld.exitPos.x, z: exitingBld.exitPos.z };
  }
  world.clearTossedTreat();
  cozyAudio.playDoorExit();

  const applyExit = () => {
    activeBuilding = null;
    interiors.setActiveBuilding(null);
    player.x = outdoorReturnPos.x;
    player.z = outdoorReturnPos.z;
    player.lookDirX = 0;
    player.lookDirZ = 1;
    const gY = world.getGroundHeight(player.x, player.z, state.save.bridgeRepaired, state.save.puzzles);
    player.y = gY;
    player.group.position.set(player.x, gY, player.z);

    state.getWalkingPack().forEach((d, idx) => {
      const a = dogActorMap.get(d.id);
      if (a) {
        placeDogSafely(
          a,
          player.x + (idx % 2 === 0 ? -1.5 : 1.5),
          player.z + 1.15 + Math.floor(idx / 2) * 0.9,
          player.x,
          player.z,
          null
        );
      }
    });
    resetPlayerTrail(player.x, player.z);

    camTarget.set(player.x, 0.85 + gY, player.z);
    camera.position.copy(camTarget).add(baseCamOffset);
    camera.lookAt(camTarget);
    doorExitGraceTimer = 0.65;
    buildingTransitionBusy = false;
    hud.renderHUD();
  };

  if (immediate) {
    applyExit();
  } else {
    buildingTransitionBusy = true;
    hud.flashDoorFade(applyExit);
  }
};

const throwFetchBallAction = () => {
  if (activeBuilding) {
    hud.pushToast('🎾 Step outside into the meadow to play Fetch!');
    return;
  }
  if (fetchThrowCooldown > 0) return;
  const pack = state.getWalkingPack();
  if (pack.length === 0) {
    hud.pushToast('🐾 Bring a dog along to play Fetch!');
    return;
  }
  const activeCount = world.getActiveFetchBallCount();
  if (activeCount >= pack.length) {
    const nowSec = performance.now() * 0.001;
    if (nowSec - lastFetchFullToastTime > 1.4) {
      lastFetchFullToastTime = nowSec;
      hud.pushToast(
        pack.length === 1
          ? '🎾 Your dog is already chasing the ball!'
          : `🎾 All ${pack.length} dogs already have a ball!`
      );
    }
    return;
  }
  packWaitMode = false;
  hud.packWaitMode = false;
  fetchThrowCooldown = 0.18;
  const gY = world.getGroundHeight(player.x, player.z, state.save.bridgeRepaired, state.save.puzzles);
  const isBlockedOut = (x: number, z: number) => world.isBlocked(x, z, state.save.bridgeRepaired, state.save.puzzles);
  const ball = world.throwFetchBall(player.x, player.z, player.lookDirX, player.lookDirZ, gY, pack.length, isBlockedOut);
  if (!ball) return;
  const toyTier = state.save.gearTiers.fetch_toy ?? 0;
  if (toyTier > 0) {
    const speedBoost = 1 + toyTier * 0.1;
    ball.vx *= speedBoost;
    ball.vz *= speedBoost;
  }
  if (toyTier >= 4) {
    for (const d of pack) dogActorMap.get(d.id)?.triggerZoomies();
  }

  // Assign the newly thrown ball immediately to the closest free walking dog!
  const busyDogs = new Set<string>();
  for (const b of world.fetchBalls) {
    if (!b.active || b.id === ball.id) continue;
    if (b.carriedByDogId) busyDogs.add(b.carriedByDogId);
    if (b.assignedDogId) busyDogs.add(b.assignedDogId);
  }
  let bestDog: DogActor | null = null;
  let bestDist = Infinity;
  for (const d of pack) {
    if (busyDogs.has(d.id)) continue;
    const da = dogActorMap.get(d.id);
    if (!da) continue;
    const dist = Math.hypot(da.x - ball.x, da.z - ball.z);
    if (dist < bestDist) {
      bestDist = dist;
      bestDog = da;
    }
  }
  if (bestDog) {
    ball.assignedDogId = bestDog.def.id;
    bestDog.cancelDistraction(dogActors);
    bestDog.showEmote('🎾', 1.4);
  }

  cozyAudio.playBoing();
  player.playHappyPose(0.55);
  player.showEmote('🎾', 1.1);
  const nowActive = world.getActiveFetchBallCount();
  hud.pushToast(pack.length > 1 ? `🎾 Fetch! (${nowActive}/${pack.length})` : '🎾 Fetch!');
};

const whistlePack = () => {
  packWaitMode = false;
  hud.packWaitMode = false;
  cozyAudio.playWhistle();
  player.playHappyPose(1.05);
  player.showEmote('🎵', 1.3);
  const pack = state.getWalkingPack();
  const isBlockedCur = activeBuilding
    ? (x: number, z: number) => interiors.isBlocked(activeBuilding!, x, z)
    : (x: number, z: number) => world.isBlocked(x, z, state.save.bridgeRepaired, state.save.puzzles);
  pack.forEach((d, idx) => {
    const a = dogActorMap.get(d.id);
    if (!a) return;
    a.cancelDistraction(dogActors);
    a.showEmote('🐾', 1.3);
    a.playHappy(0.8);
    const safeGoal = findNearestWalkable(
      player.x + Math.cos(idx * 1.6) * 1.6,
      player.z + Math.sin(idx * 1.6) * 1.2,
      isBlockedCur,
      player.x,
      player.z
    );
    a.sendToAction(safeGoal.x, safeGoal.z, 1.4);
    window.setTimeout(() => {
      a.triggerBark({ lookAtX: player.x, showBubble: false });
      cozyAudio.playBark(d.barkPitch, d.barkPitch >= 1.25 ? 'yip' : 'woof', 0.92);
    }, 100 + idx * 135);
    lastAnyBarkTime = elapsed;
    activeBarkBusyUntil = elapsed + 1.1;
  });
  // Whistle upgrades (Starter -> Starlight) boost duck herding, buried mound pings, & chorus Energy!
  const whistleTier = state.save.gearTiers.whistle ?? 0;
  if (!activeBuilding) {
    const duckRadius = whistleTier >= 2 ? 21 : whistleTier >= 1 ? 17.5 : 14;
    const duckForce = whistleTier >= 2 ? 6.2 : whistleTier >= 1 ? 5.4 : 4.5;
    let nudged = false;
    for (const duck of world.herdDucks) {
      if (duck.herded) continue;
      if (Math.hypot(duck.x - player.x, duck.z - player.z) < duckRadius) {
        const toPondX = 24 - duck.x;
        const toPondZ = 72 - duck.z;
        const pd = Math.max(0.1, Math.hypot(toPondX, toPondZ));
        duck.vx += (toPondX / pd) * duckForce;
        duck.vz += (toPondZ / pd) * duckForce;
        nudged = true;
      }
    }
    if (nudged) cozyAudio.playQuack();
    if (whistleTier >= 1) {
      const pingRange = whistleTier >= 4 ? 36 : whistleTier >= 2 ? 20 : 12;
      let pinged = 0;
      for (const dtNode of world.dailyTreasures) {
        if (!dtNode.activeToday || dtNode.claimed) continue;
        if (Math.hypot(dtNode.x - player.x, dtNode.z - player.z) <= pingRange) {
          dtNode.alerted = true;
          world.spawnBurstParticles(new THREE.Vector3(dtNode.x, 0.5, dtNode.z), 0xffe478, 8);
          pinged++;
        }
      }
      if (pinged > 0) hud.pushToast(`📯 Whistle shimmered ${pinged} nearby buried treasure${pinged > 1 ? 's' : ''}!`);
    }
  }
  if (whistleTier >= 3 && !state.save.dailyClaimed.whistle_pep) {
    state.save.dailyClaimed.whistle_pep = true;
    restorePep(state.save, 6);
    state.persist();
    hud.pushToast('📯 Starlight Whistle chorus restored +6 ⚡ Energy!');
  }
  hud.renderHUD();
};

const triggerScentRibbon = () => {
  const tracker = state.hasTalentInPack('tracker');
  if (!tracker) {
    hud.pushToast('Needs Maple or Barnaby (Tracker)');
    return;
  }
  const actor = dogActorMap.get(tracker.id);
  if (!actor) return;
  cozyAudio.playBark(tracker.barkPitch);
  cozyAudio.playHeartChime();
  actor.playSniff(1.8);
  actor.showEmote('👃', 2.2);

  const candidates: { pos: THREE.Vector3; label: string }[] = [];
  for (const d of DOG_DEFS) {
    if (!state.save.dogs[d.id].rescued && (!d.requiresBridge || state.save.bridgeRepaired)) {
      candidates.push({ pos: new THREE.Vector3(d.strayPos.x, 0.5, d.strayPos.z), label: d.defaultName });
    }
  }
  if (candidates.length === 0) {
    for (const r of RELIC_DEFS) {
      if (!state.save.foundRelics.includes(r.id) && (!r.requiresBridge || state.save.bridgeRepaired)) {
        candidates.push({ pos: new THREE.Vector3(r.pos.x, 0.5, r.pos.z), label: r.name });
      }
    }
  }
  if (candidates.length === 0) {
    for (const dtNode of world.dailyTreasures) {
      if (dtNode.activeToday && !dtNode.claimed) {
        candidates.push({ pos: new THREE.Vector3(dtNode.x, 0.5, dtNode.z), label: dtNode.label });
      }
    }
  }
  if (candidates.length === 0) {
    hud.pushToast('✨ All strays, relics & today’s treasures found!');
    return;
  }
  const from = new THREE.Vector3(actor.x, 0.6, actor.z);
  candidates.sort((a, b) => a.pos.distanceTo(from) - b.pos.distanceTo(from));
  world.spawnScentRibbon(from, candidates[0].pos);
  hud.pushToast(`👃 Scent → ${candidates[0].label}`);
};

const startBonfireGathering = () => {
  bonfireActive = true;
  hud.bonfireActive = true;
  player.x = 1.0;
  player.z = 5.0;
  player.sittingBenchId = null;
  hud.sittingLabel = null;
  const msgs = state.recordBonfireGathering();
  world.stokeCampfire();
  cozyAudio.playCampfireCrackle(true);
  cozyAudio.playRescueFanfare();
  world.spawnBurstParticles(new THREE.Vector3(1, 0.8, 2), 0xffc857, 26);
  awardWorldVisualReward('renown', 30, 1, 1.2, 2, '🔥 BONFIRE! +30 ★', 'gold');
  awardWorldVisualReward('warmth', 25, 1, 0.9, 2);
  hud.pushToast('🔥 Twilight Bonfire Gathering lit! (+30 ★, +25 ✨)');
  for (const m of msgs) hud.pushToast(m);
  hud.renderHUD();
};

const endBonfireGathering = () => {
  bonfireActive = false;
  hud.bonfireActive = false;
  cozyAudio.playClick();
  hud.pushToast('✨ Bonfire gathering wound down.');
  hud.renderHUD();
};

const hud = new HudController(hudRoot, state, {
  onWhistle: whistlePack,
  onTogglePackWait() {
    packWaitMode = !packWaitMode;
    hud.packWaitMode = packWaitMode;
    cozyAudio.playClick();
    hud.pushToast(packWaitMode ? '✋ Pack staying' : '🐾 Pack following');
    hud.renderHUD();
  },
  onPetNearestPack: petNearestPackDog,
  onTossTreat: tossPackTreatAction,
  onScentTrack: triggerScentRibbon,
  onThrowFetch: throwFetchBallAction,
  onToggleWeather() {
    const w = state.toggleWeather();
    cozyAudio.playClick();
    if (w === 'rain') {
      for (const rainDogId of ['puddles', 'pippin']) {
        const d = dogActorMap.get(rainDogId);
        if (d && state.save.dogs[rainDogId]?.rescued) d.triggerZoomies();
      }
    }
  },
  onCycleTimePhase() {
    const order: TimePhase[] = ['morning', 'afternoon', 'golden', 'twilight'];
    state.setTimePhase(order[(order.indexOf(state.getTimePhase()) + 1) % order.length]);
    cozyAudio.playClick();
  },
  onEndBonfire: endBonfireGathering,
  onSetSeason(season: SeasonType) {
    state.setSeason(season);
    cozyAudio.playSeasonChime();
    hud.pushToast(`${SEASON_META[season].label} arrived!`);
  },
  onSetGraphicsQuality: (quality) => applyGraphicsQuality(quality),
  getGraphicsQuality: () => graphicsQuality,
  onTogglePostcard() {
    cozyAudio.playClick();
    hud.setPostcardMode(!hud.postcardMode);
  },
  onPostcardPose() {
    const pack = state.getWalkingPack();
    const blockedNow = activeBuilding
      ? (x: number, z: number) => interiors.isBlocked(activeBuilding!, x, z)
      : (x: number, z: number) => world.isBlocked(x, z, state.save.bridgeRepaired, state.save.puzzles);
    player.playHappyPose(2.4);
    player.showEmote('📸', 1.8);
    pack.forEach((d, idx) => {
      const da = dogActorMap.get(d.id);
      if (!da) return;
      const spread = pack.length === 1 ? 0 : (idx / (pack.length - 1) - 0.5) * 2.6;
      const safe = findNearestWalkable(
        player.x + spread,
        player.z + 1.05 + Math.abs(spread) * 0.12,
        blockedNow,
        player.x,
        player.z
      );
      da.poseForPostcard(safe.x, safe.z);
      window.setTimeout(() => {
        cozyAudio.playBark(d.barkPitch, d.barkPitch >= 1.25 ? 'yip' : 'woof', 0.85);
      }, 90 + idx * 110);
    });
    cozyAudio.playHeartChime();
    hud.pushToast('🐾 Say Cheese!');
  },
  onCapturePostcard() {
    cozyAudio.playShutter();
    composerHandle.composer.render();
    const out = document.createElement('canvas');
    out.width = canvas.width;
    out.height = canvas.height;
    const ctx = out.getContext('2d')!;
    ctx.drawImage(canvas, 0, 0);
    const border = Math.round(Math.min(out.width, out.height) * 0.032);
    const bottom = Math.round(border * 3.1);
    ctx.fillStyle = '#fffaf0';
    ctx.fillRect(0, 0, out.width, border);
    ctx.fillRect(0, 0, border, out.height);
    ctx.fillRect(out.width - border, 0, border, out.height);
    ctx.fillRect(0, out.height - bottom, out.width, bottom);
    ctx.fillStyle = '#3f291e';
    ctx.font = `bold ${Math.max(16, Math.round(bottom * 0.36))}px monospace`;
    ctx.textAlign = 'center';
    ctx.fillText(`Cloverbrook · Day ${state.save.day} · Pack of ${state.getRescuedDogs().length}`, out.width / 2, out.height - bottom * 0.38);
    const link = document.createElement('a');
    link.download = `cloverbrook-day-${state.save.day}.png`;
    link.href = out.toDataURL('image/png');
    link.click();
    hud.pushToast('📸 Postcard saved');
  },
  onPetDog: petDogById,
  onRewardEarned(kind, amount, sx, sy) {
    hud.spawnFlyingRewards(kind, amount, sx, sy);
    checkAndCelebrateRankUp();
  },
  onStrayPackHello(dogId) {
    const stray = dogActorMap.get(dogId);
    const helper = state.hasTalentInPack('heartwarmer') ?? state.getWalkingPack()[0];
    const helperActor = helper ? dogActorMap.get(helper.id) : null;
    if (stray && helperActor) {
      helperActor.sendToAction(stray.x - 1.2, stray.z + 0.5, 1.8);
      helperActor.showEmote('💛', 1.8);
      stray.showEmote('🐾', 1.8);
    }
  },
  onRescueComplete(dogId, name) {
    const actor = dogActorMap.get(dogId);
    const announcements = state.finalizeRescue(dogId, name);
    cozyAudio.playRescueFanfare();
    celebrationZoomPulse = 0.72;
    player.playHappyPose(1.35);
    if (actor) {
      actor.showEmote('❤️', 2.2);
      actor.playHappy(1.8);
      actor.triggerZoomies();
      world.spawnBurstParticles(new THREE.Vector3(actor.x, 0.8, actor.z), 0xffd25a, 24);
      awardWorldVisualReward('renown', 30, actor.x, actor.y + 1.4, actor.z, `🎉 ${name} JOINED! +30 ★`, 'gold');
      awardWorldVisualReward('warmth', 22, actor.x, actor.y + 1.0, actor.z);
    }
    hud.pushToast(`🎉 ${name} joined your pack! (+30 ★, +22 ✨)`);
    for (const a of announcements) hud.pushToast(a);
  },
  onMatchVillager(dogId, villagerId) {
    const res = state.matchDogWithVillager(dogId, villagerId);
    if (!res.ok) return;
    const dName = state.save.dogs[dogId].name;
    const vDef = VILLAGER_DEFS.find((v) => v.id === villagerId)!;
    cozyAudio.playRescueFanfare();
    celebrationZoomPulse = 0.72;
    const da = dogActorMap.get(dogId);
    const vaLive = villagerActorMap.get(villagerId);
    if (da) {
      da.anchorToVillager(vaLive ? vaLive.x : vDef.pos.x, vaLive ? vaLive.z : vDef.pos.z);
      da.showEmote('❤️', 2.6);
      world.spawnBurstParticles(new THREE.Vector3(da.x, 0.7, da.z), 0xff8a7a, 18);
      awardWorldVisualReward('renown', 35, da.x, da.y + 1.3, da.z, `💛 FOREVER HOME! +35 ★`, 'heart');
      awardWorldVisualReward('warmth', 28, da.x, da.y + 0.9, da.z);
    }
    hud.pushToast(`💛 ${dName} moved in with ${vDef.name}! (+35 ★, +28 ✨)`);
    for (const a of res.announcements) hud.pushToast(a);
  },
  onStandFromBench() {
    standUpFromBench(true);
    hud.setContextPrompt(null);
  },
  onFastTravel(signpostId) {
    if (buildingTransitionBusy) return;
    const sp = SIGNPOSTS.find((s) => s.id === signpostId);
    if (!sp) return;
    if (activeBuilding) {
      activeBuilding = null;
      interiors.setActiveBuilding(null);
    }
    if (bonfireActive) {
      bonfireActive = false;
      hud.bonfireActive = false;
    }
    world.clearFetchBall();
    world.clearTossedTreat();
    player.x = sp.spawnPos.x;
    player.z = sp.spawnPos.z;
    player.sittingBenchId = null;
    hud.sittingLabel = null;
    // Bring walking pack cleanly alongside onto guaranteed walkable tiles (never inside campfires/lanterns)!
    state.getWalkingPack().forEach((d, idx) => {
      const a = dogActorMap.get(d.id);
      if (a) {
        placeDogSafely(
          a,
          sp.spawnPos.x + (idx % 2 === 0 ? -1.8 : 1.8),
          sp.spawnPos.z + 1.2 + Math.floor(idx / 2) * 1.1,
          sp.spawnPos.x,
          sp.spawnPos.z,
          null
        );
      }
    });
    camTarget.set(player.x, 0.85, player.z);
    camera.position.copy(camTarget).add(baseCamOffset);
    resetPlayerTrail(player.x, player.z);
    cozyAudio.playPorchBell();
    hud.pushToast(`🪧 Traveled to ${sp.label}`);
    hud.renderHUD();
  },
  onSolveWindmillGears() {
    if (state.fixWindmill()) {
      cozyAudio.playRescueFanfare();
      celebrationZoomPulse = 0.65;
      world.spawnBurstParticles(new THREE.Vector3(player.x, 1.3, player.z - 1.2), 0xffd966, 20);
      awardWorldVisualReward('renown', 15, player.x, 1.4, player.z - 1.0, '⚙️ ALIGNED! +15 ★', 'gold');
      awardWorldVisualReward('warmth', 15, player.x, 1.1, player.z - 1.0);
      hud.pushToast('🌬️ Gears aligned! Brambles parted around Maple outside!');
    }
  },
  onSolveWatermillSluice() {
    if (state.completeSluiceBalance()) {
      cozyAudio.playRescueFanfare();
      celebrationZoomPulse = 0.65;
      world.spawnBurstParticles(new THREE.Vector3(player.x, 1.2, player.z - 1.2), 0x8ce8ff, 20);
      awardWorldVisualReward('renown', 18, player.x, 1.4, player.z - 1.0, '💧 BALANCED! +18 ★', 'sage');
      awardWorldVisualReward('warmth', 16, player.x, 1.1, player.z - 1.0);
      hud.pushToast('🪨 Creek balanced! Stepping stones rose to Puddles’s Island!');
    }
  },
  onExitBuilding: () => exitBuilding(false),
  onConfirmSleep: () => sleepUntilMorning(),
  hasCreekMasterBuff: () => Boolean(activePepBuff && elapsed < activePepBuff.expiresAt && activePepBuff.creekMaster),
  getActiveBuilding: () => activeBuilding,
  getPlayerPos: () => (activeBuilding ? { x: outdoorReturnPos.x, z: outdoorReturnPos.z } : { x: player.x, z: player.z }),
  getWorldMapSnapshot: () => getWorldMapRenderer().getMapSnapshot(),
  onWorldMapReady: (fn) => {
    if (worldMapRendererInst) return worldMapRendererInst.onSnapshotReady(fn);
    mapReadyPending.add(fn);
    return () => mapReadyPending.delete(fn);
  }
});

const standUpFromBench = (playSound = false) => {
  if (!player.sittingBenchId) return;
  const bench = world.benches.find((b) => b.id === player.sittingBenchId);
  player.sittingBenchId = null;
  hud.sittingLabel = null;
  if (bench) {
    // Step cleanly forward off the bench seat onto guaranteed open ground!
    const stepZ = bench.z + 1.05;
    if (!world.isBlocked(bench.x, stepZ, state.save.bridgeRepaired, state.save.puzzles)) {
      player.x = bench.x;
      player.z = stepZ;
    }
  }
  if (playSound) cozyAudio.playClick();
};

state.subscribe(syncWorldFromState);
world.respawnSeasonalForage(state.getSeason(), state.save.worldFlags.lanternConservatory);
syncWorldFromState();

dayStartBus.subscribe((evt) => {
  warnedLate11pm = false;
  warnedCurfew1am = false;
  for (const fn of world.forageNodes) fn.collected = false;
  world.respawnSeasonalForage(evt.season, state.save.worldFlags.lanternConservatory);
  world.syncDailyTreasures(evt.day, state.save.claimedTreasuresToday ?? []);
  world.setFestivalActive(Boolean(evt.festivalId));
  sanctuaryGrid.syncFromSave(state.save);
  interiors.syncFromSave(state.save);
  for (const msg of evt.morningMessages.slice(0, 3)) {
    hud.pushToast(msg);
  }
});

function wakeUpInSanctuaryCottage(wasCurfew: boolean): void {
  const sanctuaryDef = BUILDING_DEFS.find((b) => b.id === 'sanctuary');
  outdoorReturnPos = sanctuaryDef
    ? { x: sanctuaryDef.exitPos.x, z: sanctuaryDef.exitPos.z }
    : { x: -46, z: -8.3 };
  activeBuilding = 'sanctuary';
  state.recordVisitedBuilding('sanctuary');
  interiors.setActiveBuilding('sanctuary');
  interiors.syncFromSave(state.save);

  const info = interiors.getRoomInfo('sanctuary');
  player.x = info.centerX - 2.65;
  player.z = info.centerZ - 1.25;
  player.y = 0;
  player.lookDirX = 0;
  player.lookDirZ = 1;
  player.group.position.set(player.x, 0, player.z);

  state.getWalkingPack().forEach((d, idx) => {
    const a = dogActorMap.get(d.id);
    if (a) {
      placeDogSafely(
        a,
        info.centerX + (idx % 2 === 0 ? -1.1 : 1.1),
        info.centerZ + 0.4 + Math.floor(idx / 2) * 0.9,
        info.spawnX,
        info.spawnZ,
        'sanctuary'
      );
      if (!wasCurfew && state.save.weather === 'rain' && (d.id === 'puddles' || d.id === 'pippin')) {
        a.playHappy(1.6);
      }
    }
  });
  resetPlayerTrail(player.x, player.z);

  camTarget.set(
    THREE.MathUtils.lerp(info.centerX, player.x, 0.34),
    0.85,
    THREE.MathUtils.lerp(info.centerZ + 0.55, player.z, 0.4)
  );
  currentOrthoH = 10.6;
  updateOrthoFrustum(currentOrthoH);
  camera.position.copy(camTarget).add(indoorCamOffset);
  camera.lookAt(camTarget);
  doorExitGraceTimer = 0.85;
  hud.updateLiveClock('sanctuary', sanctuaryDef ? `${sanctuaryDef.icon} ${sanctuaryDef.name}` : null);
}

function triggerCurfewPassOut(): void {
  if (curfewInProgress || buildingTransitionBusy) return;
  curfewInProgress = true;
  buildingTransitionBusy = true;
  keys.clear();
  if (hud.activeModal) hud.closeModal();
  if (hud.postcardMode) hud.setPostcardMode(false);
  if (player.sittingBenchId) standUpFromBench(false);

  hud.flashDoorFade(() => {
    world.clearFetchBall();
    world.clearTossedTreat();
    bonfireActive = false;
    hud.bonfireActive = false;
    state.startNewDay(true);

    // Gently escort the player & walking pack indoors beside Sanctuary Bed (rendering the cottage interior cleanly!)
    wakeUpInSanctuaryCottage(true);
    cozyAudio.playPorchBell();
    buildingTransitionBusy = false;
    curfewInProgress = false;
    hud.renderHUD();
  });
}

// Pre-compile every shader program in the valley once at startup (including initially-hidden landmarks,
// rain, bonfire, cosmetics & pooled particles) so NO interaction or unlock ever causes a mid-game compile hitch!
(() => {
  const hiddenMeshes: THREE.Object3D[] = [];
  scene.traverse((obj) => {
    if (!obj.visible && !(obj instanceof THREE.Light)) {
      hiddenMeshes.push(obj);
      obj.visible = true;
    }
  });
  renderer.compile(scene, camera);
  for (const obj of hiddenMeshes) obj.visible = false;
})();

// ── 4. INPUT & DIRECT MOUSE WORLD CLICK TARGETING ────────────────────────────
const keys = new Set<string>();
let crouchToggle = false;
let currentWorldTarget: ContextPromptInfo | null = null;
const raycaster = new THREE.Raycaster();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const mouseNdc = new THREE.Vector2();
let hoverWorldPos: THREE.Vector3 | null = null;

canvas.addEventListener('pointermove', (e) => {
  mouseNdc.x = (e.clientX / window.innerWidth) * 2 - 1;
  mouseNdc.y = -(e.clientY / window.innerHeight) * 2 + 1;
  raycaster.setFromCamera(mouseNdc, camera);
  const hit = new THREE.Vector3();
  if (raycaster.ray.intersectPlane(groundPlane, hit)) {
    hoverWorldPos = hit;
  }
});

canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || hud.isPausedByUI() || hud.postcardMode) return;
  cozyAudio.unlock();
  mouseNdc.x = (e.clientX / window.innerWidth) * 2 - 1;
  mouseNdc.y = -(e.clientY / window.innerHeight) * 2 + 1;
  raycaster.setFromCamera(mouseNdc, camera);
  const hit = new THREE.Vector3();
  if (!raycaster.ray.intersectPlane(groundPlane, hit)) return;

  // Click directly on a nearby world interactable (within reach of player!)
  const candidates = gatherWorldInteractables();
  let clicked: { d: number; info: ContextPromptInfo } | null = null;
  for (const c of candidates) {
    const clickDist = Math.hypot(c.info.worldX - hit.x, c.info.worldZ - hit.z);
    const playerDist = Math.hypot(c.info.worldX - player.x, c.info.worldZ - player.z);
    if (clickDist < 2.2 && playerDist <= c.reach + 1.4 && (!clicked || clickDist < clicked.d)) {
      clicked = { d: clickDist, info: c.info };
    }
  }
  if (clicked) {
    cozyAudio.playClick();
    clicked.info.action();
  }
});

// Right-click a pack dog directly to pet them!
canvas.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  if (hud.isPausedByUI() || hud.postcardMode) return;
  petNearestPackDog();
});

// Suppress browser/Playwright secondary keypress activation for Enter inside modals/postcard so Enter NEVER double-fires!
window.addEventListener(
  'keypress',
  (e) => {
    const tag = (e.target as HTMLElement)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    if ((hud.activeModal || hud.postcardMode) && e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
    }
  },
  true
);

window.addEventListener(
  'keydown',
  (e) => {
    const targetEl = e.target as HTMLElement | null;
    const tag = targetEl?.tagName;
    if (tag === 'TEXTAREA') return;
    if (tag === 'INPUT') {
      const inp = targetEl as HTMLInputElement;
      const kInp = e.key.toLowerCase();
      if (kInp === 'escape') {
        e.preventDefault();
        inp.blur();
        if (hud.activeModal) hud.closeModal();
      } else if (kInp === 'arrowup') {
        e.preventDefault();
        hud.handleGamepadModalNav(0, -1);
      } else if (kInp === 'arrowdown') {
        e.preventDefault();
        hud.handleGamepadModalNav(0, 1);
      } else if (kInp === 'arrowleft' && (inp.selectionStart ?? 0) === 0 && (inp.selectionEnd ?? 0) === 0) {
        e.preventDefault();
        hud.handleGamepadModalNav(-1, 0);
      } else if (kInp === 'arrowright' && (inp.selectionStart ?? 0) >= inp.value.length) {
        e.preventDefault();
        hud.handleGamepadModalNav(1, 0);
      } else if (kInp === 'enter') {
        e.preventDefault();
        e.stopPropagation();
        inp.blur();
        if (!e.repeat) hud.handleGamepadModalNav(0, 1);
      }
      return;
    }
    if (tag === 'SELECT') {
      const kSel = e.key.toLowerCase();
      if (kSel === 'escape') {
        e.preventDefault();
        (targetEl as HTMLSelectElement).blur();
        if (hud.activeModal) hud.closeModal();
      } else if (kSel === 'q' || kSel === '[') {
        e.preventDefault();
        if (!e.repeat) hud.handleGamepadTabSwitch(-1);
      } else if (kSel === 'f' || kSel === ']') {
        e.preventDefault();
        if (!e.repeat) hud.handleGamepadTabSwitch(1);
      } else if (kSel === 'arrowleft') {
        e.preventDefault();
        hud.handleGamepadModalNav(-1, 0);
      } else if (kSel === 'arrowright') {
        e.preventDefault();
        hud.handleGamepadModalNav(1, 0);
      } else if (kSel === 'arrowup') {
        e.preventDefault();
        hud.handleGamepadModalNav(0, -1);
      } else if (kSel === 'arrowdown') {
        e.preventDefault();
        hud.handleGamepadModalNav(0, 1);
      } else if (kSel === 'enter') {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) hud.handleGamepadModalConfirm();
      }
      return;
    }

    cozyAudio.unlock();
    const k = e.key.toLowerCase();
    keys.add(k);

    if (k === 'escape') {
      if (e.repeat) return;
      if (hud.postcardMode) hud.setPostcardMode(false);
      else if (hud.activeModal) hud.handleGamepadCancel();
      else if (player.sittingBenchId) {
        standUpFromBench(true);
      }
      return;
    }

    if (hud.activeModal) {
      if (
        (k === 'm' && (hud.activeModal === 'map' || hud.activeModal === 'signpost_map')) ||
        (k === 'j' && hud.activeModal === 'almanac') ||
        (k === 'i' && hud.activeModal === 'satchel') ||
        (k === 'n' && hud.activeModal === 'social') ||
        (k === 'b' && hud.activeModal === 'board')
      ) {
        if (!e.repeat) hud.closeModal();
        return;
      }
      // During Creek Skimming, let Space/Enter/E drive the live 60fps capture bar directly (with post-catch grace)!
      if (hud.activeModal === 'creek_skimming' && (k === ' ' || k === 'enter' || k === 'e')) {
        const retryBtn = document.getElementById('btn-skim-retry') as HTMLButtonElement | null;
        if (retryBtn && retryBtn.style.display !== 'none' && !e.repeat && canRetryCreekSkimmingNow()) {
          e.preventDefault();
          e.stopPropagation();
          retryBtn.click();
        }
        return;
      }
      // Consistent true-axis keyboard arrow navigation + LB/RB tab switching inside all modals!
      if (k === 'arrowleft') {
        e.preventDefault();
        hud.handleGamepadModalNav(-1, 0);
      } else if (k === 'arrowright') {
        e.preventDefault();
        hud.handleGamepadModalNav(1, 0);
      } else if (k === 'arrowup') {
        e.preventDefault();
        hud.handleGamepadModalNav(0, -1);
      } else if (k === 'arrowdown') {
        e.preventDefault();
        hud.handleGamepadModalNav(0, 1);
      } else if (k === 'q' || k === '[') {
        e.preventDefault();
        if (!e.repeat) hud.handleGamepadTabSwitch(-1);
      } else if (k === 'f' || k === ']') {
        e.preventDefault();
        if (!e.repeat) hud.handleGamepadTabSwitch(1);
      } else if (k === 'enter') {
        // Capture-phase intercept prevents Chromium/Playwright from ALSO firing a second native button click!
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) hud.handleGamepadModalConfirm();
      }
      return;
    }

    if (buildingTransitionBusy) return;

    if (k === 'p') {
      if (!e.repeat) hud.setPostcardMode(!hud.postcardMode);
      return;
    }
    if (hud.postcardMode) {
      if (k === 'arrowleft' || k === 'arrowright') {
        e.preventDefault();
        const btns = ['btn-say-cheese', 'btn-save-postcard', 'btn-exit-postcard']
          .map((id) => document.getElementById(id))
          .filter((b): b is HTMLElement => Boolean(b));
        const curIdx = btns.indexOf(document.activeElement as HTMLElement);
        const dir = k === 'arrowright' ? 1 : -1;
        const nextBtn = btns[(Math.max(0, curIdx) + dir + btns.length) % btns.length];
        nextBtn?.focus();
      } else if (k === 'enter') {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) {
          const active = document.activeElement as HTMLElement | null;
          if (active && (active.id === 'btn-say-cheese' || active.id === 'btn-exit-postcard' || active.id === 'btn-save-postcard')) {
            active.click();
          } else {
            document.getElementById('btn-save-postcard')?.click();
          }
        }
      }
      return;
    }

    if (k === 'm') {
      keys.clear();
      hud.openModal('map');
    } else if (k === 'j') {
      keys.clear();
      hud.openModal('almanac');
    } else if (k === 'i') {
      keys.clear();
      hud.openModal('satchel');
    } else if (k === 'n') {
      keys.clear();
      hud.openModal('social');
    } else if (k === 'b') {
      keys.clear();
      hud.openModal('board');
    } else if (k === 'c') {
      crouchToggle = !crouchToggle;
      cozyAudio.playClick();
    } else if (k === 'r') {
      // Dedicated Pack Pet key (never steals E!)
      petNearestPackDog();
    } else if (k === 't') {
      // Dedicated In-World Pack Treat Toss!
      tossPackTreatAction();
    } else if (k === 'q') {
      whistlePack();
    } else if (k === 'x') {
      packWaitMode = !packWaitMode;
      hud.packWaitMode = packWaitMode;
      hud.pushToast(packWaitMode ? '✋ Pack staying' : '🐾 Pack following');
      hud.renderHUD();
    } else if (k === 'f') {
      triggerScentRibbon();
    } else if (k === 'g') {
      throwFetchBallAction();
    } else if (k === 'e' || k === ' ' || k === 'enter') {
      e.preventDefault();
      e.stopPropagation();
      if (e.repeat) return;
      if (player.sittingBenchId) {
        standUpFromBench(true);
      } else if (currentWorldTarget) {
        cozyAudio.playClick();
        currentWorldTarget.action();
      }
    }
  },
  true
);

window.addEventListener('keyup', (e) => {
  keys.delete(e.key.toLowerCase());
});

window.addEventListener('blur', () => {
  keys.clear();
});

window.addEventListener('resize', () => {
  const maxDpr = graphicsQuality === 'performance' ? 1.0 : 1.5;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
  updateOrthoFrustum(currentOrthoH);
  renderer.setSize(window.innerWidth, window.innerHeight);
  composerHandle.resize(window.innerWidth, window.innerHeight);
});

function sleepUntilMorning(): void {
  if (buildingTransitionBusy) return;
  buildingTransitionBusy = true;
  keys.clear();
  hud.flashDoorFade(() => {
    world.clearFetchBall();
    world.clearTossedTreat();
    bonfireActive = false;
    hud.bonfireActive = false;
    state.startNewDay();
    wakeUpInSanctuaryCottage(false);
    cozyAudio.playPorchBell();
    buildingTransitionBusy = false;
    hud.pushToast(`🌤️ Good morning! Welcome to Day ${state.save.day} — fresh forage & treasures await!`);
    hud.renderHUD();
  });
}

function handleInteriorInteract(it: InteriorInteractable): void {
  if (it.kind === 'exit') {
    exitBuilding(false);
  } else if (it.kind === 'cottage_bed') {
    hud.openBedConfirm();
  } else if (it.kind === 'cottage_hearth') {
    if (state.claimDailyPerk('cottage_tea')) {
      cozyAudio.playHeartChime();
      world.spawnBurstParticles(new THREE.Vector3(it.x, 1.0, it.z), 0xffcf77, 14);
      activePepBuff = {
        label: '☕ Clover Tea',
        expiresAt: elapsed + 90,
        speedMult: 1.12,
        forageMult: 1,
        warmthMult: 1.1,
        treasureRangeMult: 1.0
      };
      hud.setActivePepBuff(activePepBuff.label, 90);
      awardWorldVisualReward('warmth', 10, it.x, 1.2, it.z, '☕ +45 ⚡ Energy & +10 ✨!', 'gold');
      hud.pushToast('☕ Brewed Warm Clover Tea! (+45 ⚡ Energy, cleared sleepy paws, +10 ✨ & 90s Cozy Speed!)');
    } else {
      cozyAudio.playCampfireCrackle(false);
      hud.pushToast('🔥 The hearth crackles warmly — bake dog treats at your Brick Oven outside!');
    }
  } else if (it.kind === 'cottage_bulletin') {
    hud.openMorningBulletin();
  } else if (it.kind === 'cottage_scrapbook') {
    hud.openClueBoard('scrapbook');
  } else if (it.kind === 'bakery_pastry') {
    if (state.claimDailyPerk('bakery_pastry')) {
      cozyAudio.playHeartChime();
      world.spawnBurstParticles(new THREE.Vector3(it.x, 1.0, it.z), 0xf6c978, 14);
      awardWorldVisualReward('warmth', 6, it.x, 1.2, it.z, '🥨 +1 Pretzel!', 'gold');
      hud.pushToast('🥐 Grabbed Maren’s Daily Sample Pretzel! (+1 Pretzel, +6 ✨)');
    } else {
      hud.pushToast('🥐 Already grabbed today’s fresh sample pretzel — come back tomorrow!');
    }
  } else if (it.kind === 'bakery_chalkboard') {
    hud.openClueBoard('bakery_chalkboard');
  } else if (it.kind === 'bakery_oven') {
    hud.openOvenStation('bakery');
  } else if (it.kind === 'bookshop_appraise') {
    hud.openMysteryAppraisal();
  } else if (it.kind === 'bookshop_donate') {
    const pendingRelics = state.save.foundRelics.filter((r) => !state.save.donatedRelics.includes(r));
    const pendingArts = state.save.appraisedArtifacts.filter((a) => !state.save.donatedArtifacts.includes(a));
    if (pendingRelics.length + pendingArts.length > 0) {
      const res = state.donatePendingRelics();
      interiors.syncFromSave(state.save);
      cozyAudio.playRescueFanfare();
      celebrationZoomPulse = 0.65;
      world.spawnBurstParticles(new THREE.Vector3(it.x, 1.2, it.z), 0xffe07d, 20);
      awardWorldVisualReward('renown', res.renownGained, it.x, 1.3, it.z, `🏺 +${res.renownGained} ★`, 'gold');
      awardWorldVisualReward('warmth', res.count * 15, it.x, 1.0, it.z);
      hud.pushToast(`🏺 Donated ${res.count} treasure${res.count > 1 ? 's' : ''} to Jun’s Museum! (+${res.renownGained} ★)`);
      for (const a of res.announcements) hud.pushToast(a);
    } else {
      cozyAudio.playClick();
      hud.pushToast(
        `📚 Bookshop Museum: ${state.save.donatedRelics.length}/${RELIC_DEFS.length} relics & ${state.save.donatedArtifacts.length} artifacts displayed!`
      );
    }
  } else if (it.kind === 'bookshop_tome') {
    hud.openClueBoard('singing_stones');
  } else if (it.kind === 'bookshop_ridge_sketch') {
    hud.openClueBoard('ridge_sketch');
  } else if (it.kind === 'bookshop_pedestal' && it.relicId) {
    const rel = RELIC_DEFS.find((r) => r.id === it.relicId);
    if (rel) {
      if (state.save.donatedRelics.includes(rel.id)) {
        cozyAudio.playHeartChime();
        hud.pushToast(`${rel.icon} ${rel.name} — “${rel.caption}”`);
      } else {
        hud.pushToast(`🏺 Empty Pedestal — search ${ZONE_LABELS[rel.zone]} with a ${rel.method} dog!`);
      }
    }
  } else if (it.kind === 'windmill_gears') {
    if (!state.save.puzzles.windmillPinFound && !state.save.puzzles.windmillFixed) {
      cozyAudio.playGearClick();
      hud.pushToast('⚙️ Missing Brass Pin! Dig the sparkling mound south-west outside with Bramble!');
      return;
    }
    hud.openWindmillGears();
  } else if (it.kind === 'windmill_oats') {
    if (state.claimDailyPerk('windmill_oats')) {
      cozyAudio.playHeartChime();
      world.spawnBurstParticles(new THREE.Vector3(it.x, 0.9, it.z), 0xefd088, 12);
      awardWorldVisualReward('warmth', 4, it.x, 1.1, it.z, '🌾 +2 Golden Oats', 'sage');
      hud.pushToast('🌾 Scooped 2× Golden Oats! (+4 ✨)');
    } else {
      hud.pushToast('🌾 Already scooped today’s Golden Oats!');
    }
  } else if (it.kind === 'watermill_sluice') {
    if (!state.save.puzzles.sluiceIntakePulled && !state.save.puzzles.sluiceBalanced) {
      cozyAudio.playValveTurn();
      hud.pushToast('💧 Intake dry! Pull the glowing Creek Intake Lever south along the riverbank (between the mill and Puddles’s Island) first!');
      return;
    }
    hud.openWatermillSluice();
  } else if (it.kind === 'watermill_sprats') {
    if (state.claimDailyPerk('watermill_sprats')) {
      cozyAudio.playHeartChime();
      world.spawnBurstParticles(new THREE.Vector3(it.x, 0.9, it.z), 0x8ad8f0, 12);
      awardWorldVisualReward('warmth', 4, it.x, 1.1, it.z, '🐟 +2 Creek Sprats', 'sage');
      hud.pushToast('🐟 Grabbed 2× Creek Sprats! (+4 ✨)');
    } else {
      hud.pushToast('🐟 Ice bucket already checked today!');
    }
  } else if (it.kind === 'boathouse_chart') {
    hud.openClueBoard('starlight_chart');
  } else if (it.kind === 'boathouse_net') {
    if (state.claimDailyPerk('boathouse_net')) {
      cozyAudio.playHeartChime();
      world.spawnBurstParticles(new THREE.Vector3(it.x, 0.9, it.z), 0x99e0c8, 12);
      awardWorldVisualReward('warmth', 5, it.x, 1.1, it.z, '🐟 +3 Creek Sprats', 'sage');
      hud.pushToast('🎣 Gathered 3× Creek Sprats from the drying net! (+5 ✨)');
    } else {
      hud.pushToast('🎣 Drying net already checked today!');
    }
  }
}

// ── 5. DEDICATED WORLD-ONLY INTERACTION TARGETING (ZERO PACK INTERFERENCE!) ──
function gatherWorldInteractables(): { reach: number; info: ContextPromptInfo }[] {
  const list: { reach: number; info: ContextPromptInfo }[] = [];

  // Indoors: exclusively return interactive furniture, puzzles & exit door for this room!
  if (activeBuilding) {
    const items = interiors.getInteractables(activeBuilding, state.save);
    for (const it of items) {
      list.push({
        reach: it.reach,
        info: {
          key: 'E',
          label: it.label,
          worldX: it.x,
          worldY: it.kind === 'exit' ? 1.05 : 1.55,
          worldZ: it.z,
          action: () => handleInteriorInteract(it)
        }
      });
    }
    return list;
  }

  // 0. All 6 Enterable Building Front Doors!
  for (const b of BUILDING_DEFS) {
    list.push({
      reach: 2.85,
      info: {
        key: 'E',
        label: `${b.icon} Enter ${b.name}`,
        worldX: b.doorPos.x,
        worldY: 2.05,
        worldZ: b.doorPos.z,
        action: () => enterBuilding(b.id)
      }
    });
  }

  // Overlook Gazebo Brass Spyglass & Toby's Tailor Wardrobe!
  list.push({
    reach: 2.75,
    info: {
      key: 'E',
      label: '🔭 Valley Spyglass',
      worldX: world.spyglassPos.x,
      worldY: 2.05,
      worldZ: world.spyglassPos.z,
      action: () => hud.openClueBoard('spyglass')
    }
  });
  list.push({
    reach: 2.65,
    info: {
      key: 'E',
      label: '🪵 Toby’s Yard Workshop',
      worldX: world.tailorWardrobePos.x,
      worldY: 2.35,
      worldZ: world.tailorWardrobePos.z,
      action: () => hud.openYardStation()
    }
  });

  // 1. Interactive Puzzles (highest storytelling priority — NEVER go silent on visible puzzle props!)
  for (const pn of world.puzzleNodes) {
    if (!pn.mesh.visible) continue;
    if (pn.kind === 'windmill_fix' && state.save.puzzles.windmillFixed) continue;
    if (pn.kind === 'sluice_lever' && (state.save.puzzles.sluiceIntakePulled || state.save.puzzles.sluiceBalanced)) continue;
    if (pn.kind === 'ridge_burrow' && state.save.puzzles.ridgeTunnelDug) continue;

    // On Bramble Ridge, standing on the Mossy Slab extends reach so you can whistle Bramble to dig!
    const customReach =
      pn.kind === 'ridge_burrow' && ridgeSlabWeighted
        ? 7.6
        : pn.kind === 'crumb'
          ? 3.6
          : 3.2;

    let customLabel = pn.label;
    if (pn.kind === 'ridge_burrow') {
      customLabel = ridgeSlabWeighted
        ? '🕳️ Dig Root Burrow (Slab Held ✓)'
        : '🕳️ Root Burrow (Hold Mossy Slab First)';
    } else if (pn.kind === 'crumb') {
      if (state.save.puzzles.bakerySpiceProgress >= 3) {
        customLabel = `✓ ${pn.label.replace(/^Warm /, '')} (Complete)`;
      } else if (pn.index < state.save.puzzles.bakerySpiceProgress) {
        customLabel = `✓ ${pn.label.replace(/^Warm /, '')} (Warmed)`;
      }
    } else if (pn.kind === 'lake_lantern') {
      if (state.save.puzzles.lakeLanternProgress >= 4) {
        customLabel = `✓ ${pn.label.replace(/^Light /, '')} (Complete)`;
      } else if (pn.index < state.save.puzzles.lakeLanternProgress) {
        customLabel = `✓ ${pn.label.replace(/^Light /, '')} (Lit)`;
      }
    } else if (pn.kind === 'rune_stone') {
      if (state.save.puzzles.runeProgress >= 4) {
        customLabel = `✓ ${pn.label.replace(/^Chime /, '')} (Awakened)`;
      } else if (pn.index < state.save.puzzles.runeProgress) {
        customLabel = `✓ ${pn.label.replace(/^Chime /, '')} (Chimed)`;
      }
    }

    list.push({
      reach: customReach,
      info: {
        key: 'E',
        label: customLabel,
        worldX: pn.x,
        worldY: pn.kind === 'ridge_burrow' || pn.kind === 'windmill_pin' ? 1.15 : 1.9,
        worldZ: pn.z,
        action: () => handlePuzzleInteract(pn.kind, pn.index, pn.x, pn.z)
      }
    });
  }

  // 2. Unrescued Strays (shows puzzle status if puzzle still unsolved!)
  for (const da of dogActors) {
    const st = state.save.dogs[da.def.id];
    if (st.rescued) continue;
    const solved = state.isDogPuzzleSolved(da.def.id);
    list.push({
      reach: 3.1,
      info: {
        key: 'E',
        label: solved ? `Befriend ${da.def.defaultName}` : `${da.def.defaultName} (${state.getPuzzleProgressLabel(da.def.id)})`,
        worldX: da.x,
        worldY: 1.55,
        worldZ: da.z,
        action: () => {
          if (!solved) {
            cozyAudio.playBark(da.def.barkPitch);
            da.showEmote('❓', 1.8);
            hud.pushToast(da.def.puzzleHint ?? 'Solve nearby puzzle first!');
            return;
          }
          hud.openStrayRitual(da.def.id);
        }
      }
    });
  }

  // 3. Villagers
  for (const va of villagerActors) {
    list.push({
      reach: 2.9,
      info: {
        key: 'E',
        label: va.def.name,
        worldX: va.x,
        worldY: 2.15,
        worldZ: va.z,
        action: () => hud.openVillagerDialogue(va.def.id)
      }
    });
  }

  // 4. Sanctuary Bell, Treat Oven, Request Board, Broken Bridge
  list.push({
    reach: 2.9,
    info: {
      key: 'E',
      label: 'Porch Bell 🔔',
      worldX: -40.5,
      worldY: 2.35,
      worldZ: -7.6,
      action: () => {
        cozyAudio.playPorchBell();
        player.playHappyPose(0.9);
        player.showEmote('🔔', 1.4);
        world.spawnBurstParticles(new THREE.Vector3(-40.15, 1.55, -7.6), 0xffdd78, 14);
        for (const da of dogActors) {
          if (state.save.dogs[da.def.id].rescued && !state.save.dogs[da.def.id].matchedVillagerId) {
            da.callToPorchBell();
          }
        }
        hud.pushToast('🔔 Pack summoned!');
      }
    }
  });

  list.push({
    reach: 3.0,
    info: { key: 'E', label: 'Brick Treat Oven (×2) 🧁', worldX: -51.0, worldY: 2.35, worldZ: -8.2, action: () => hud.openOvenStation('home') }
  });

  const hasClaimableBoard = TOWN_REQUESTS.some(
    (r) => !state.save.completedRequests.includes(r.id) && r.check(state.save)
  );
  list.push({
    reach: 2.9,
    info: {
      key: 'E',
      label: hasClaimableBoard ? 'Town Board (Claim!) 📋' : 'Town Notice Board 📋',
      worldX: 1,
      worldY: 2.35,
      worldZ: -8,
      action: () => hud.openNoticeBoardStation()
    }
  });

  const canHostBonfire = state.getRescuedDogs().length >= 3;
  list.push({
    reach: 2.95,
    info: {
      key: 'E',
      label: bonfireActive ? 'End Bonfire 🔥' : canHostBonfire ? 'Host Twilight Bonfire 🔥' : 'Stoke Campfire 🔥',
      worldX: 1,
      worldY: 1.8,
      worldZ: 2,
      action: () => {
        if (bonfireActive) {
          endBonfireGathering();
        } else if (canHostBonfire) {
          startBonfireGathering();
        } else {
          world.stokeCampfire();
          cozyAudio.playCampfireCrackle(true);
          player.playHappyPose(0.8);
          player.showEmote('🔥', 1.3);
          hud.pushToast('🔥 Tossed a cozy cedar log on the fire!');
        }
      }
    }
  });

  if (!state.save.bridgeRepaired) {
    const r2Req = TOWN_RANKS[1]?.minRenown ?? 135;
    list.push({
      reach: 3.2,
      info: {
        key: 'E',
        label: 'Bridge (Rank 2)',
        worldX: 50.6,
        worldY: 1.8,
        worldZ: -24,
        action: () => hud.pushToast(`🌉 Toby rebuilds the Covered Bridge at Town Rank 2 (${r2Req} ★ Renown)!`)
      }
    });
  }

  // 5. Physical Fast-Travel Signposts (Exclusive Fast-Travel Mode!)
  for (const sp of SIGNPOSTS) {
    list.push({
      reach: 2.8,
      info: {
        key: 'E',
        label: `🪧 Travel · ${sp.label}`,
        worldX: sp.pos.x,
        worldY: 2.05,
        worldZ: sp.pos.z,
        action: () => hud.openSignpostTravelMap(sp.id)
      }
    });
  }

  // 5B. Interactive Sanctuary Yard Props (ALL 5 placed props bring Sanctuary Hollow to life!)
  for (const yp of YARD_PROPS) {
    if (!state.save.placedYardProps.includes(yp.id)) continue;
    const labelMap: Record<string, string> = {
      sunbeam_blanket: '🛏️ Lounge on Quilt',
      splash_tub: '🛁 Bubbly Splash Bath',
      woven_basket: '🧺 Launch Fetch Volley!',
      treat_table: '🍪 Share Yard Biscuits',
      lantern_arch: '🏮 Release Fireflies'
    };
    list.push({
      reach: 2.45,
      info: {
        key: 'E',
        label: labelMap[yp.id] ?? yp.name,
        worldX: yp.pos.x,
        worldY: 1.45,
        worldZ: yp.pos.z,
        action: () => {
          const pack = state.getWalkingPack();
          if (yp.id === 'woven_basket') {
            if (pack.length === 0) {
              hud.pushToast('🐾 Bring a dog along for Fetch Volley!');
              return;
            }
            let launched = 0;
            for (let k = 0; k < pack.length; k++) {
              const gY = world.getGroundHeight(player.x, player.z, state.save.bridgeRepaired, state.save.puzzles);
              const isBlockedOut = (x: number, z: number) => world.isBlocked(x, z, state.save.bridgeRepaired, state.save.puzzles);
              if (world.throwFetchBall(player.x, player.z, player.lookDirX, player.lookDirZ, gY, pack.length, isBlockedOut)) {
                launched++;
              }
            }
            if (launched > 0) {
              cozyAudio.playBoing();
              player.playHappyPose(0.8);
              world.spawnBurstParticles(new THREE.Vector3(yp.pos.x, 0.8, yp.pos.z), 0xffe078, 14);
              hud.pushToast(`🧺 Fetch Volley! Tossed ${launched} ball${launched > 1 ? 's' : ''} for your pack!`);
            } else {
              hud.pushToast('🎾 All your walking dogs already have a ball in play!');
            }
            return;
          }
          const perkKey = `yard_prop_${yp.id}`;
          const firstToday = !state.save.dailyClaimed[perkKey];
          if (firstToday) state.save.dailyClaimed[perkKey] = true;
          if (yp.id === 'sunbeam_blanket') {
            cozyAudio.playHeartChime();
            player.playHappyPose(1.1);
            for (const d of pack) dogActorMap.get(d.id)?.playHappy(1.6);
            world.spawnBurstParticles(new THREE.Vector3(yp.pos.x, 0.5, yp.pos.z), 0xffe69c, 16);
            if (firstToday) {
              const w = Math.round(8 * getActiveWarmthMult());
              state.save.warmth += w;
              state.persist();
              awardWorldVisualReward('warmth', w, yp.pos.x, 1.0, yp.pos.z, `🛏️ +${w} ✨ Cozy Nap`, 'gold');
              hud.pushToast(`🛏️ Lounged in the sunbeam with your pack! (+${w} ✨)`);
            } else {
              hud.pushToast('🛏️ A lovely sunbeam lounge with the pack!');
            }
          } else if (yp.id === 'splash_tub') {
            cozyAudio.playSplash();
            for (const d of pack) {
              const da = dogActorMap.get(d.id);
              if (da) {
                da.showEmote('🫧', 1.6);
                da.triggerZoomies();
              }
            }
            world.spawnBurstParticles(new THREE.Vector3(yp.pos.x, 0.8, yp.pos.z), 0x9cf0ff, 22);
            if (firstToday) {
              const w = Math.round(8 * getActiveWarmthMult());
              state.save.warmth += w;
              state.persist();
              awardWorldVisualReward('warmth', w, yp.pos.x, 1.1, yp.pos.z, `🫧 +${w} ✨ Clean Paws!`, 'sage');
              hud.pushToast(`🛁 Bubbly splash bath! Fresh zoomies (+${w} ✨)`);
            } else {
              hud.pushToast('🫧 Splash! Squeaky-clean paws everywhere!');
            }
          } else if (yp.id === 'treat_table') {
            cozyAudio.playCrunch();
            cozyAudio.playHeartChime();
            world.spawnBurstParticles(new THREE.Vector3(yp.pos.x, 0.9, yp.pos.z), 0xffcc78, 16);
            if (firstToday) {
              const w = Math.round(8 * getActiveWarmthMult());
              state.save.warmth += w;
              for (const d of Object.values(state.save.dogs)) {
                if (d.rescued && !d.matchedVillagerId) d.hearts = Math.min(5, d.hearts + 1);
              }
              state.persist();
              awardWorldVisualReward('warmth', w, yp.pos.x, 1.1, yp.pos.z, `🍪 +${w} ✨ +♥ Yard!`, 'heart');
              hud.pushToast(`🍪 Shared daily biscuits at the Biscuit Bar! (+${w} ✨ & Sanctuary ♥)`);
            } else {
              hud.pushToast('🍪 Sanctuary mutts are already full from today’s Biscuit Bar!');
            }
          } else if (yp.id === 'lantern_arch') {
            cozyAudio.playTreasureSparkle();
            world.spawnBurstParticles(new THREE.Vector3(yp.pos.x, 1.5, yp.pos.z), 0xffe47a, 24);
            if (firstToday) {
              const w = Math.round(6 * getActiveWarmthMult());
              state.save.warmth += w;
              state.persist();
              awardWorldVisualReward('warmth', w, yp.pos.x, 1.6, yp.pos.z, `🏮 +${w} ✨ Glow!`, 'gold');
              hud.pushToast(`🏮 Released a golden swirl of Sanctuary fireflies! (+${w} ✨)`);
            } else {
              hud.pushToast('🏮 Golden fireflies dance around the lantern post!');
            }
          }
        }
      }
    });
  }

  // 5C. Daily Rotating Pack-Alerted Treasures (Diggers & Splashers!)
  for (const dtNode of world.dailyTreasures) {
    if (!dtNode.activeToday || dtNode.claimed) continue;
    const helper = state.hasTalentInPack(dtNode.method);
    const verb = dtNode.method === 'splasher' ? 'Splash' : 'Dig';
    list.push({
      reach: 2.8,
      info: {
        key: 'E',
        label: helper ? `${verb} ${dtNode.label} ✨` : `${dtNode.label} (Needs ${dtNode.method})`,
        worldX: dtNode.x,
        worldY: 1.05,
        worldZ: dtNode.z,
        action: () => {
          if (!helper) {
            hud.pushToast(`Bring a ${dtNode.method} dog in your walking pack!`);
            return;
          }
          const actor = dogActorMap.get(helper.id)!;
          actor.sendToAction(dtNode.x, dtNode.z, 1.3);
          actor.showEmote('✨', 1.8);
          if (dtNode.method === 'splasher') cozyAudio.playSplash();
          else cozyAudio.playDig();
          cozyAudio.playTreasureSparkle();
          world.spawnBurstParticles(new THREE.Vector3(dtNode.x, 0.4, dtNode.z), 0xffe46b, 18);

          const rolls: ('acorn' | 'ingredient' | 'pinecone')[] = ['acorn', 'ingredient', 'pinecone'];
          const roll = rolls[(state.save.day + dtNode.id.length) % rolls.length];
          const ingPool: IngredientId[] = ['golden_oats', 'sweet_apples', 'honey_clover', 'autumn_pumpkin', 'creek_minnows'];
          const bonusIng = ingPool[(state.save.day + Math.round(Math.abs(dtNode.x))) % ingPool.length];
          const noseBonus = getActiveTreasureRangeMult() > 1.5 ? 6 : 0;
          const res = state.claimDailyTreasure(dtNode.id, roll, bonusIng, noseBonus);
          if (res.ok) {
            if (roll === 'pinecone') {
              for (const d of state.getWalkingPack()) dogActorMap.get(d.id)?.triggerZoomies();
            }
            awardWorldVisualReward('warmth', res.warmth, dtNode.x, 0.9, dtNode.z, `+${res.warmth} ✨`, 'gold');
            hud.pushToast(res.label);
          }
        }
      }
    });
  }

  // 6. Relic Spots (auto-dispatches matching pack dog!)
  for (const rs of world.relicSpots) {
    if (!rs.group.visible) continue;
    const relicDef = RELIC_DEFS.find((r) => r.id === rs.id)!;
    const helper = state.hasTalentInPack(rs.method);
    const verb = rs.method === 'splasher' ? 'Splash' : rs.method === 'herder' ? 'Shake' : 'Dig';
    list.push({
      reach: 2.8,
      info: {
        key: 'E',
        label: helper ? `${verb} Sparkle ✨` : `Needs ${rs.method}`,
        worldX: rs.x,
        worldY: 1.1,
        worldZ: rs.z,
        action: () => {
          if (!helper) {
            hud.pushToast(`Bring a ${rs.method} mutt`);
            return;
          }
          const actor = dogActorMap.get(helper.id)!;
          actor.sendToAction(rs.x, rs.z, 1.4);
          actor.showEmote('✨', 1.8);
          if (rs.method === 'splasher') cozyAudio.playSplash();
          else cozyAudio.playDig();
          cozyAudio.playTreasureSparkle();
          world.spawnBurstParticles(new THREE.Vector3(rs.x, 0.3, rs.z), 0xffd966, 16);
          if (state.findRelic(relicDef.id)) {
            awardWorldVisualReward('warmth', 12, rs.x, 0.9, rs.z, `${relicDef.icon} +12 ✨`, 'gold');
            hud.pushToast(`${relicDef.icon} Found ${relicDef.name}! Donate it inside Jun’s Bookshop!`);
          }
        }
      }
    });
  }

  // 7. Forage Nodes (Herder pack passive & Apple Crunch Pep buff give 2× forage!)
  for (const fn of world.forageNodes) {
    if (fn.collected || (fn.requiresBridge && !state.save.bridgeRepaired)) continue;
    const ing = INGREDIENTS[fn.ingredient];
    list.push({
      reach: 2.5,
      info: {
        key: 'E',
        label: `${ing.icon} ${ing.name}`,
        worldX: fn.x,
        worldY: 1.45,
        worldZ: fn.z,
        action: () => {
          fn.collected = true;
          const herderBonus = state.hasTalentInPack('herder') ? 2 : 1;
          const baseQty = Math.max(herderBonus, getActiveForageMult());
          const qty = state.addIngredient(fn.ingredient, baseQty);
          cozyAudio.playHeartChime();
          world.spawnBurstParticles(new THREE.Vector3(fn.x, 0.6, fn.z), 0xc7e889, 8);
          const { sx, sy } = projectWorldToScreen(fn.x, 1.1, fn.z);
          hud.spawnWorldFloatText(`+${qty} ${ing.icon}`, sx, sy - 10, 'sage');
          hud.pushToast(`${ing.icon} +${qty} ${ing.name}`);
        }
      }
    });
  }

  // 8. Sitting Benches
  for (const b of world.benches) {
    list.push({
      reach: 2.5,
      info: {
        key: 'E',
        label: 'Sit 🌿',
        worldX: b.x,
        worldY: 1.38,
        worldZ: b.z,
        action: () => {
          player.x = b.sitX;
          player.z = b.sitZ;
          player.sittingBenchId = b.id;
          hud.sittingLabel = b.label;
          if (hasSkillPerk(state.save, 'endless_stamina')) {
            restorePep(state.save, 10);
            state.persist();
          }
          player.showEmote('💛', 1.4);
          hud.setContextPrompt({ key: 'E', label: 'Stand', worldX: player.x, worldZ: player.z, action: () => standUpFromBench(true) });
        }
      }
    });
  }

  // 9. Life-Sim World Stations (Sanctuary Shipping Bin, Yard Arranger, Valley Projects, Expeditions, Skimming, Ferry, Festivals)
  list.push({
    reach: 2.8,
    info: {
      key: 'E',
      label: '📦 Shipping Bin',
      worldX: world.shippingBinPos.x,
      worldY: 1.55,
      worldZ: world.shippingBinPos.z,
      action: () => hud.openShippingBin()
    }
  });

  list.push({
    reach: 3.1,
    info: {
      key: 'E',
      label: '🏡 Arrange Sanctuary Yard',
      worldX: world.yardGridPostPos.x,
      worldY: 1.75,
      worldZ: world.yardGridPostPos.z,
      action: () => hud.openYardGrid()
    }
  });

  for (const yi of sanctuaryGrid.getInteractables(state.save)) {
    list.push({
      reach: 2.35,
      info: {
        key: 'E',
        label: yi.label,
        worldX: yi.x,
        worldY: 1.35,
        worldZ: yi.z,
        action: () => {
          if (yi.kind === 'yard_debris') {
            const res = state.clearYardDebris(yi.col, yi.row);
            if (res.ok) {
              cozyAudio.playDig();
              world.spawnBurstParticles(new THREE.Vector3(yi.x, 0.45, yi.z), 0xc7e889, 10);
              awardWorldVisualReward('warmth', res.warmth, yi.x, 1.0, yi.z, res.msg, 'sage');
              hud.pushToast(res.msg);
            } else {
              hud.pushToast(res.msg);
            }
          } else if (yi.kind === 'yard_machine') {
            const tile = state.save.yardTiles[`${yi.col},${yi.row}`];
            if (tile?.job && tile.job.remainingMinutes <= 0) {
              // 1-Tap Tactile Collection right in the 3D world (zero modal friction!)
              const res = state.collectYardMachine(yi.col, yi.row);
              if (res.ok) {
                cozyAudio.playRescueFanfare();
                world.spawnBurstParticles(new THREE.Vector3(yi.x, 0.9, yi.z), 0xffe066, 14);
                awardWorldVisualReward('warmth', res.warmth, yi.x, 1.25, yi.z, res.msg, 'gold');
                hud.pushToast(res.msg);
              }
            } else {
              hud.openProcessingStation(yi.col, yi.row);
            }
          } else if (yi.objectId) {
            // Tactile in-world interaction for placed Agility Hoop, Birdbath, Palm Hammock, & Planter!
            const res = state.interactYardDecorItem(yi.objectId);
            if (res.ok) {
              cozyAudio.playHeartChime();
              world.spawnBurstParticles(new THREE.Vector3(yi.x, 0.85, yi.z), 0xffe485, 12);
              if (res.warmth > 0) awardWorldVisualReward('warmth', res.warmth, yi.x, 1.15, yi.z, res.msg, 'gold');
              else {
                const { sx, sy } = projectWorldToScreen(yi.x, 1.15, yi.z);
                hud.spawnWorldFloatText(res.pep > 0 ? `+${res.pep} ⚡` : '🌺 +1', sx, sy - 10, 'sage');
              }
            }
            hud.pushToast(res.msg);
          } else {
            hud.openYardGrid();
          }
        }
      }
    });
  }

  list.push({
    reach: 3.4,
    info: {
      key: 'E',
      label: '🌿 Valley Projects',
      worldX: world.restorationHallPos.x,
      worldY: 2.2,
      worldZ: world.restorationHallPos.z,
      action: () => hud.openRestorationHall()
    }
  });

  const latestCp =
    state.save.expedition.unlockedCheckpoints[state.save.expedition.unlockedCheckpoints.length - 1] ?? 1;
  list.push({
    reach: 3.4,
    info: {
      key: 'E',
      label: '🧭 Pine Trail Expedition',
      worldX: world.pineHollowsPos.x,
      worldY: 2.2,
      worldZ: world.pineHollowsPos.z,
      action: () => hud.openExpedition('pine_hollows', latestCp)
    }
  });

  const endlessUnlocked =
    state.save.worldFlags.expandedSignposts ||
    state.save.expedition.deepestPineGlade >= 15 ||
    getTownRank(state.save.renown).current.rank >= 4;
  list.push({
    reach: 3.4,
    info: {
      key: 'E',
      label: endlessUnlocked ? '🌌 Endless Starlight' : '🌌 Starlight Trail (Locked)',
      worldX: world.starlightEndlessPos.x,
      worldY: 2.2,
      worldZ: world.starlightEndlessPos.z,
      action: () => {
        if (endlessUnlocked) {
          hud.openExpedition('starlight_endless', 1);
        } else {
          hud.pushToast('🌌 Reach Glade 15 in Whispering Pine Hollows (or Town Rank 4) to unlock the Endless Starlight Trail!');
        }
      }
    }
  });

  for (const sk of world.skimmingSpots) {
    list.push({
      reach: 3.2,
      info: {
        key: 'E',
        label: sk.label,
        worldX: sk.x,
        worldY: 1.65,
        worldZ: sk.z,
        action: () => hud.openCreekSkimming(sk.zone)
      }
    });
  }

  list.push({
    reach: 3.6,
    info: {
      key: 'E',
      label: state.save.worldFlags.sunbeamFerry ? '⛵ Sunbeam Isle Ferry' : '⛵ Ferry (Restoration)',
      worldX: world.sunbeamFerryPos.x,
      worldY: 2.1,
      worldZ: world.sunbeamFerryPos.z,
      action: () => {
        if (state.save.worldFlags.sunbeamFerry) {
          hud.openSunbeamIsle();
        } else {
          hud.pushToast('⛵ Restore the Sunbeam Ferry at the Restoration Hall (Bundle or Civic Warmth Grant) or reach Rank 5!');
        }
      }
    }
  });

  const activeFest = getFestivalForDate(state.save.season, state.save.day);
  if (activeFest) {
    list.push({
      reach: 3.6,
      info: {
        key: 'E',
        label: `${activeFest.icon} ${activeFest.name}`,
        worldX: 1,
        worldY: 2.2,
        worldZ: 4.8,
        action: () => hud.openFestivalModal(activeFest)
      }
    });
  }

  return list;
}

function handlePuzzleInteract(kind: string, index: number, x: number, z: number): void {
  if (kind === 'crumb') {
    const prevProg = state.save.puzzles.bakerySpiceProgress;
    const spiceNames = ['🌾 Golden Oats', '🍎 Sweet Apple', '🍯 Honey Clover'];
    if (prevProg >= 3) {
      cozyAudio.playConstellationChime(index);
      world.spawnBurstParticles(new THREE.Vector3(x, 0.55, z), 0xf2c16b, 10);
      const biscuitRescued = state.save.dogs.biscuit?.rescued;
      hud.pushToast(
        biscuitRescued
          ? '🥐 All 3 maze spices are already warm — Biscuit is in your pack!'
          : '🥐 All 3 maze spices are already warm! Go befriend Biscuit at the north end!'
      );
      return;
    }
    if (index < prevProg) {
      cozyAudio.playConstellationChime(index);
      hud.pushToast(`✓ ${spiceNames[index]} already warm! Next up: ${spiceNames[prevProg]}`);
      return;
    }
    const res = state.activateBakerySpice(index);
    if (res === 'complete') {
      cozyAudio.playConstellationChime(2);
      cozyAudio.playRescueFanfare();
      celebrationZoomPulse = 0.65;
      world.spawnBurstParticles(new THREE.Vector3(x, 0.6, z), 0xf2c16b, 22);
      awardWorldVisualReward('renown', 15, x, 1.0, z, '🥐 SPICE ORDER! +15 ★', 'gold');
      hud.pushToast('🥐 Spice recipe complete! Biscuit stepped out!');
    } else if (res === 'correct') {
      cozyAudio.playConstellationChime(index);
      world.spawnBurstParticles(new THREE.Vector3(x, 0.5, z), 0xf2c16b, 14);
      awardWorldVisualReward('warmth', 5, x, 0.9, z, `+5 ✨`, 'gold');
      hud.pushToast(`${spiceNames[index]} (${state.save.puzzles.bakerySpiceProgress}/3)`);
    } else {
      cozyAudio.playClick();
      hud.pushToast('🍂 Wrong spice order! Check Maren’s chalkboard inside the Bakery for the exact sequence!');
    }
  } else if (kind === 'windmill_pin') {
    const digger = state.hasTalentInPack('digger');
    if (!digger) {
      hud.pushToast('Bring a Digger (Bramble)!');
      return;
    }
    const da = dogActorMap.get(digger.id)!;
    da.sendToAction(x, z, 1.3);
    da.showEmote('⚙️', 1.8);
    cozyAudio.playDig();
    cozyAudio.playHeartChime();
    if (state.findWindmillPin()) {
      world.spawnBurstParticles(new THREE.Vector3(x, 0.4, z), 0xffd966, 16);
      awardWorldVisualReward('warmth', 10, x, 0.8, z, '⚙️ Brass Pin! +10 ✨', 'gold');
    }
    hud.pushToast('⚙️ Dug up the Brass Pin! Step inside Old Windmill to align the 3 gears!');
  } else if (kind === 'windmill_fix') {
    enterBuilding('windmill');
  } else if (kind === 'sluice_lever') {
    if (state.pullSluiceIntake()) {
      cozyAudio.playSplash();
      cozyAudio.playValveTurn();
      world.spawnBurstParticles(new THREE.Vector3(x, 0.7, z), 0x8ad8f0, 16);
      awardWorldVisualReward('warmth', 8, x, 1.0, z, '💧 Intake Open! +8 ✨', 'sage');
      hud.pushToast('💧 Creek intake open! Step inside Willow Creek Mill to balance the water pressure!');
    }
  } else if (kind === 'ridge_burrow') {
    if (!ridgeSlabWeighted) {
      cozyAudio.playStoneSlab(false);
      const stayKey = glyphText('packWait', inputManager.mode);
      hud.pushToast(`🐾 Roots locked! Stand on the Mossy Slab nearby (or park your pack on it with [${stayKey}] Stay)!`);
      return;
    }
    const digger = state.hasTalentInPack('digger');
    if (!digger) {
      hud.pushToast('Bring a Digger (Bramble)!');
      return;
    }
    const da = dogActorMap.get(digger.id)!;
    da.sendToAction(x, z, 1.5);
    da.showEmote('🕳️', 1.8);
    cozyAudio.playDig();
    cozyAudio.playRescueFanfare();
    state.digRidgeTunnel();
    celebrationZoomPulse = 0.68;
    world.spawnBurstParticles(new THREE.Vector3(x, 0.5, z), 0xd4a36a, 22);
    awardWorldVisualReward('renown', 15, x, 0.9, z, '🕳️ +15 ★', 'gold');
    awardWorldVisualReward('warmth', 12, x, 0.6, z);
    hud.pushToast('🕳️ Teamwork! Root Burrow opened to Pippin!');
  } else if (kind === 'lake_lantern') {
    const prevLan = state.save.puzzles.lakeLanternProgress;
    if (prevLan >= 4) {
      cozyAudio.playConstellationChime(index);
      hud.pushToast(
        state.save.dogs.mochi?.rescued
          ? '✨ Starlight Constellation already woven — Mochi is in your pack!'
          : '✨ Starlight Constellation already complete! Go befriend Mochi!'
      );
      return;
    }
    if (index < prevLan) {
      cozyAudio.playConstellationChime(index);
      hud.pushToast(`✓ Lantern already lit (${prevLan}/4)! Follow the Star Chart.`);
      return;
    }
    const res = state.activateLakeLantern(index);
    if (res === 'complete') {
      cozyAudio.playConstellationChime(3);
      cozyAudio.playRescueFanfare();
      celebrationZoomPulse = 0.68;
      world.spawnBurstParticles(new THREE.Vector3(x, 1.3, z), 0xffd66b, 24);
      awardWorldVisualReward('renown', 20, x, 1.5, z, '✨ CONSTELLATION! +20 ★', 'gold');
      hud.pushToast('✨ Starlight Constellation woven! Mochi stepped out calmly!');
    } else if (res === 'correct') {
      cozyAudio.playConstellationChime(index);
      world.spawnBurstParticles(new THREE.Vector3(x, 1.2, z), 0xffc857, 16);
      awardWorldVisualReward('warmth', 6, x, 1.4, z, '+6 ✨', 'gold');
      hud.pushToast(`✨ Star Lantern ${state.save.puzzles.lakeLanternProgress}/4 lit!`);
    } else {
      cozyAudio.playClick();
      hud.pushToast('🌙 Wrong star order! Check the Constellation Chart inside Starlight Boathouse!');
    }
  } else if (kind === 'rune_stone') {
    const prevRune = state.save.puzzles.runeProgress;
    if (prevRune >= 4) {
      cozyAudio.playConstellationChime(index);
      hud.pushToast(
        state.save.dogs.barnaby?.rescued
          ? '✨ Singing Stones already awakened — Barnaby is in your pack!'
          : '✨ Singing Stones already awakened! Go befriend Barnaby!'
      );
      return;
    }
    if (index < prevRune) {
      cozyAudio.playConstellationChime(index);
      hud.pushToast(`✓ Stone already chimed (${prevRune}/4)! Continue in rising order.`);
      return;
    }
    const res = state.chimeRuneStone(index);
    if (res === 'complete') {
      cozyAudio.playConstellationChime(3);
      cozyAudio.playRescueFanfare();
      celebrationZoomPulse = 0.72;
      world.spawnBurstParticles(new THREE.Vector3(104, 1.2, -70), 0xffe078, 28);
      awardWorldVisualReward('renown', 25, x, 1.5, z, '🔔 AWAKENED! +25 ★', 'gold');
      awardWorldVisualReward('warmth', 20, x, 1.1, z);
      hud.pushToast('✨ Ancient Glade awakened! Barnaby welcomes you!');
    } else if (res === 'correct') {
      cozyAudio.playConstellationChime(index);
      world.spawnBurstParticles(new THREE.Vector3(x, 1.3, z), 0xffe078, 14);
      hud.pushToast(`🔔 Singing Stone ${state.save.puzzles.runeProgress}/4`);
    } else {
      cozyAudio.playClick();
      hud.pushToast('📖 Wrong melody order! Count the mossy pebbles around each stone, or read Jun’s Singing Stones Folio!');
    }
  }
}

/**
 * Finds the best WORLD target using forward facing cone + optional mouse hover bias.
 * NEVER selects walking pack dogs!
 */
function findBestWorldTarget(): ContextPromptInfo | null {
  const candidates = gatherWorldInteractables();
  let bestScore = Infinity;
  let best: ContextPromptInfo | null = null;

  for (const c of candidates) {
    const dx = c.info.worldX - player.x;
    const dz = c.info.worldZ - player.z;
    const dist = Math.hypot(dx, dz);
    if (dist > c.reach) continue;

    // Slight forward-facing preference so looking at an object targets it cleanly
    const dot = dist > 0.01 ? (dx / dist) * player.lookDirX + (dz / dist) * player.lookDirZ : 1;
    let score = dist - dot * 0.55;

    // Mouse hover gently boosts whichever nearby object your pointer rests near (KB&M mode only!)
    if (hoverWorldPos && !inputManager.isGamepadMode()) {
      const hDist = Math.hypot(c.info.worldX - hoverWorldPos.x, c.info.worldZ - hoverWorldPos.z);
      if (hDist < 2.2) score -= 1.2;
    }

    if (score < bestScore) {
      bestScore = score;
      best = c.info;
    }
  }
  return best;
}

// ── 6. NEO-16-BIT PASTORAL LIGHTING MOODS & 4-SEASON COLOR GRADING ───────────
const MOOD_PRESETS = {
  morning: {
    sky: new THREE.Color('#aee4fa'),
    fog: new THREE.Color('#c8effa'),
    sun: new THREE.Color('#fff5dc'),
    sunInt: 1.08,
    hemiSky: new THREE.Color('#fffcf2'),
    hemiGround: new THREE.Color('#6f9660'),
    hemiInt: 0.94,
    sunPos: new THREE.Vector3(-14, 24, 14),
    bloom: 0.18,
    tint: new THREE.Color(1.01, 1.0, 0.97),
    vignette: 0.12,
    sat: 1.05
  },
  afternoon: {
    sky: new THREE.Color('#9cdbfa'),
    fog: new THREE.Color('#c0e9f7'),
    sun: new THREE.Color('#fff9e6'),
    sunInt: 1.14,
    hemiSky: new THREE.Color('#ffffff'),
    hemiGround: new THREE.Color('#6a9258'),
    hemiInt: 0.96,
    sunPos: new THREE.Vector3(2, 28, 12),
    bloom: 0.16,
    tint: new THREE.Color(1.01, 1.0, 0.98),
    vignette: 0.1,
    sat: 1.07
  },
  golden: {
    sky: new THREE.Color('#f7ad70'),
    fog: new THREE.Color('#f7bd83'),
    sun: new THREE.Color('#ffb566'),
    sunInt: 1.24,
    hemiSky: new THREE.Color('#ffe2b8'),
    hemiGround: new THREE.Color('#785258'),
    hemiInt: 0.86,
    sunPos: new THREE.Vector3(-26, 13, 12),
    bloom: 0.32,
    tint: new THREE.Color(1.08, 0.98, 0.88),
    vignette: 0.18,
    sat: 1.12
  },
  twilight: {
    sky: new THREE.Color('#272b4d'),
    fog: new THREE.Color('#303258'),
    sun: new THREE.Color('#9cb4f0'),
    sunInt: 0.62,
    hemiSky: new THREE.Color('#808dd1'),
    hemiGround: new THREE.Color('#4a3d66'),
    hemiInt: 0.82,
    sunPos: new THREE.Vector3(10, 16, 16),
    bloom: 0.42,
    tint: new THREE.Color(0.95, 0.97, 1.09),
    vignette: 0.22,
    sat: 1.1
  }
};

const SEASON_TINTS: Record<SeasonType, { tint: THREE.Color; satBoost: number; fogTint: THREE.Color }> = {
  spring: { tint: new THREE.Color(1.01, 1.01, 1.01), satBoost: 0.02, fogTint: new THREE.Color('#d2f2f7') },
  summer: { tint: new THREE.Color(1.03, 1.01, 0.95), satBoost: 0.05, fogTint: new THREE.Color('#e0f3dc') },
  fall: { tint: new THREE.Color(1.05, 0.97, 0.90), satBoost: 0.04, fogTint: new THREE.Color('#f5d5b0') },
  winter: { tint: new THREE.Color(0.96, 1.0, 1.06), satBoost: -0.04, fogTint: new THREE.Color('#d8eefc') }
};

const activeSky = MOOD_PRESETS.morning.sky.clone();
const activeFog = MOOD_PRESETS.morning.fog.clone();
const activeSun = MOOD_PRESETS.morning.sun.clone();
const activeHemiSky = MOOD_PRESETS.morning.hemiSky.clone();
const activeHemiGnd = MOOD_PRESETS.morning.hemiGround.clone();
const activeTint = MOOD_PRESETS.morning.tint.clone();

// ── 7. MAIN GAME LOOP ────────────────────────────────────────────────────────
const clock = new THREE.Clock();
let elapsed = 0;

let loggedFirstFrame = false;

function animate(): void {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, clock.getDelta());
  elapsed += dt;
  if (!loggedFirstFrame) {
    loggedFirstFrame = true;
    bootMetrics.firstFrameMs = Math.round(performance.now() - BOOT_T0);
  }

  // Non-blocking WebGL2 PBO check (~0.01ms): finishes background map capture with ZERO GPU stall!
  if (worldMapRendererInst) worldMapRendererInst.pollAsyncCapture();

  const paused = hud.isPausedByUI();
  const phase = state.getTimePhase();
  const weather = state.save.weather;
  cozyAudio.setAtmosphere(weather, phase);

  // Poll connected Gamepad every frame (handles exploration + full modal UI navigation!)
  const gp = inputManager.poll(dt);
  if (gp.justPressed.size > 0 || Math.hypot(gp.moveX, gp.moveZ) > 0.2) {
    cozyAudio.unlock();
  }

  if (hud.postcardMode) {
    if (gp.justPressed.has('cancel') || gp.justPressed.has('postcard')) {
      hud.setPostcardMode(false);
    } else if (gp.navDir.x !== 0) {
      const btns = ['btn-say-cheese', 'btn-save-postcard', 'btn-exit-postcard']
        .map((id) => document.getElementById(id))
        .filter((b): b is HTMLElement => Boolean(b));
      const curIdx = btns.indexOf(document.activeElement as HTMLElement);
      const nextBtn = btns[(Math.max(0, curIdx) + (gp.navDir.x > 0 ? 1 : -1) + btns.length) % btns.length];
      nextBtn?.focus();
      cozyAudio.playClick();
    } else if (gp.justPressed.has('interact')) {
      const active = document.activeElement as HTMLElement | null;
      if (active && (active.id === 'btn-say-cheese' || active.id === 'btn-exit-postcard' || active.id === 'btn-save-postcard')) {
        active.click();
      } else {
        document.getElementById('btn-save-postcard')?.click();
      }
    }
  } else if (paused) {
    if (gp.justPressed.has('cancel')) {
      hud.handleGamepadCancel();
    } else if (gp.justPressed.has('interact')) {
      if (hud.activeModal !== 'creek_skimming') {
        hud.handleGamepadModalConfirm();
      } else if (canRetryCreekSkimmingNow()) {
        const retryBtn = document.getElementById('btn-skim-retry') as HTMLButtonElement | null;
        if (retryBtn && retryBtn.style.display !== 'none') retryBtn.click();
      }
    } else if (gp.justPressed.has('tabPrev')) {
      hud.handleGamepadTabSwitch(-1);
    } else if (gp.justPressed.has('tabNext')) {
      hud.handleGamepadTabSwitch(1);
    } else if (gp.justPressed.has('almanac') && hud.activeModal === 'almanac') {
      hud.closeModal();
    } else if (gp.justPressed.has('map') && (hud.activeModal === 'map' || hud.activeModal === 'signpost_map')) {
      hud.closeModal();
    } else if (gp.justPressed.has('board') && hud.activeModal === 'board') {
      hud.closeModal();
    } else if (gp.justPressed.has('satchel') && hud.activeModal === 'satchel') {
      hud.closeModal();
    } else if (gp.justPressed.has('social') && hud.activeModal === 'social') {
      hud.closeModal();
    } else if (gp.navDir.x !== 0 || gp.navDir.y !== 0) {
      hud.handleGamepadModalNav(gp.navDir.x, gp.navDir.y);
    }
    // Right Stick smoothly scrolls tall Binder/Journal modals on couch controller!
    if (Math.abs(gp.rightY) > 0.2) {
      hud.scrollModalBody(gp.rightY * dt * 520);
    }
  } else {
    // Controller exploration button actions
    if (gp.justPressed.has('interact')) {
      if (player.sittingBenchId) {
        standUpFromBench(true);
      } else if (currentWorldTarget) {
        cozyAudio.playClick();
        currentWorldTarget.action();
      }
    } else if (gp.justPressed.has('cancel')) {
      if (player.sittingBenchId) {
        standUpFromBench(true);
      }
    } else if (gp.justPressed.has('pet')) {
      petNearestPackDog();
    } else if (gp.justPressed.has('treat')) {
      tossPackTreatAction();
    } else if (gp.justPressed.has('whistle')) {
      whistlePack();
    } else if (gp.justPressed.has('sniff')) {
      triggerScentRibbon();
    } else if (gp.justPressed.has('fetch')) {
      throwFetchBallAction();
    } else if (gp.justPressed.has('packWait')) {
      packWaitMode = !packWaitMode;
      hud.packWaitMode = packWaitMode;
      hud.pushToast(packWaitMode ? '✋ Pack staying' : '🐾 Pack following');
      hud.renderHUD();
    } else if (gp.justPressed.has('almanac')) {
      if (!buildingTransitionBusy) hud.openModal('almanac');
    } else if (gp.justPressed.has('map')) {
      if (!buildingTransitionBusy) hud.openModal('map');
    } else if (gp.justPressed.has('board')) {
      if (!buildingTransitionBusy) hud.openModal('board');
    } else if (gp.justPressed.has('satchel')) {
      if (!buildingTransitionBusy) hud.openModal('satchel');
    } else if (gp.justPressed.has('social')) {
      if (!buildingTransitionBusy) hud.openModal('social');
    } else if (gp.justPressed.has('postcard')) {
      if (!buildingTransitionBusy) hud.setPostcardMode(true);
    }
  }

  if (!paused && !hud.postcardMode && !bonfireActive && !buildingTransitionBusy) {
    // 6:00 AM → 2:00 AM = 1200 in-game minutes across ~14 real-time minutes (1.4286 in-game min/sec)
    const inGameMinutesPerSec = 1200 / (CALENDAR_CONFIG.realMinutesPerDay * 60);
    const tick = state.advanceTime(dt * inGameMinutesPerSec);
    if (tick.readyMachines > 0) {
      sanctuaryGrid.syncFromSave(state.save);
      cozyAudio.playHeartChime();
      hud.pushToast('✨ Artisan treat finished in your Sanctuary Yard!');
    }
    if (!warnedLate11pm && state.save.timeMinutes >= 1380) {
      warnedLate11pm = true;
      hud.pushToast('🌙 11:00 PM — Getting cozy & late! Head back to Sanctuary Bed whenever you’re ready.');
    }
    if (!warnedCurfew1am && state.save.timeMinutes >= 1500) {
      warnedCurfew1am = true;
      cozyAudio.playPorchBell();
      hud.pushToast('😴 1:00 AM — Getting very sleepy! Tuck into Sanctuary Bed before 2:00 AM.');
    }
    if (tick.curfewTriggered) {
      triggerCurfewPassOut();
    }
  }

  // Resting on any cozy valley bench steadily restores Pack Pep!
  if (!paused && player.sittingBenchId && state.save.pep < state.save.maxPep) {
    restorePep(state.save, dt * 7.5);
    benchPepPersistAccum += dt;
    if (benchPepPersistAccum >= 1.0) {
      benchPepPersistAccum = 0;
      state.persist();
    }
  }

  // Combined Keyboard + Smooth 360° Analog Left-Stick Movement!
  let moveX = 0;
  let moveZ = 0;
  if (!paused && !hud.postcardMode) {
    if (keys.has('w') || keys.has('arrowup')) moveZ -= 1;
    if (keys.has('s') || keys.has('arrowdown')) moveZ += 1;
    if (keys.has('a') || keys.has('arrowleft')) moveX -= 1;
    if (keys.has('d') || keys.has('arrowright')) moveX += 1;
    if (Math.hypot(gp.moveX, gp.moveZ) > 0.05) {
      moveX = gp.moveX;
      moveZ = gp.moveZ;
    }
    // Right stick lets controller players gently nudge world-target aim direction
    if (Math.hypot(gp.rightX, gp.rightY) > 0.25) {
      player.lookDirX = gp.rightX;
      player.lookDirZ = gp.rightY;
    }
  }

  if (fetchThrowCooldown > 0) fetchThrowCooldown = Math.max(0, fetchThrowCooldown - dt);
  if (doorExitGraceTimer > 0) doorExitGraceTimer = Math.max(0, doorExitGraceTimer - dt);
  if (celebrationZoomPulse > 0) celebrationZoomPulse = Math.max(0, celebrationZoomPulse - dt);
  if (activePepBuff) {
    const rem = activePepBuff.expiresAt - elapsed;
    if (rem <= 0) {
      activePepBuff = null;
      hud.setActivePepBuff(null, 0);
    } else {
      hud.setActivePepBuff(activePepBuff.label, rem);
    }
  }

  // Explicit Shift / LT crouch (gentle analog thumbstick tilt already scales walk speed smoothly without flickering crouch!)
  player.crouching = keys.has('shift') || crouchToggle || gp.crouchHeld;
  let actualVelX = 0;
  let actualVelZ = 0;
  const inputMag = Math.hypot(moveX, moveZ);
  if (inputMag > 0.01 && !buildingTransitionBusy) {
    if (player.sittingBenchId) {
      standUpFromBench(false);
    }
    const clampedMag = Math.min(1, inputMag);
    const drowsyFactor = state.save.pep <= 0 || state.save.drowsyMorning ? 0.82 : 1.0;
    const perkSpeedFactor = hasSkillPerk(state.save, 'energetic_stride') ? 1.1 : 1.0;
    const speed =
      (player.crouching ? 3.2 : activeBuilding ? 6.0 : 7.6 * getActiveSpeedMult() * drowsyFactor * perkSpeedFactor) *
      clampedMag;
    const vx = (moveX / inputMag) * speed;
    const vz = (moveZ / inputMag) * speed;
    const blockedHere = (tx: number, tz: number) => {
      if (activeBuilding) {
        return interiors.isBlocked(activeBuilding, tx, tz);
      }
      if (world.isBlocked(tx, tz, state.save.bridgeRepaired, state.save.puzzles)) return true;
      if (sanctuaryGrid.isTileBlocked(tx, tz, state.save)) return true;
      for (const v of villagerActors) {
        if (Math.hypot(tx - v.x, tz - v.z) < 0.72) return true;
      }
      return false;
    };
    const prevX = player.x;
    const prevZ = player.z;
    const currentlyStuck = blockedHere(player.x, player.z);
    const probes = [0.32, 0.85, 1.5];
    const escapingX =
      currentlyStuck && Math.abs(vx) > 0.1 && probes.some((p) => !blockedHere(player.x + Math.sign(vx) * p, player.z));
    const escapingZ =
      currentlyStuck && Math.abs(vz) > 0.1 && probes.some((p) => !blockedHere(player.x, player.z + Math.sign(vz) * p));
    if (!blockedHere(player.x + vx * dt, player.z) || escapingX) player.x += vx * dt;
    if (!blockedHere(player.x, player.z + vz * dt) || escapingZ) player.z += vz * dt;
    actualVelX = (player.x - prevX) / Math.max(0.001, dt);
    actualVelZ = (player.z - prevZ) / Math.max(0.001, dt);
  }

  // Walk straight into any building's front door to step right inside (tightened so strolling past never accidentally triggers!)
  if (!activeBuilding && doorExitGraceTimer <= 0 && moveZ < -0.55 && !paused && !buildingTransitionBusy && !player.sittingBenchId) {
    for (const b of BUILDING_DEFS) {
      const dx = Math.abs(player.x - b.doorPos.x);
      const dz = player.z - b.doorPos.z;
      if (dx <= 0.56 && dz >= -0.1 && dz <= 0.58) {
        enterBuilding(b.id, false);
        break;
      }
    }
  }

  // Soft auto-exit when walking purposefully south onto an indoor welcome mat edge!
  if (activeBuilding && doorExitGraceTimer <= 0 && moveZ > 0.45 && !paused && !buildingTransitionBusy) {
    const exitSpot = interiors.getInteractables(activeBuilding, state.save).find((it) => it.kind === 'exit');
    if (exitSpot && Math.abs(player.x - exitSpot.x) <= 0.85 && Math.abs(player.z - exitSpot.z) <= 0.62) {
      exitBuilding(false);
    }
  }

  // Update In-World Tossed Treat (works outdoors AND indoors!)
  if (world.tossedTreat.active && !paused) {
    const tt = world.tossedTreat;
    const getGH = activeBuilding
      ? () => 0
      : (x: number, z: number) => world.getGroundHeight(x, z, state.save.bridgeRepaired, state.save.puzzles);
    const isBlk = activeBuilding
      ? (x: number, z: number) => interiors.isBlocked(activeBuilding!, x, z)
      : (x: number, z: number) => world.isBlocked(x, z, state.save.bridgeRepaired, state.save.puzzles);
    world.updateTossedTreat(dt, getGH, isBlk);
    const eater = tt.assignedDogId ? dogActorMap.get(tt.assignedDogId) : null;
    if (!eater || tt.age > 10) {
      world.clearTossedTreat();
    } else {
      eater.sendToAction(tt.x, tt.z, 0.35);
      if (Math.hypot(eater.x - tt.x, eater.z - tt.z) < 1.35 && tt.age > 0.25) {
        const treatId = tt.treatId;
        world.clearTossedTreat();
        const res = state.consumePackTreat(treatId, eater.def.id, getActiveWarmthMult());
        if (res.ok) {
          applyTreatPepBuff(treatId);
          cozyAudio.playCrunch();
          cozyAudio.playHeartChime();
          eater.playHappy(1.6);
          eater.showEmote(res.favorite ? '🤩' : '😋', 1.8);
          world.spawnBurstParticles(new THREE.Vector3(eater.x, eater.y + 0.7, eater.z), 0xffd268, 16);
          const rec = TREAT_RECIPES.find((r) => r.id === treatId);
          awardWorldVisualReward(
            'warmth',
            res.warmth,
            eater.x,
            eater.y + 1.2,
            eater.z,
            `${res.favorite ? '🧡 FAVORITE! ' : ''}+${res.warmth} ✨${res.heartBoosted ? ' ❤️' : ''}`,
            res.favorite ? 'heart' : 'gold'
          );
          hud.pushToast(
            `${rec?.icon ?? '🦴'} ${res.dogName} munched ${rec?.name ?? 'treat'}! ${rec?.buffLabel ?? ''} (+${res.warmth} ✨${res.heartBoosted ? ' · +1 ❤️' : ''})`
          );
        }
      }
    }
  }

  if (!activeBuilding) {
    // Auto-discover fast-travel signposts when exploring!
    for (const sp of SIGNPOSTS) {
      if (!state.save.discoveredSignposts.includes(sp.id) && Math.hypot(player.x - sp.pos.x, player.z - sp.pos.z) < 6.5) {
        if (state.discoverSignpost(sp.id)) {
          cozyAudio.playHeartChime();
          awardWorldVisualReward('warmth', 8, sp.pos.x, 1.4, sp.pos.z, `🪧 ${sp.label} +8 ✨`, 'gold');
          hud.pushToast(`🪧 Discovered ${sp.label}!`);
        }
      }
    }

    // Live Bramble Ridge Mossy Counterweight Pressure Slab check (Pack Stay OR Player Standing!)
    if (!state.save.puzzles.ridgeTunnelDug) {
      const slabX = world.ridgeSlabPos.x;
      const slabZ = world.ridgeSlabPos.z;
      let weighted = Math.hypot(player.x - slabX, player.z - slabZ) < 1.55;
      if (!weighted) {
        for (const d of state.getWalkingPack()) {
          const da = dogActorMap.get(d.id);
          if (da && Math.hypot(da.x - slabX, da.z - slabZ) < 1.85) {
            weighted = true;
            break;
          }
        }
      }
      ridgeSlabWeighted = weighted;
      world.setRidgeSlabWeighted(weighted);
      if (weighted !== prevRidgeSlabWeighted) {
        prevRidgeSlabWeighted = weighted;
        cozyAudio.playStoneSlab(weighted);
        if (weighted) {
          hud.pushToast('🐾 Mossy Slab pressed! Golden vines lit — dig Pippin’s Root Burrow!');
        }
      }
    } else {
      ridgeSlabWeighted = true;
      world.setRidgeSlabWeighted(true);
    }

    // Playable Multi-Ball Physics Fetch & Independent Pack Chasing/Returning Loop!
    if (world.getActiveFetchBallCount() > 0 && !paused) {
      const walkingPack = state.getWalkingPack();
      const walkingIdSet = new Set(walkingPack.map((d) => d.id));
      const getGroundH = (x: number, z: number) =>
        world.getGroundHeight(x, z, state.save.bridgeRepaired, state.save.puzzles);
      const isBlockedOutdoor = (x: number, z: number) =>
        world.isBlocked(x, z, state.save.bridgeRepaired, state.save.puzzles);

      world.updateFetchBalls(dt, getGroundH, isBlockedOutdoor, (_bx, _by, _bz, intensity) => {
        cozyAudio.playBallBounce(intensity);
      });

      // Reserve dogs already carrying or validly assigned to an active ball
      const claimedDogs = new Set<string>();
      for (const ball of world.fetchBalls) {
        if (!ball.active) continue;
        if (ball.carriedByDogId && walkingIdSet.has(ball.carriedByDogId)) {
          claimedDogs.add(ball.carriedByDogId);
        } else if (ball.assignedDogId && walkingIdSet.has(ball.assignedDogId)) {
          claimedDogs.add(ball.assignedDogId);
        } else {
          ball.assignedDogId = null;
        }
      }

      for (const ball of world.fetchBalls) {
        if (!ball.active) continue;

        // Safety cleanup if a ball bounced unreachable (>16s) or carrier somehow stalled (>18s)
        if ((!ball.carriedByDogId && ball.age > 16) || (ball.carriedByDogId && ball.age > 18)) {
          world.clearFetchBall(ball.id);
          continue;
        }

        if (!ball.carriedByDogId) {
          if (!ball.assignedDogId) {
            let bestDog: DogActor | null = null;
            let bestDist = Infinity;
            for (const d of walkingPack) {
              if (claimedDogs.has(d.id)) continue;
              const da = dogActorMap.get(d.id);
              if (!da) continue;
              const dist = Math.hypot(da.x - ball.x, da.z - ball.z);
              if (dist < bestDist) {
                bestDist = dist;
                bestDog = da;
              }
            }
            if (bestDog) {
              ball.assignedDogId = bestDog.def.id;
              claimedDogs.add(bestDog.def.id);
            }
          }

          const chaser = ball.assignedDogId ? dogActorMap.get(ball.assignedDogId) : null;
          if (chaser) {
            chaser.sendToAction(ball.x, ball.z, 0.35);
            const distToBall = Math.hypot(chaser.x - ball.x, chaser.z - ball.z);
            const ballHeight = ball.y - getGroundH(ball.x, ball.z);
            if (distToBall < 1.25 && ballHeight < 1.15) {
              chaser.triggerBark({ lookAtX: player.x, showBubble: false });
              cozyAudio.playBark(chaser.def.barkPitch, chaser.def.barkPitch >= 1.25 ? 'yip' : 'woof');
              lastAnyBarkTime = elapsed;
              activeBarkBusyUntil = elapsed + 0.65;
              chaser.showEmote('🎾', 2.4);
              world.setFetchBallCarried(ball.id, chaser.def.id, chaser.x, chaser.y + 0.48, chaser.z);
            }
          }
        } else {
          const carrier = dogActorMap.get(ball.carriedByDogId);
          if (!carrier || !walkingIdSet.has(carrier.def.id)) {
            world.clearFetchBall(ball.id);
          } else {
            carrier.sendToAction(player.x, player.z, 0.35);
            world.setFetchBallCarried(ball.id, carrier.def.id, carrier.x, carrier.y + 0.48, carrier.z);
            if (Math.hypot(carrier.x - player.x, carrier.z - player.z) < 2.15) {
              world.clearFetchBall(ball.id);
              const cName = state.save.dogs[carrier.def.id]?.name ?? carrier.def.defaultName;

              // Multi-Dog Fetch Streak, Pack Relay Bonus & Every-5th-Catch Fetch Frenzy!
              if (elapsed <= fetchStreakExpiresAt) {
                fetchStreakCount += 1;
              } else {
                fetchStreakCount = 1;
                lastFetchDogId = null;
              }
              fetchStreakExpiresAt = elapsed + 12.0;
              const isRelay = Boolean(lastFetchDogId && lastFetchDogId !== carrier.def.id && fetchStreakCount >= 2);
              lastFetchDogId = carrier.def.id;

              const streakTier = fetchStreakCount >= 5 ? 7 : fetchStreakCount >= 3 ? 5 : fetchStreakCount >= 2 ? 4 : 3;
              const relayExtra = isRelay ? 6 : 0;
              const catchRes = state.recordFetchCatch(
                carrier.def.id,
                streakTier + relayExtra,
                fetchStreakCount,
                getActiveWarmthMult()
              );
              cozyAudio.playHeartChime();
              carrier.playHappy(1.35);
              carrier.showEmote(isRelay ? '⚡' : '❤️', 1.8);
              world.spawnBurstParticles(new THREE.Vector3(carrier.x, carrier.y + 0.7, carrier.z), 0xffcf6b, 14);
              awardWorldVisualReward(
                'warmth',
                catchRes.warmth,
                carrier.x,
                carrier.y + 1.2,
                carrier.z,
                isRelay ? `⚡ PAW RELAY! +${catchRes.warmth} ✨` : `🎾 +${catchRes.warmth} ✨${catchRes.heartBoosted ? ' ❤️' : ''}`,
                'gold'
              );

              if (fetchStreakCount > 0 && fetchStreakCount % 5 === 0) {
                const toyTier = state.save.gearTiers.fetch_toy ?? 0;
                const frenzyMult =
                  (hasSkillPerk(state.save, 'relay_ace') ? 1.4 : 1.0) * (toyTier >= 3 ? 1.5 : 1.0);
                const frenzyBonus = Math.round(12 * frenzyMult * getActiveWarmthMult());
                state.save.warmth += frenzyBonus;
                state.persist();
                cozyAudio.playRescueFanfare();
                celebrationZoomPulse = 0.6;
                for (const d of walkingPack) dogActorMap.get(d.id)?.triggerZoomies();
                world.spawnBurstParticles(new THREE.Vector3(player.x, player.y + 1.1, player.z), 0xffe46b, 26);
                awardWorldVisualReward(
                  'warmth',
                  frenzyBonus,
                  player.x,
                  player.y + 1.6,
                  player.z,
                  `🔥 ${fetchStreakCount}× FETCH FRENZY! +${frenzyBonus} ✨`,
                  'gold'
                );
                hud.pushToast(`🔥 ${fetchStreakCount}× Fetch Frenzy! Golden Acorn bonus (+${frenzyBonus} ✨) & Pack Zoomies!`);
              } else {
                hud.pushToast(
                  `🎾 ${isRelay ? 'Paw Relay! ' : ''}Good catch, ${cName}!${fetchStreakCount >= 2 ? ` (${fetchStreakCount}× Streak)` : ''} +${catchRes.warmth} ✨${catchRes.heartBoosted ? ' · +1 ❤️' : ''}`
                );
              }
            }
          }
        }
      }
    }

    // Pack-Alerted Daily Buried/Creek Treasures: matching pack dog pops ❗ and barks excitedly when nearby!
    if (!paused) {
      const alertRange = 8.5 * getActiveTreasureRangeMult();
      for (const dtNode of world.dailyTreasures) {
        if (!dtNode.activeToday || dtNode.claimed || dtNode.alerted) continue;
        const helper = state.hasTalentInPack(dtNode.method);
        if (!helper) continue;
        const da = dogActorMap.get(helper.id);
        if (!da) continue;
        if (Math.hypot(da.x - dtNode.x, da.z - dtNode.z) < alertRange || Math.hypot(player.x - dtNode.x, player.z - dtNode.z) < alertRange) {
          dtNode.alerted = true;
          da.triggerBark({ doubleBark: true, lookAtX: dtNode.x, bubbleText: dtNode.method === 'splasher' ? '💦!' : '🕳️!', showBubble: true });
          cozyAudio.playBark(helper.barkPitch, 'playful_double', 0.9);
          hud.pushToast(`🐾 ${state.save.dogs[helper.id].name} sniffed out a ${dtNode.label} nearby!`);
        }
      }
    }

    // Update Orchard Herding Pixel-Art Ducks Puzzle (strictly paused while UI modals are open!)
    if (!paused) {
      const walkingActors = state
        .getWalkingPack()
        .map((d) => dogActorMap.get(d.id))
        .filter((a): a is DogActor => Boolean(a));
      for (const duck of world.herdDucks) {
        if (duck.herded) {
          const swimDx = Math.cos(elapsed * 0.8 + duck.phase) * 0.6;
          if (Math.abs(swimDx) > 0.05) {
            duck.facing = swimDx >= 0 ? 1 : -1;
            duck.swimMesh.scale.x = duck.facing;
          }
          duck.group.position.set(
            duck.x + Math.sin(elapsed * 0.8 + duck.phase) * 0.6,
            0.05 + Math.sin(elapsed * 2.4 + duck.phase) * 0.025,
            duck.z + Math.cos(elapsed * 0.7 + duck.phase) * 0.6
          );
          continue;
        }
        // Steer away from player OR nearest walking pack dog (crouching calmly shrinks spook radius!)
        let herderX = player.x;
        let herderZ = player.z;
        let herderDist = player.crouching ? Math.hypot(player.x - duck.x, player.z - duck.z) * 1.45 : Math.hypot(player.x - duck.x, player.z - duck.z);
        for (const da of walkingActors) {
          const dd = Math.hypot(da.x - duck.x, da.z - duck.z);
          if (dd < herderDist) {
            herderDist = dd;
            herderX = da.x;
            herderZ = da.z;
          }
        }
        if (herderDist < 4.6 && herderDist > 0.1) {
          const awayX = (duck.x - herderX) / herderDist;
          const awayZ = (duck.z - herderZ) / herderDist;
          const toPondX = 24 - duck.x;
          const toPondZ = 72 - duck.z;
          const pd = Math.max(0.1, Math.hypot(toPondX, toPondZ));
          duck.vx = THREE.MathUtils.lerp(duck.vx, (awayX * 0.62 + (toPondX / pd) * 0.58) * 5.4, dt * 6);
          duck.vz = THREE.MathUtils.lerp(duck.vz, (awayZ * 0.62 + (toPondZ / pd) * 0.58) * 5.4, dt * 6);
          if (elapsed - lastDuckQuackTime > 1.35) {
            lastDuckQuackTime = elapsed;
            cozyAudio.playQuack();
          }
        } else {
          duck.vx *= Math.max(0, 1 - dt * 5);
          duck.vz *= Math.max(0, 1 - dt * 5);
        }
        duck.x = THREE.MathUtils.clamp(duck.x + duck.vx * dt, 6, 42);
        duck.z = THREE.MathUtils.clamp(duck.z + duck.vz * dt, 48, 92);
        const spd = Math.hypot(duck.vx, duck.vz);
        duck.group.position.set(duck.x, Math.abs(Math.sin(elapsed * 9.5 + duck.phase)) * (spd > 0.4 ? 0.1 : 0), duck.z);
        if (Math.abs(duck.vx) > 0.22) {
          duck.facing = duck.vx >= 0 ? 1 : -1;
          duck.walkMesh.scale.x = duck.facing;
        }
        duck.walkMesh.rotation.z = spd > 0.4 ? Math.sin(elapsed * 12 + duck.phase) * 0.06 : 0;
        if (Math.hypot(duck.x - 24, duck.z - 72) < 5.2) {
          duck.herded = true;
          duck.setSwimming(true);
          duck.swimMesh.scale.x = duck.facing;
          duck.x = 24 + (Math.random() - 0.5) * 3.2;
          duck.z = 72 + (Math.random() - 0.5) * 3.2;
          cozyAudio.playSplash();
          cozyAudio.playHeartChime();
          world.spawnBurstParticles(new THREE.Vector3(duck.x, 0.4, duck.z), 0x8ce8ff, 14);
          const total = state.incrementDucksHerded();
          awardWorldVisualReward('warmth', 6, duck.x, 0.9, duck.z, total >= 4 ? '🦆 4/4! +15 ★' : `🦆 ${total}/4 +6 ✨`, 'sage');
          if (total >= 4) celebrationZoomPulse = 0.65;
          hud.pushToast(total >= 4 ? '🦆 All 4 ducks safe! Clover is ecstatic!' : `🦆 Duck herded (${total}/4)`);
        }
      }
    }
  }

  // Smooth HD-2D Camera & Indoor / Outdoor Atmosphere (Zero shader recompiles!)
  const playerGroundY = activeBuilding
    ? 0
    : world.getGroundHeight(player.x, player.z, state.save.bridgeRepaired, state.save.puzzles);
  let desiredTarget: THREE.Vector3;
  if (activeBuilding) {
    const rInfo = interiors.getRoomInfo(activeBuilding);
    desiredTarget = new THREE.Vector3(
      THREE.MathUtils.lerp(rInfo.centerX, player.x, 0.34),
      0.85,
      THREE.MathUtils.lerp(rInfo.centerZ + 0.55, player.z, 0.4)
    );
  } else {
    desiredTarget = new THREE.Vector3(player.x, 0.85 + player.y, player.z);
  }
  const camAlpha = 1 - Math.exp(-8.5 * dt);
  camTarget.lerp(desiredTarget, camAlpha);
  const baseOrtho = activeBuilding ? 10.6 : player.sittingBenchId || hud.postcardMode ? 11.2 : 15.8;
  const targetOrthoH = baseOrtho - (celebrationZoomPulse > 0 ? Math.sin(Math.min(1, celebrationZoomPulse) * Math.PI) * 0.6 : 0);
  if (Math.abs(currentOrthoH - targetOrthoH) > 0.01) {
    currentOrthoH = THREE.MathUtils.lerp(currentOrthoH, targetOrthoH, Math.min(1, dt * 5.4));
    updateOrthoFrustum(currentOrthoH);
  }
  const targetOffset = activeBuilding
    ? indoorCamOffset
    : player.sittingBenchId || hud.postcardMode
      ? sitCamOffset
      : baseCamOffset;
  // Rigidly lock camera position to camTarget + targetOffset so walking smoothly pans
  // without lagging behind camTarget or causing lookAt() yaw/pitch/tilt motion sickness.
  camera.position.copy(camTarget).add(targetOffset);
  camera.lookAt(camTarget);

  const preset = MOOD_PRESETS[phase];
  const season = state.getSeason();
  const sTint = SEASON_TINTS[season];
  const fogExp = scene.fog as THREE.FogExp2;

  if (activeBuilding) {
    const rInfo = interiors.getRoomInfo(activeBuilding);
    fogExp.density = 0;
    (scene.background as THREE.Color).set(rInfo.bgColor);
    sunLight.position.set(rInfo.centerX - 6, 18, rInfo.centerZ + 8);
    sunLight.target.position.set(rInfo.centerX, 0, rInfo.centerZ);
    sunLight.target.updateMatrixWorld();
    sunLight.color.set('#fff3d6');
    sunLight.intensity = 0.65;
    hemiLight.color.set('#fff0d6');
    hemiLight.groundColor.set('#735844');
    hemiLight.intensity = 0.92;
    playerTwilightFill.intensity = 0;

    composerHandle.setMood({
      bloomStrength: 0.24,
      blurAmount: 0.0,
      tint: new THREE.Color(1.04, 1.01, 0.95),
      vignette: 0.16,
      saturation: 1.16
    });
  } else {
    fogExp.density = weather === 'rain' ? 0.0058 : season === 'winter' ? 0.0042 : 0.0028;
    sunLight.position.set(camTarget.x + preset.sunPos.x * 0.7, preset.sunPos.y, camTarget.z + preset.sunPos.z * 0.7);
    sunLight.target.position.copy(camTarget);
    sunLight.target.updateMatrixWorld();

    playerTwilightFill.position.set(player.x, 1.8, player.z + 2.0);
    const desiredFill = phase === 'twilight' ? 2.4 : phase === 'golden' ? 0.55 : weather === 'rain' ? 0.5 : 0;
    playerTwilightFill.intensity = THREE.MathUtils.lerp(playerTwilightFill.intensity, desiredFill, Math.min(1, dt * 3));

    const rainFactor = weather === 'rain' ? 0.36 : 0;
    const rainBlue = new THREE.Color('#6b88a3');
    const lerpRate = Math.min(1, dt * 2.8);
    activeSky.lerp(preset.sky.clone().lerp(sTint.fogTint, phase === 'twilight' ? 0.1 : 0.35).lerp(rainBlue, rainFactor), lerpRate);
    activeFog.lerp(preset.fog.clone().lerp(sTint.fogTint, phase === 'twilight' ? 0.1 : 0.42).lerp(rainBlue, rainFactor), lerpRate);
    activeSun.lerp(preset.sun.clone().lerp(new THREE.Color('#c8dce8'), rainFactor * 0.55), lerpRate);
    activeHemiSky.lerp(preset.hemiSky, lerpRate);
    activeHemiGnd.lerp(preset.hemiGround, lerpRate);
    const combinedTint = preset.tint.clone().multiply(sTint.tint).lerp(new THREE.Color(0.93, 0.98, 1.06), rainFactor * 0.65);
    activeTint.lerp(combinedTint, lerpRate);

    (scene.background as THREE.Color).copy(activeSky);
    fogExp.color.copy(activeFog);
    sunLight.color.copy(activeSun);
    sunLight.intensity = THREE.MathUtils.lerp(sunLight.intensity, preset.sunInt * (1 - rainFactor * 0.35), lerpRate);
    hemiLight.color.copy(activeHemiSky);
    hemiLight.groundColor.copy(activeHemiGnd);
    hemiLight.intensity = THREE.MathUtils.lerp(hemiLight.intensity, preset.hemiInt, lerpRate);

    composerHandle.setMood({
      bloomStrength: preset.bloom + (bonfireActive ? 0.1 : 0),
      blurAmount: 0.0, // Crisp neo-16-bit Stardew pixel sharpness edge-to-edge!
      tint: activeTint,
      vignette: preset.vignette,
      saturation: preset.sat + sTint.satBoost - rainFactor * 0.06
    });
  }

  // Actors + tactile footstep dust puffs & soft step audio + player breadcrumb trail for smart dog pathfinding
  const playerSpeed = Math.hypot(actualVelX, actualVelZ);
  player.updateVisuals(dt, elapsed, actualVelX, actualVelZ, 0, playerGroundY);
  const lastCrumb = playerTrail[playerTrail.length - 1];
  if (!lastCrumb || Math.hypot(player.x - lastCrumb.x, player.z - lastCrumb.z) >= 1.05) {
    const isSpotClear = activeBuilding
      ? !interiors.isBlocked(activeBuilding, player.x, player.z)
      : !world.isBlocked(player.x, player.z, state.save.bridgeRepaired, state.save.puzzles);
    if (isSpotClear) {
      playerTrail.push({ x: player.x, z: player.z });
      if (playerTrail.length > 48) playerTrail.shift();
    }
  }
  if (playerSpeed > 0.6 && !paused) {
    stepDistAccum += playerSpeed * dt;
    if (stepDistAccum >= 1.25) {
      stepDistAccum = 0;
      cozyAudio.playSoftStep(activeBuilding !== null);
      if (!activeBuilding) {
        world.spawnFootstepPuff(player.x, playerGroundY, player.z);
      }
    }
  } else {
    stepDistAccum = 0;
  }

  const walkingIds = state.getWalkingPack().map((d) => d.id);
  const rescuedIds = state.getRescuedDogs().map((d) => d.id);
  const yardAttractors = YARD_PROPS.filter((p) => state.save.placedYardProps.includes(p.id)).map(
    (p) => new THREE.Vector2(p.pos.x, p.pos.z)
  );

  const activeDistractions = activeBuilding
    ? []
    : [
        ...world.getDynamicDistractions(),
        ...villagerActors.map((v) => ({
          id: `vill_${v.def.id}`,
          x: v.x,
          z: v.z,
          kind: 'villager' as const,
          emote: '💛'
        }))
      ];

  // Smart Single-Speaker Ambient Pack Bark Coordinator (situational, natural cooldowns, zero cacophony!)
  const handleAmbientBark = (dog: DogActor, reason: AmbientBarkReason, lookAtX?: number) => {
    if (paused || hud.postcardMode || activeBuilding) return;
    if (elapsed < nextAmbientBarkAllowedAt || elapsed < activeBarkBusyUntil) return;
    const dist = Math.hypot(dog.x - player.x, dog.z - player.z);
    if (dist > 16.5) return;

    const volScale = THREE.MathUtils.clamp(1.0 - dist / 18.5, 0.3, 0.9);
    const isSmall = dog.def.barkPitch >= 1.25;
    let style: BarkStyle = isSmall ? 'yip' : 'woof';
    let word = isSmall ? 'yip!' : dog.def.barkPitch <= 0.85 ? 'woof!' : 'arf!';

    if (reason === 'butterfly' || reason === 'play_start' || reason === 'play_tag') {
      style = Math.random() < 0.55 ? 'playful_double' : isSmall ? 'yip' : 'woof';
      word = style === 'playful_double' ? (isSmall ? 'yip!' : 'arf!') : isSmall ? 'yip!' : 'woof!';
    } else if (reason === 'campfire' || reason === 'forage' || reason === 'idle') {
      style = Math.random() < 0.72 ? 'boof' : 'woof';
      word = style === 'boof' ? 'boof' : word;
    } else if (reason === 'water') {
      style = Math.random() < 0.45 ? 'playful_double' : isSmall ? 'yip' : 'woof';
    } else if (reason === 'catchup') {
      style = isSmall ? 'yip' : 'woof';
      word = 'arf!';
    }

    const isDouble = style === 'playful_double';
    dog.triggerBark({ doubleBark: isDouble, lookAtX, bubbleText: word, showBubble: true });
    cozyAudio.playBark(dog.def.barkPitch, style, volScale);

    lastAnyBarkTime = elapsed;
    activeBarkBusyUntil = elapsed + (isDouble ? 0.85 : 0.6);
    nextAmbientBarkAllowedAt = elapsed + 7.5 + Math.random() * 6.0;
    nextIdleBarkDelay = 30 + Math.random() * 16;

    // Rare organic play-tag call-and-response (staggered 280ms so they never overlap chaotically!)
    if ((reason === 'play_start' || reason === 'play_tag') && dog.playPartnerId && Math.random() < 0.22) {
      const partner = dogActorMap.get(dog.playPartnerId);
      if (partner && Math.hypot(partner.x - player.x, partner.z - player.z) < 15) {
        activeBarkBusyUntil = elapsed + 1.15;
        window.setTimeout(() => {
          if (hud.isPausedByUI() || hud.postcardMode || activeBuilding) return;
          const pSmall = partner.def.barkPitch >= 1.25;
          partner.triggerBark({
            doubleBark: false,
            lookAtX: dog.x,
            bubbleText: pSmall ? 'yip!' : 'arf!',
            showBubble: true
          });
          cozyAudio.playBark(partner.def.barkPitch, pSmall ? 'yip' : 'woof', volScale * 0.88);
        }, 280);
      }
    }
  };

  for (const da of dogActors) {
    const st = state.save.dogs[da.def.id];
    // Indoors, only update walking pack dogs (keep outdoor strays/villager dogs undisturbed in the valley!)
    if (activeBuilding && !st.inWalkingPack) continue;
    const packIdx = bonfireActive && !activeBuilding ? rescuedIds.indexOf(da.def.id) : walkingIds.indexOf(da.def.id);
    const packCount = bonfireActive && !activeBuilding ? rescuedIds.length : walkingIds.length;
    const matchedLiveV = st.matchedVillagerId ? villagerActorMap.get(st.matchedVillagerId) : null;

    da.update({
      dt,
      timeSec: elapsed,
      state: st,
      player,
      playerSpeed,
      packIndex: Math.max(0, packIdx),
      packCount: Math.max(1, packCount),
      allDogs: activeBuilding ? dogActors.filter((x) => state.save.dogs[x.def.id].inWalkingPack) : dogActors,
      weather,
      bonfireActive: bonfireActive && !activeBuilding,
      packWaitMode,
      puzzleSolved: state.isDogPuzzleSolved(da.def.id),
      yardAttractorPositions: yardAttractors,
      matchedVillagerPos: matchedLiveV ? new THREE.Vector2(matchedLiveV.x, matchedLiveV.z) : null,
      playerTrail,
      isBlocked: activeBuilding
        ? (x, z) => interiors.isBlocked(activeBuilding!, x, z)
        : (x, z, allowWater) => world.isBlocked(x, z, state.save.bridgeRepaired, state.save.puzzles, allowWater),
      getGroundHeight: activeBuilding
        ? () => 0
        : (x, z) => world.getGroundHeight(x, z, state.save.bridgeRepaired, state.save.puzzles),
      cameraYaw: 0,
      isIndoors: activeBuilding !== null,
      distractions: activeDistractions,
      onAmbientBark: handleAmbientBark
    });
  }

  // Gentle rare ambient "boof" if the pack has been completely silent for 30-46s outdoors
  if (
    !paused &&
    !hud.postcardMode &&
    !activeBuilding &&
    !packWaitMode &&
    elapsed - lastAnyBarkTime > nextIdleBarkDelay &&
    elapsed >= nextAmbientBarkAllowedAt
  ) {
    const nearbyPack = state
      .getWalkingPack()
      .map((d) => dogActorMap.get(d.id))
      .filter((a): a is DogActor => Boolean(a) && Math.hypot(a!.x - player.x, a!.z - player.z) < 11.5);
    if (nearbyPack.length > 0) {
      const pick = nearbyPack[Math.floor(Math.random() * nearbyPack.length)];
      handleAmbientBark(pick, 'idle', player.x);
    } else {
      nextIdleBarkDelay += 12;
    }
  }

  if (activeBuilding) {
    interiors.update(elapsed, activeBuilding, state.save.puzzles);
  } else {
    const todayFest = getFestivalForDate(state.save.season, state.save.day);
    const isBlockedOutdoor = (x: number, z: number) =>
      world.isBlocked(x, z, state.save.bridgeRepaired, state.save.puzzles);
    villagerActors.forEach((va, idx) => {
      const vst = state.save.villagers[va.def.id];
      const hasPendingJun =
        va.def.id === 'jun' &&
        (state.save.foundRelics.some((r) => !state.save.donatedRelics.includes(r)) ||
          state.save.appraisedArtifacts.some((a) => !state.save.donatedArtifacts.includes(a)));
      const hasReadyStory = Boolean(getNextEligibleHeartEvent(state.save, va.def.id));
      const schedPos = getVillagerScheduledWaypoint(va.def.id, phase, weather, Boolean(todayFest));
      const vGroundY = world.getGroundHeight(va.x, va.z, state.save.bridgeRepaired, state.save.puzzles);
      va.update(
        dt,
        elapsed,
        0,
        bonfireActive,
        idx,
        !vst.talkedToday || hasPendingJun,
        vGroundY,
        schedPos,
        isBlockedOutdoor,
        hasReadyStory
      );
    });

    sanctuaryGrid.update(elapsed);
    world.updateAtmosphere(elapsed, dt, phase, weather, bonfireActive, player.x, player.z, state.save.puzzles, state.getSeason());

    // Gentle ambient campfire crackle when relaxing near the Cloverbrook Square campfire!
    if (
      !paused &&
      world.isCampfireLit() &&
      Math.hypot(player.x - 1, player.z - 2) < 9.5 &&
      elapsed - lastCampfireCrackleTime > 1.85 + Math.sin(elapsed * 2.3) * 0.55
    ) {
      lastCampfireCrackleTime = elapsed;
      cozyAudio.playCampfireCrackle(false);
    }
  }

  // World-only target prompt & glowing ground reticle!
  const bDefNow = activeBuilding ? BUILDING_DEFS.find((b) => b.id === activeBuilding) : null;
  hud.updateLiveClock(
    world.getZoneAt(activeBuilding ? outdoorReturnPos.x : player.x, activeBuilding ? outdoorReturnPos.z : player.z),
    bDefNow ? `${bDefNow.icon} ${bDefNow.name}` : null
  );
  currentWorldTarget =
    paused || hud.postcardMode || buildingTransitionBusy
      ? null
      : player.sittingBenchId
        ? { key: 'E', label: 'Stand', worldX: player.x, worldZ: player.z, action: () => standUpFromBench(true) }
        : findBestWorldTarget();
  hud.setContextPrompt(currentWorldTarget);

  if (currentWorldTarget && !player.sittingBenchId && !paused && !hud.postcardMode) {
    const retY = activeBuilding
      ? 0
      : world.getGroundHeight(
          currentWorldTarget.worldX,
          currentWorldTarget.worldZ,
          state.save.bridgeRepaired,
          state.save.puzzles
        );
    camera.updateMatrixWorld();
    const anchor = new THREE.Vector3(
      currentWorldTarget.worldX,
      retY + (currentWorldTarget.worldY ?? 1.65),
      currentWorldTarget.worldZ
    );
    anchor.project(camera);
    const sx = (anchor.x * 0.5 + 0.5) * window.innerWidth;
    const sy = (-anchor.y * 0.5 + 0.5) * window.innerHeight;
    const inFront = anchor.z >= -1 && anchor.z <= 1;
    hud.updateWorldBubbleScreenPos(sx, sy, inFront);
  } else {
    hud.updateWorldBubbleScreenPos(0, 0, false);
  }

  composerHandle.composer.render();
}

(window as unknown as Record<string, unknown>).__CLOVERBROOK_DEBUG__ = {
  setInputMode: (mode: InputMode | null) => inputManager.setForcedMode(mode),
  setGraphicsQuality: (q: GraphicsQuality) => applyGraphicsQuality(q),
  getGraphicsQuality: () => graphicsQuality,
  teleport: (x: number, z: number) => {
    if (activeBuilding) exitBuilding(true);
    player.x = x;
    player.z = z;
    resetPlayerTrail(x, z);
  },
  enterBuilding: (id: BuildingId) => enterBuilding(id, true),
  exitBuilding: () => exitBuilding(true),
  getActiveBuilding: () => activeBuilding,
  getInteriorState: () => ({
    activeBuilding,
    interiorActive: interiors.getActiveBuilding(),
    sanctuaryVisible: interiors.isRoomVisible('sanctuary'),
    isRoomVisible: (id: BuildingId) => interiors.isRoomVisible(id),
    camTarget: {
      x: Number(camTarget.x.toFixed(2)),
      y: Number(camTarget.y.toFixed(2)),
      z: Number(camTarget.z.toFixed(2))
    },
    orthoH: Number(currentOrthoH.toFixed(2))
  }),
  openSluice: () => hud.openWatermillSluice(),
  openWindmill: () => hud.openWindmillGears(),
  gamepadNav: (dx: number, dy: number) => hud.handleGamepadModalNav(dx, dy),
  gamepadConfirm: () => hud.handleGamepadModalConfirm(),
  closeModal: () => hud.closeModal(),
  throwFetch: () => throwFetchBallAction(),
  triggerTestBark: (dogId?: string, style: BarkStyle = 'playful_double') => {
    const targetId = dogId ?? state.getWalkingPack()[0]?.id ?? 'bramble';
    const da = dogActorMap.get(targetId);
    if (!da) return false;
    da.triggerBark({
      doubleBark: style === 'playful_double',
      lookAtX: player.x,
      bubbleText: style === 'boof' ? 'boof' : da.def.barkPitch >= 1.25 ? 'yip!' : 'woof!',
      showBubble: true
    });
    cozyAudio.playBark(da.def.barkPitch, style, 0.95);
    return true;
  },
  getFetchBalls: () =>
    world.fetchBalls
      .filter((b) => b.active)
      .map((b) => ({
        id: b.id,
        assignedDogId: b.assignedDogId,
        carriedByDogId: b.carriedByDogId,
        x: Number(b.x.toFixed(2)),
        z: Number(b.z.toFixed(2))
      })),
  getPackBehaviors: () =>
    state.getWalkingPack().map((d) => {
      const a = dogActorMap.get(d.id);
      return {
        id: d.id,
        behavior: a?.packBehavior ?? null,
        partner: a?.playPartnerId ?? null,
        distraction: a?.distractionTargetId ?? null,
        x: Number((a?.x ?? 0).toFixed(2)),
        z: Number((a?.z ?? 0).toFixed(2))
      };
    }),
  setPhase: (p: TimePhase) => state.setTimePhase(p),
  advanceTime: (minutes: number) => {
    const res = state.advanceTime(minutes);
    state.persist();
    if (res.curfewTriggered) triggerCurfewPassOut();
    return { timeMinutes: state.save.timeMinutes, clock: state.formatClock(), ...res };
  },
  skipToCurfew: () => {
    state.save.timeMinutes = CALENDAR_CONFIG.curfewMinutes;
    triggerCurfewPassOut();
    return { day: state.save.day, season: state.save.season, drowsyMorning: state.save.drowsyMorning };
  },
  advanceDay: (wasCurfew = false) => {
    const evt = state.startNewDay(wasCurfew);
    syncWorldFromState();
    return evt;
  },
  advanceSeason: () => {
    const next = state.cycleSeason();
    world.respawnSeasonalForage(next, state.save.worldFlags.lanternConservatory);
    syncWorldFromState();
    return { season: next, day: state.save.day };
  },
  setSeason: (s: SeasonType) => {
    state.setSeason(s);
    world.respawnSeasonalForage(s, state.save.worldFlags.lanternConservatory);
    syncWorldFromState();
  },
  setWeather: (w: 'sunny' | 'rain') => {
    state.save.weather = w;
    state.persist();
  },
  setLuck: (val: number) => {
    state.save.dailyLuck = Math.max(0.75, Math.min(1.35, val));
    state.persist();
    return state.save.dailyLuck;
  },
  grantResources: (opts: {
    warmth?: number;
    renown?: number;
    pep?: number;
    seaGlass?: number;
    ingredients?: Partial<Record<IngredientId, number>>;
    treats?: Partial<Record<TreatId, number>>;
    consumables?: Partial<Record<ConsumableId, number>>;
    containers?: Partial<Record<MysteryContainerId, number>>;
  }) => {
    if (opts.warmth) state.save.warmth += opts.warmth;
    if (opts.renown) state.save.renown += opts.renown;
    if (typeof opts.pep === 'number') state.save.pep = Math.max(0, Math.min(state.save.maxPep, opts.pep));
    if (opts.seaGlass) state.save.ingredients.sea_glass = (state.save.ingredients.sea_glass ?? 0) + opts.seaGlass;
    if (opts.ingredients) {
      for (const [k, v] of Object.entries(opts.ingredients)) {
        const id = k as IngredientId;
        state.save.ingredients[id] = (state.save.ingredients[id] ?? 0) + (v ?? 0);
      }
    }
    if (opts.treats) {
      for (const [k, v] of Object.entries(opts.treats)) {
        const id = k as TreatId;
        state.save.treats[id] = (state.save.treats[id] ?? 0) + (v ?? 0);
      }
    }
    if (opts.consumables) {
      for (const [k, v] of Object.entries(opts.consumables)) {
        const id = k as ConsumableId;
        state.save.consumables[id] = (state.save.consumables[id] ?? 0) + (v ?? 0);
      }
    }
    if (opts.containers) {
      for (const [k, v] of Object.entries(opts.containers)) {
        const id = k as MysteryContainerId;
        state.save.mysteryContainers[id] = (state.save.mysteryContainers[id] ?? 0) + (v ?? 0);
      }
    }
    state.syncProgressUnlocks(true);
    state.persist();
    syncWorldFromState();
    return { warmth: state.save.warmth, renown: state.save.renown, pep: state.save.pep };
  },
  grantSkillXp: (skillId: SkillId, xp: number) => {
    const res = awardSkillXp(state.save, skillId, xp);
    state.persist();
    return res;
  },
  setGearTier: (gearId: GearId, tier: number) => {
    state.save.gearTiers[gearId] = Math.max(0, Math.min(4, tier));
    state.persist();
    return state.save.gearTiers;
  },
  setVillagerHearts: (villagerId: string, hearts: number) => {
    const v = state.save.villagers[villagerId];
    if (!v) return null;
    const clamped = Math.max(0, Math.min(10, hearts));
    v.hearts = clamped;
    v.friendshipPts = clamped * 100;
    state.persist();
    return v;
  },
  setDogHearts: (dogId: string, hearts: number) => {
    const d = state.save.dogs[dogId];
    if (!d) return null;
    d.rescued = true;
    d.hearts = Math.max(0, Math.min(5, hearts));
    state.persist();
    return d;
  },
  triggerFestival: (season: SeasonType, day: number) => {
    state.save.season = season;
    state.save.day = day;
    state.persist();
    syncWorldFromState();
    const fest = getFestivalForDate(season, day);
    if (fest) hud.openFestivalModal(fest);
    return fest ?? null;
  },
  openModal: (kind: ModalKind) => hud.openModal(kind),
  solvePuzzle: (dogId: string) => {
    if (dogId === 'biscuit') {
      state.save.puzzles.bakerySpiceProgress = 3;
      state.save.puzzles.bakeryCrumbsFound = [0, 1, 2];
    }
    if (dogId === 'maple') {
      state.save.puzzles.windmillPinFound = true;
      state.save.puzzles.windmillFixed = true;
    }
    if (dogId === 'clover') state.save.puzzles.ducksHerded = 4;
    if (dogId === 'puddles') {
      state.save.puzzles.sluiceIntakePulled = true;
      state.save.puzzles.sluiceBalanced = true;
      state.save.puzzles.sluiceLeversPulled = [0, 1];
    }
    if (dogId === 'pippin') state.save.puzzles.ridgeTunnelDug = true;
    if (dogId === 'mochi') {
      state.save.puzzles.lakeLanternProgress = 4;
      state.save.puzzles.lakeLanternsLit = [0, 1, 2, 3];
    }
    if (dogId === 'barnaby') {
      state.save.bridgeRepaired = true;
      state.save.worldFlags.bridgeRepaired = true;
      state.save.puzzles.runeProgress = 4;
    }
    state.persist();
    syncWorldFromState();
  },
  getState: () => ({
    player: { x: player.x, z: player.z },
    activeBuilding,
    zone: world.getZoneAt(activeBuilding ? outdoorReturnPos.x : player.x, activeBuilding ? outdoorReturnPos.z : player.z),
    day: state.save.day,
    year: state.save.year,
    season: state.save.season,
    clock: state.formatClock(),
    timeMinutes: state.save.timeMinutes,
    weather: state.save.weather,
    tomorrowWeather: state.save.tomorrowWeather,
    dailyLuck: state.save.dailyLuck,
    pep: state.save.pep,
    maxPep: state.save.maxPep,
    drowsyMorning: state.save.drowsyMorning,
    rescuedCount: state.getRescuedDogs().length,
    renown: state.save.renown,
    warmth: state.save.warmth,
    fetchCount: state.save.fetchCount,
    foundRelics: state.save.foundRelics,
    donatedRelics: state.save.donatedRelics,
    worldFlags: state.save.worldFlags,
    completedBundles: state.save.completedBundles,
    gearTiers: state.save.gearTiers,
    skills: state.save.skills,
    expedition: state.save.expedition,
    sunbeamIsle: state.save.sunbeamIsle,
    foundSecretNotes: state.save.foundSecretNotes,
    caughtLegendaries: state.save.caughtLegendaries,
    attendedFestivals: state.save.attendedFestivals,
    villagers: state.save.villagers,
    puzzles: state.save.puzzles
  })
};

animate();
