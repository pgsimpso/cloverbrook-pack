import * as THREE from 'three';
import { assets, LoadedSpritePair } from './assetLoader';
import { DogDef, DogRuntimeState, VillagerDef, WeatherType } from '../data/types';
import {
  findLocalAStarPath,
  findNearestWalkable,
  hasLineOfSight,
  Point2D,
  smoothPath,
  steerAroundLocalObstacle
} from './dogPathfinder';
import type { DistractionSpot } from './worldBuilder';

export type PackBehaviorMode = 'swarm' | 'distracted' | 'play_chase' | 'play_greet' | 'catchup';
export type AmbientBarkReason =
  | 'butterfly'
  | 'water'
  | 'villager'
  | 'campfire'
  | 'forage'
  | 'play_start'
  | 'play_tag'
  | 'catchup'
  | 'idle';

export interface EmoteHandle {
  sprite: THREE.Sprite;
  timer: number;
}

type PlayerDirBank = 'down' | 'up' | 'side' | 'dr' | 'ur';

interface PlayerDirSet {
  idle: LoadedSpritePair;
  walk: [LoadedSpritePair, LoadedSpritePair, LoadedSpritePair, LoadedSpritePair];
}

/**
 * Full 8-Directional (5 unique angles x flip) Protagonist with 4-beat distance-locked walks,
 * true bench sitting, gentle dog petting, cheerful whistle wave, and living idle blinks!
 */
export class PlayerActor {
  public readonly group = new THREE.Group();
  public readonly mesh: THREE.Mesh;
  public readonly shadow: THREE.Mesh;

  private dirSets: Record<PlayerDirBank, PlayerDirSet>;
  private sitPair: LoadedSpritePair;
  private petPair: LoadedSpritePair;
  private happyPair: LoadedSpritePair;
  private blinkPair: LoadedSpritePair;

  private dirBank: PlayerDirBank = 'down';
  private flipX = 1; // 1 = normal/right, -1 = mirrored left
  public lookDirX = 0;
  public lookDirZ = 1;
  private strideDist = 0;
  private petAnimTimer = 0;
  private happyAnimTimer = 0;
  private blinkTimer = 3.2;
  private emote: EmoteHandle;

  public x = -43.5;
  public y = 0;
  public z = 2.0;
  public crouching = false;
  public sittingBenchId: string | null = null;

  constructor(scene: THREE.Scene) {
    const loadDir = (prefix: string): PlayerDirSet => {
      const idle = assets.getSprite(`${prefix}_idle`);
      const w1 = assets.getSprite(`${prefix}_walk1`);
      const w2 = assets.getSprite(`${prefix}_walk2`);
      const w3 = assets.getSprite(`${prefix}_walk3`);
      return { idle, walk: [w1, w2, w3, idle] };
    };

    this.dirSets = {
      down: loadDir('player_down'),
      up: loadDir('player_up'),
      side: loadDir('player_side'),
      dr: loadDir('player_dr'),
      ur: loadDir('player_ur')
    };
    this.sitPair = assets.getSprite('player_sit');
    this.petPair = assets.getSprite('player_pet');
    this.happyPair = assets.getSprite('player_happy');
    this.blinkPair = assets.getSprite('player_down_blink');

    this.group.position.set(this.x, 0, this.z);
    // Exact 80:92 aspect ratio matching scale-locked protagonist animation sheets!
    this.mesh = assets.createBillboardMesh('player_down_idle', 1.68, 1.93, { normalScale: 0.72 });
    this.shadow = assets.createContactShadow(0.56, 0.4);

    const emoteMat = new THREE.SpriteMaterial({
      map: assets.createEmoteCanvasTexture('❤️'),
      transparent: true,
      opacity: 0,
      depthTest: false
    });
    const emoteSpr = new THREE.Sprite(emoteMat);
    emoteSpr.scale.set(0.82, 0.82, 1);
    emoteSpr.position.set(0, 2.32, 0);
    this.emote = { sprite: emoteSpr, timer: 0 };

    this.group.add(this.mesh, this.shadow, emoteSpr);
    scene.add(this.group);
  }

  public playPetPose(targetX: number, duration = 0.9): void {
    this.petAnimTimer = duration;
    this.happyAnimTimer = 0;
    if (Math.abs(targetX - this.x) > 0.15) {
      this.flipX = targetX >= this.x ? 1 : -1;
    }
  }

  public playHappyPose(duration = 1.1): void {
    this.happyAnimTimer = duration;
    this.flipX = 1;
    this.dirBank = 'down';
  }

  public showEmote(symbol: string, duration = 1.4): void {
    const tex = assets.createEmoteCanvasTexture(symbol);
    const mat = this.emote.sprite.material as THREE.SpriteMaterial;
    if (mat.map !== tex) {
      mat.map = tex;
    }
    mat.opacity = 1;
    this.emote.timer = duration;
  }

  private applySprite(pair: LoadedSpritePair): void {
    assets.applySpriteToMesh(this.mesh, pair);
  }

  private updateDirectionFromVelocity(vx: number, vz: number): void {
    // 8 crisp 45-degree directional sectors mapped to our 5 unique angles + horizontal mirror
    const sector = Math.round(Math.atan2(vz, vx) / (Math.PI / 4));
    if (sector === 2) {
      this.dirBank = 'down';
      this.flipX = 1;
    } else if (sector === -2) {
      this.dirBank = 'up';
      this.flipX = 1;
    } else if (sector === 0) {
      this.dirBank = 'side';
      this.flipX = 1;
    } else if (sector === 4 || sector === -4) {
      this.dirBank = 'side';
      this.flipX = -1;
    } else if (sector === 1) {
      this.dirBank = 'dr';
      this.flipX = 1;
    } else if (sector === 3) {
      this.dirBank = 'dr';
      this.flipX = -1;
    } else if (sector === -1) {
      this.dirBank = 'ur';
      this.flipX = 1;
    } else {
      // sector === -3 (North-West / Up-Left)
      this.dirBank = 'ur';
      this.flipX = -1;
    }
  }

  public updateVisuals(
    dt: number,
    timeSec: number,
    velX: number,
    velZ: number,
    cameraYaw: number,
    groundY = 0
  ): void {
    const speed = Math.hypot(velX, velZ);

    if (speed > 0.22) {
      this.lookDirX = velX / speed;
      this.lookDirZ = velZ / speed;
      this.updateDirectionFromVelocity(velX, velZ);
      this.happyAnimTimer = 0; // Walking immediately resumes stride!
    }

    let renderFlip = this.flipX;

    if (this.petAnimTimer > 0) {
      this.petAnimTimer -= dt;
      this.applySprite(this.petPair);
      this.mesh.position.y = 0;
    } else if (this.sittingBenchId) {
      this.applySprite(this.sitPair);
      renderFlip = 1;
      this.mesh.position.y = 0.16;
    } else if (this.happyAnimTimer > 0) {
      this.happyAnimTimer -= dt;
      this.applySprite(this.happyPair);
      renderFlip = 1;
      this.mesh.position.y = Math.abs(Math.sin(timeSec * 8)) * 0.04;
    } else if (this.crouching && speed < 0.22) {
      this.applySprite(this.petPair);
      this.mesh.position.y = 0;
    } else if (speed > 0.22) {
      this.strideDist += speed * dt;
      const stepLen = this.crouching ? 0.56 : 0.68;
      const stepPhase = Math.floor(this.strideDist / stepLen) % 4;
      this.applySprite(this.dirSets[this.dirBank].walk[stepPhase]);

      const strideSin = Math.abs(Math.sin((this.strideDist / stepLen) * Math.PI));
      this.mesh.position.y = strideSin * (this.crouching ? 0.025 : 0.05);
    } else {
      // Living idle: holds last facing direction cleanly; gentle periodic blink when facing forward!
      this.blinkTimer -= dt;
      if (this.blinkTimer < -0.18) {
        this.blinkTimer = 3.6 + Math.random() * 2.4;
      }
      if (this.dirBank === 'down' && this.blinkTimer < 0) {
        this.applySprite(this.blinkPair);
      } else {
        this.applySprite(this.dirSets[this.dirBank].idle);
      }
      this.mesh.position.y = 0;
    }

    const sy = this.sittingBenchId ? 1.0 : 1.0 + Math.sin(timeSec * 2.0) * 0.007;
    this.mesh.scale.set(renderFlip, sy, 1);
    this.mesh.rotation.y = cameraYaw;
    this.mesh.rotation.z = 0;
    this.shadow.visible = !this.sittingBenchId;

    this.y = THREE.MathUtils.lerp(this.y, groundY, Math.min(1, dt * 18));
    this.group.position.set(this.x, this.y, this.z);

    if (this.emote.timer > 0) {
      this.emote.timer -= dt;
      this.emote.sprite.position.y = 2.32 + Math.sin(timeSec * 4.5) * 0.06;
      if (this.emote.timer <= 0) {
        (this.emote.sprite.material as THREE.SpriteMaterial).opacity = 0;
      }
    }
  }
}

type DogMotionState = 'sit' | 'stand' | 'trot' | 'sniff';
type DogDirBank = 'down' | 'up' | 'side';

/**
 * Smooth, jitter-free Multi-Directional DogActor (14 unique poses per dog!).
 * Supports Front (South), Back (North), and Side (East/West) stands, sits & trots,
 * plus curious grass-sniffing and joyful play-bow / greeting animations!
 */
export class DogActor {
  public readonly def: DogDef;
  public readonly group = new THREE.Group();
  public readonly mesh: THREE.Mesh;
  public readonly shadow: THREE.Mesh;
  public readonly strayGlowRing: THREE.Mesh;

  // Multi-directional sprite banks (lazily bound from per-dog WebP atlas on demand!)
  private animsLoaded = false;
  private sideStandWag: [LoadedSpritePair, LoadedSpritePair, LoadedSpritePair];
  private sideSitWag: [LoadedSpritePair, LoadedSpritePair, LoadedSpritePair];
  private sideWalkPairs: LoadedSpritePair[];
  private sideSniffPair: LoadedSpritePair;
  private sideHappyWag: [LoadedSpritePair, LoadedSpritePair, LoadedSpritePair];

  private downIdleWag: [LoadedSpritePair, LoadedSpritePair, LoadedSpritePair];
  private downWalkPairs: LoadedSpritePair[];
  private downSitWag: [LoadedSpritePair, LoadedSpritePair, LoadedSpritePair];

  private upIdleWag: [LoadedSpritePair, LoadedSpritePair, LoadedSpritePair];
  private upWalkPairs: LoadedSpritePair[];
  private upSitWag: [LoadedSpritePair, LoadedSpritePair, LoadedSpritePair];

  private emote: EmoteHandle;

  public x: number;
  public y = 0;
  public z: number;
  public vx = 0;
  public vz = 0;

  private dirBank: DogDirBank = 'side';
  private facing = 1;
  private dirCooldown = 0;
  private motionState: DogMotionState = 'stand';
  private idleSeconds = Math.random() * 2.5;
  private strideDist = Math.random() * 1.2;
  private restSlotOffset = new THREE.Vector2();
  private sniffAnchor = new THREE.Vector2();
  private sniffCooldown = 5 + Math.random() * 6;
  private sniffPoseTimer = 0;
  private happyPoseTimer = 0;
  private barkAnimTimer = 0;
  private barkAnimDuration = 0.4;
  private barkDouble = false;
  private wagEnergy = 0.35;
  private wagPhase = Math.random() * 4;
  private wagBurstTimer = 1.5 + Math.random() * 3.0;
  private wagBurstOn = Math.random() > 0.45;
  private zoomieTimer = 0;
  private actionTarget: { x: number; z: number; timer: number } | null = null;
  private bellCallTimer = 0;
  private wanderTarget = new THREE.Vector2();
  private wanderCooldown = 2 + Math.random() * 3;
  private phaseSeed = Math.random() * Math.PI * 2;

  // Living Pack Swarming, Social Play & World Distractions
  public packBehavior: PackBehaviorMode = 'swarm';
  public playPartnerId: string | null = null;
  public distractionTargetId: string | null = null;
  public isCurrentlyWalking = false;

  private readonly paceFactor: number;
  private readonly curiosity: number;
  private readonly playfulness: number;
  private readonly scoutBias: number;

  private behaviorTimer = 0;
  private approachTimer = 0;
  private distractionCooldown = 2.6 + Math.random() * 4.2;
  private socialCooldown = 3.8 + Math.random() * 5.2;
  private distractionGoal: {
    id: string;
    standX: number;
    standZ: number;
    spotX: number;
    spotZ: number;
    kind: DistractionSpot['kind'];
    emote: string;
    arrived: boolean;
  } | null = null;
  private playRole: 'runner' | 'chaser' | 'greeter' | null = null;
  private playAnchor = new THREE.Vector2();
  private playWaypoint = new THREE.Vector2();
  private playWaypointTimer = 0;
  private roamDriftOffset = new THREE.Vector2();
  private roamDriftTimer = 0.5 + Math.random() * 2.2;

  // Smart pathfinding (Breadcrumb trail + bounded A* + local obstacle whiskers + safe fallback)
  private waypoints: Point2D[] = [];
  private repathTimer = 0;
  private steerSide = Math.random() > 0.5 ? 1 : -1;
  private steerMemoryTimer = 0;
  private stuckTimer = 0;
  private progressCheckTimer = 0;
  private lastProgressPos = new THREE.Vector2();

  constructor(scene: THREE.Scene, def: DogDef) {
    this.def = def;
    this.x = def.strayPos.x;
    this.z = def.strayPos.z;
    this.wanderTarget.set(this.x, this.z);
    this.sniffAnchor.set(this.x, this.z);
    this.lastProgressPos.set(this.x, this.z);
    this.group.position.set(this.x, 0, this.z);

    // Deterministic individual personality traits so every dog walks & explores at their own natural rhythm!
    let hash = 0;
    for (let i = 0; i < def.id.length; i++) hash = (hash * 31 + def.id.charCodeAt(i)) % 997;
    const seedNorm = (hash % 100) / 100;
    if (def.talent === 'herder') {
      this.paceFactor = 1.12 + seedNorm * 0.08;
      this.scoutBias = 1.85 + seedNorm * 0.85;
      this.curiosity = 0.96 + seedNorm * 0.2;
      this.playfulness = 1.24 + seedNorm * 0.16;
    } else if (def.talent === 'splasher') {
      this.paceFactor = 1.07 + seedNorm * 0.09;
      this.scoutBias = 1.15 + seedNorm * 0.85;
      this.curiosity = 1.16 + seedNorm * 0.2;
      this.playfulness = 1.28 + seedNorm * 0.18;
    } else if (def.talent === 'digger') {
      this.paceFactor = 0.87 + seedNorm * 0.1;
      this.scoutBias = -0.65 + seedNorm * 1.15;
      this.curiosity = 1.3 + seedNorm * 0.18;
      this.playfulness = 0.96 + seedNorm * 0.18;
    } else if (def.talent === 'tracker') {
      this.paceFactor = 0.97 + seedNorm * 0.1;
      this.scoutBias = 1.45 + seedNorm * 0.95;
      this.curiosity = 1.24 + seedNorm * 0.18;
      this.playfulness = 0.86 + seedNorm * 0.18;
    } else {
      this.paceFactor = 0.93 + seedNorm * 0.09;
      this.scoutBias = -0.95 + seedNorm * 1.1;
      this.curiosity = 1.06 + seedNorm * 0.2;
      this.playfulness = 1.14 + seedNorm * 0.2;
    }
    const initAng = seedNorm * Math.PI * 2;
    const initRad = 2.0 + seedNorm * 2.1;
    this.roamDriftOffset.set(Math.cos(initAng) * initRad, Math.sin(initAng) * initRad);

    const id = def.spriteId;
    // Start with the lightweight static preview frame already inside atlas_world.webp (0 extra HTTP requests at boot!).
    // Full 40-frame animation sheet (atlas_dog_<name>.webp) streams lazily when in pack or near the player.
    const preview = assets.getSprite(`${id}_preview`);
    const stubWag: [LoadedSpritePair, LoadedSpritePair, LoadedSpritePair] = [preview, preview, preview];
    const stubWalk = [preview, preview, preview, preview, preview, preview];
    this.sideStandWag = stubWag;
    this.sideSitWag = stubWag;
    this.sideWalkPairs = stubWalk;
    this.sideSniffPair = preview;
    this.sideHappyWag = stubWag;
    this.downIdleWag = stubWag;
    this.downWalkPairs = stubWalk;
    this.downSitWag = stubWag;
    this.upIdleWag = stubWag;
    this.upWalkPairs = stubWalk;
    this.upSitWag = stubWag;

    // Exact 96:76 pixel-square aspect ratio matching unified scale-locked mocap dog sheets!
    const w = 1.62 * def.sizeScale;
    const h = 1.28 * def.sizeScale;
    this.mesh = assets.createBillboardMesh(`${id}_preview`, w, h, { normalScale: 0.72 });
    this.shadow = assets.createContactShadow(0.46 * def.sizeScale, 0.32 * def.sizeScale);

    this.strayGlowRing = new THREE.Mesh(
      new THREE.RingGeometry(0.5 * def.sizeScale, 0.66 * def.sizeScale, 20),
      new THREE.MeshBasicMaterial({ color: '#ffe596', side: THREE.DoubleSide, transparent: true, opacity: 0.72 })
    );
    this.strayGlowRing.rotation.x = -Math.PI / 2;
    this.strayGlowRing.position.y = 0.038;

    const emoteMat = new THREE.SpriteMaterial({
      map: assets.createEmoteCanvasTexture('❤️'),
      transparent: true,
      opacity: 0,
      depthTest: false
    });
    const emoteSpr = new THREE.Sprite(emoteMat);
    emoteSpr.scale.set(0.72, 0.72, 1);
    emoteSpr.position.set(0, h + 0.36, 0);
    this.emote = { sprite: emoteSpr, timer: 0 };

    this.group.add(this.mesh, this.shadow, this.strayGlowRing, emoteSpr);
    scene.add(this.group);
  }

  public ensureAnimationsLoaded(): void {
    if (this.animsLoaded) return;
    this.animsLoaded = true;
    const id = this.def.spriteId;
    const loadWag = (pose: string): [LoadedSpritePair, LoadedSpritePair, LoadedSpritePair] => [
      assets.getSprite(`${id}_${pose}_wag_a`),
      assets.getSprite(`${id}_${pose}`),
      assets.getSprite(`${id}_${pose}_wag_b`)
    ];
    this.sideStandWag = loadWag('side_stand');
    this.sideSitWag = loadWag('sit');
    this.sideWalkPairs = Array.from({ length: 6 }, (_, i) => assets.getSprite(`${id}_side_walk_${i}`));
    this.sideSniffPair = assets.getSprite(`${id}_side_sniff`);
    this.sideHappyWag = loadWag('side_happy');
    this.downIdleWag = loadWag('down_idle');
    this.downWalkPairs = Array.from({ length: 6 }, (_, i) => assets.getSprite(`${id}_down_walk_${i}`));
    this.downSitWag = loadWag('down_sit');
    this.upIdleWag = loadWag('up_idle');
    this.upWalkPairs = Array.from({ length: 6 }, (_, i) => assets.getSprite(`${id}_up_walk_${i}`));
    this.upSitWag = loadWag('up_sit');
  }

  private applySprite(pair: LoadedSpritePair): void {
    assets.applySpriteToMesh(this.mesh, pair);
  }

  public showEmote(symbol: string, duration = 1.6): void {
    const tex = assets.createEmoteCanvasTexture(symbol);
    const mat = this.emote.sprite.material as THREE.SpriteMaterial;
    if (mat.map !== tex) {
      mat.map = tex;
    }
    mat.opacity = 1;
    this.emote.timer = duration;
  }

  private pickWagPair(bank: [LoadedSpritePair, LoadedSpritePair, LoadedSpritePair]): LoadedSpritePair {
    if (this.wagEnergy < 0.08) return bank[1];
    const beat = Math.floor(this.wagPhase) % 4;
    if (beat === 1) return bank[0];
    if (beat === 3) return bank[2];
    return bank[1];
  }

  public playHappy(duration = 1.5): void {
    this.happyPoseTimer = duration;
    this.sniffPoseTimer = 0;
    this.wagEnergy = 1.0;
  }

  public playSniff(duration = 2.0): void {
    this.sniffPoseTimer = duration;
  }

  public triggerBark(opts?: { doubleBark?: boolean; lookAtX?: number; bubbleText?: string; showBubble?: boolean }): void {
    this.barkDouble = Boolean(opts?.doubleBark);
    this.barkAnimDuration = this.barkDouble ? 0.56 : 0.36;
    this.barkAnimTimer = this.barkAnimDuration;
    this.sniffPoseTimer = 0;
    this.wagEnergy = 1.0;
    if (opts?.lookAtX !== undefined && Math.abs(opts.lookAtX - this.x) > 0.15) {
      this.dirBank = 'side';
      this.facing = opts.lookAtX >= this.x ? 1 : -1;
    }
    if (opts?.showBubble !== false) {
      const defaultWord = this.def.barkPitch >= 1.25 ? 'yip!' : this.def.barkPitch <= 0.85 ? 'woof!' : 'arf!';
      this.showEmote(opts?.bubbleText ?? defaultWord, 1.05);
    }
  }

  public cancelDistraction(allDogs?: DogActor[]): void {
    if (this.playPartnerId && allDogs) {
      const partner = allDogs.find((d) => d.def.id === this.playPartnerId);
      if (partner && partner.playPartnerId === this.def.id) {
        partner.packBehavior = 'swarm';
        partner.playPartnerId = null;
        partner.playRole = null;
        partner.behaviorTimer = 0;
        partner.socialCooldown = Math.max(partner.socialCooldown, 5.5);
      }
    }
    this.packBehavior = 'swarm';
    this.distractionGoal = null;
    this.distractionTargetId = null;
    this.playPartnerId = null;
    this.playRole = null;
    this.behaviorTimer = 0;
    this.approachTimer = 0;
  }

  private getDistractionAffinity(kind: DistractionSpot['kind']): number {
    const t = this.def.talent;
    if (t === 'splasher') return kind === 'water' ? 3.8 : kind === 'well' || kind === 'butterfly' ? 2.4 : 1.0;
    if (t === 'digger') return kind === 'forage' ? 3.4 : kind === 'flower' || kind === 'sunflower' ? 2.6 : 1.0;
    if (t === 'tracker') return kind === 'forage' || kind === 'butterfly' ? 3.2 : kind === 'campfire' || kind === 'flower' ? 2.2 : 1.0;
    if (t === 'herder') return kind === 'butterfly' ? 3.6 : kind === 'villager' || kind === 'sunflower' ? 2.4 : 1.1;
    return kind === 'villager' || kind === 'campfire' ? 3.4 : kind === 'flower' || kind === 'butterfly' ? 2.3 : 1.1;
  }

  private pickDistraction(
    spots: DistractionSpot[],
    player: PlayerActor,
    allDogs: DogActor[],
    isBlocked: (x: number, z: number) => boolean
  ): boolean {
    if (spots.length === 0) return false;
    const claimedIds = new Set<string>();
    for (const other of allDogs) {
      if (other !== this && other.distractionTargetId) claimedIds.add(other.distractionTargetId);
    }

    let bestSpot: DistractionSpot | null = null;
    let bestStand: Point2D | null = null;
    let bestScore = -Infinity;

    for (const sp of spots) {
      const distDog = Math.hypot(sp.x - this.x, sp.z - this.z);
      if (distDog > 9.2 || distDog < 0.7) continue;
      const distPlayer = Math.hypot(sp.x - player.x, sp.z - player.z);
      if (distPlayer > 10.6) continue;
      if (claimedIds.has(sp.id) && sp.kind !== 'campfire' && sp.kind !== 'water' && sp.kind !== 'villager') continue;

      // Pick a clear walkable stand spot gently beside the object/water/villager
      const toDogX = this.x - sp.x;
      const toDogZ = this.z - sp.z;
      const toDogLen = Math.max(0.01, Math.hypot(toDogX, toDogZ));
      const standDist =
        sp.kind === 'campfire' ? 2.15 : sp.kind === 'well' || sp.kind === 'villager' ? 1.55 : sp.kind === 'water' ? 0.55 : 0.95;
      let standX = sp.x + (toDogX / toDogLen) * standDist;
      let standZ = sp.z + (toDogZ / toDogLen) * standDist;
      if (isBlocked(standX, standZ)) {
        const safe = findNearestWalkable(standX, standZ, isBlocked, this.x, this.z);
        if (Math.hypot(safe.x - sp.x, safe.z - sp.z) > 3.1 || isBlocked(safe.x, safe.z)) continue;
        standX = safe.x;
        standZ = safe.z;
      }

      const affinity = this.getDistractionAffinity(sp.kind);
      const score = affinity * 2.2 - distDog * 0.42 + Math.random() * 2.4;
      if (score > bestScore) {
        bestScore = score;
        bestSpot = sp;
        bestStand = { x: standX, z: standZ };
      }
    }

    if (!bestSpot || !bestStand) return false;
    this.packBehavior = 'distracted';
    this.distractionTargetId = bestSpot.id;
    this.distractionGoal = {
      id: bestSpot.id,
      standX: bestStand.x,
      standZ: bestStand.z,
      spotX: bestSpot.x,
      spotZ: bestSpot.z,
      kind: bestSpot.kind,
      emote: bestSpot.emote,
      arrived: false
    };
    this.behaviorTimer = 2.6 + Math.random() * 2.4;
    this.approachTimer = 4.6;
    this.showEmote(bestSpot.emote, 1.8);
    return true;
  }

  private pickPlayWaypoint(
    anchorX: number,
    anchorZ: number,
    avoidX: number,
    avoidZ: number,
    isBlocked: (x: number, z: number) => boolean
  ): Point2D {
    const baseAng = Math.atan2(this.z - avoidZ, this.x - avoidX) + (Math.random() - 0.5) * 1.9;
    for (let attempt = 0; attempt < 6; attempt++) {
      const a = baseAng + attempt * 0.95;
      const r = 2.1 + Math.random() * 2.1;
      const cx = anchorX + Math.cos(a) * r;
      const cz = anchorZ + Math.sin(a) * r;
      if (!isBlocked(cx, cz)) return { x: cx, z: cz };
    }
    return findNearestWalkable(anchorX, anchorZ, isBlocked, this.x, this.z);
  }

  private startSocialPlay(
    partner: DogActor,
    mode: 'play_chase' | 'play_greet',
    player: PlayerActor,
    isBlocked: (x: number, z: number) => boolean
  ): void {
    const midX = (this.x + partner.x) * 0.5;
    const midZ = (this.z + partner.z) * 0.5;

    if (mode === 'play_chase') {
      const dur = 2.8 + Math.random() * 1.5;
      const anchorX = THREE.MathUtils.lerp(midX, player.x, 0.35);
      const anchorZ = THREE.MathUtils.lerp(midZ, player.z, 0.35);
      const wp = this.pickPlayWaypoint(anchorX, anchorZ, partner.x, partner.z, isBlocked);

      this.packBehavior = 'play_chase';
      this.playPartnerId = partner.def.id;
      this.playRole = 'runner';
      this.behaviorTimer = dur;
      this.playAnchor.set(anchorX, anchorZ);
      this.playWaypoint.set(wp.x, wp.z);
      this.playWaypointTimer = 1.25;
      this.showEmote('✨', 1.45);

      partner.packBehavior = 'play_chase';
      partner.playPartnerId = this.def.id;
      partner.playRole = 'chaser';
      partner.behaviorTimer = dur;
      partner.playAnchor.set(anchorX, anchorZ);
      partner.showEmote('🐾', 1.45);
    } else {
      const dur = 2.0 + Math.random() * 0.95;
      const safeMid = isBlocked(midX, midZ) ? findNearestWalkable(midX, midZ, isBlocked, player.x, player.z) : { x: midX, z: midZ };
      const leftSpot = !isBlocked(safeMid.x - 0.58, safeMid.z) ? { x: safeMid.x - 0.58, z: safeMid.z } : safeMid;
      const rightSpot = !isBlocked(safeMid.x + 0.58, safeMid.z) ? { x: safeMid.x + 0.58, z: safeMid.z } : safeMid;
      const thisLeft = this.x <= partner.x;

      this.packBehavior = 'play_greet';
      this.playPartnerId = partner.def.id;
      this.playRole = 'greeter';
      this.behaviorTimer = dur;
      this.playWaypoint.set(thisLeft ? leftSpot.x : rightSpot.x, thisLeft ? leftSpot.z : rightSpot.z);
      this.showEmote('💛', 1.6);

      partner.packBehavior = 'play_greet';
      partner.playPartnerId = this.def.id;
      partner.playRole = 'greeter';
      partner.behaviorTimer = dur;
      partner.playWaypoint.set(thisLeft ? rightSpot.x : leftSpot.x, thisLeft ? rightSpot.z : leftSpot.z);
      partner.showEmote('🎵', 1.6);
    }
  }

  public sendToAction(x: number, z: number, duration = 1.6): void {
    this.cancelDistraction();
    const movedFar = !this.actionTarget || Math.hypot(this.actionTarget.x - x, this.actionTarget.z - z) > 1.4;
    this.actionTarget = { x, z, timer: duration };
    if (movedFar) {
      this.waypoints = [];
      this.repathTimer = 0;
    }
    this.motionState = 'trot';
  }

  public clearPath(): void {
    this.waypoints = [];
    this.repathTimer = 0;
    this.stuckTimer = 0;
    this.progressCheckTimer = 0;
    this.lastProgressPos.set(this.x, this.z);
  }

  public anchorToVillager(vx: number, vz: number): void {
    this.cancelDistraction();
    this.x = vx + 1.45;
    this.z = vz + 0.35;
    this.vx = 0;
    this.vz = 0;
    this.actionTarget = null;
    this.clearPath();
    this.wanderTarget.set(this.x, this.z);
    this.wanderCooldown = 4.5;
    this.motionState = 'sit';
    this.dirBank = 'side';
    this.idleSeconds = 2.0;
    this.facing = -1; // Face affectionately toward their villager!
    this.group.position.set(this.x, this.y, this.z);
  }

  public callToPorchBell(): void {
    this.bellCallTimer = 3.2;
    this.showEmote('🔔', 1.6);
  }

  public triggerZoomies(): void {
    this.zoomieTimer = 2.6;
    this.showEmote('✨', 1.4);
  }

  public poseForPostcard(tx: number, tz: number): void {
    this.cancelDistraction();
    this.actionTarget = null;
    this.clearPath();
    this.x = tx;
    this.z = tz;
    this.vx = 0;
    this.vz = 0;
    this.dirBank = 'down';
    this.motionState = 'sit';
    this.idleSeconds = 4.0;
    this.wagEnergy = 1.0;
    this.happyPoseTimer = 0;
    this.showEmote('❤️', 1.6);
    this.group.position.set(this.x, this.y, this.z);
  }

  public update(params: {
    dt: number;
    timeSec: number;
    state: DogRuntimeState;
    player: PlayerActor;
    playerSpeed: number;
    packIndex: number;
    packCount: number;
    allDogs: DogActor[];
    weather: WeatherType;
    bonfireActive: boolean;
    packWaitMode: boolean;
    puzzleSolved: boolean;
    yardAttractorPositions: THREE.Vector2[];
    matchedVillagerPos: THREE.Vector2 | null;
    playerTrail: Point2D[];
    isBlocked: (x: number, z: number, allowWater?: boolean) => boolean;
    getGroundHeight: (x: number, z: number) => number;
    cameraYaw: number;
    isIndoors?: boolean;
    distractions?: DistractionSpot[];
    onAmbientBark?: (dog: DogActor, reason: AmbientBarkReason, lookAtX?: number) => void;
  }): void {
    const {
      dt,
      timeSec,
      state,
      player,
      playerSpeed,
      packIndex,
      packCount,
      allDogs,
      bonfireActive,
      packWaitMode,
      puzzleSolved,
      playerTrail,
      cameraYaw,
      isIndoors = false,
      distractions = [],
      onAmbientBark
    } = params;

    this.isCurrentlyWalking = state.rescued && state.inWalkingPack;
    if (!this.animsLoaded && (state.rescued || Math.hypot(player.x - this.x, player.z - this.z) < 36)) {
      this.ensureAnimationsLoaded();
    }
    this.dirCooldown = Math.max(0, this.dirCooldown - dt);
    this.happyPoseTimer = Math.max(0, this.happyPoseTimer - dt);
    this.sniffPoseTimer = Math.max(0, this.sniffPoseTimer - dt);
    this.barkAnimTimer = Math.max(0, this.barkAnimTimer - dt);
    this.repathTimer = Math.max(0, this.repathTimer - dt);
    this.steerMemoryTimer = Math.max(0, this.steerMemoryTimer - dt);
    this.distractionCooldown = Math.max(0, this.distractionCooldown - dt);
    this.socialCooldown = Math.max(0, this.socialCooldown - dt);

    // Highlight strays more brightly once their rescue puzzle is solved!
    this.strayGlowRing.visible = !state.rescued;
    if (!state.rescued) {
      const mat = this.strayGlowRing.material as THREE.MeshBasicMaterial;
      mat.color.set(puzzleSolved ? '#a9ed9c' : '#ffe596');
      this.strayGlowRing.scale.setScalar(1 + Math.sin(timeSec * 2.4 + this.phaseSeed) * 0.08);
    }

    let desiredX = this.x;
    let desiredZ = this.z;
    let maxSpeed = 4.5;
    let preferSit = false;
    let startMoveThreshold = 1.65;
    let stopMoveThreshold = 0.55;

    if (bonfireActive && state.rescued) {
      const angle = (packIndex / Math.max(1, packCount)) * Math.PI * 1.5 + 0.45;
      desiredX = 1.0 + Math.cos(angle) * 2.9;
      desiredZ = 2.0 + Math.sin(angle) * 2.3;
      maxSpeed = 5.4;
      startMoveThreshold = 0.7;
      stopMoveThreshold = 0.35;
      preferSit = true;
    } else if (this.actionTarget && this.actionTarget.timer > 0) {
      this.actionTarget.timer -= dt;
      desiredX = this.actionTarget.x;
      desiredZ = this.actionTarget.z;
      maxSpeed = 6.2;
      startMoveThreshold = 0.45;
      stopMoveThreshold = 0.25;
    } else if (!state.rescued) {
      // Unrescued strays wait calmly facing forward/side in their scenic home
      desiredX = this.def.strayPos.x;
      desiredZ = this.def.strayPos.z;
      maxSpeed = 1.6;
      preferSit = !puzzleSolved;
      this.dirBank = 'down';
      startMoveThreshold = 1.4;
      stopMoveThreshold = 0.4;
    } else if (state.inWalkingPack) {
      if (packWaitMode) {
        this.cancelDistraction(allDogs);
        desiredX = this.x;
        desiredZ = this.z;
        preferSit = true;
      } else if (player.sittingBenchId) {
        this.cancelDistraction(allDogs);
        const spread = packCount === 1 ? 0 : (packIndex / (packCount - 1) - 0.5) * 1.8;
        desiredX = player.x + Math.sin(spread) * 1.8;
        desiredZ = player.z + 1.15 + Math.cos(spread) * 0.45;
        maxSpeed = 4.6;
        startMoveThreshold = 0.8;
        stopMoveThreshold = 0.35;
        preferSit = true;
      } else if (this.zoomieTimer > 0) {
        this.cancelDistraction(allDogs);
        this.zoomieTimer -= dt;
        const za = timeSec * 3.8 + packIndex * 1.7;
        desiredX = player.x + Math.cos(za) * 2.8;
        desiredZ = player.z + Math.sin(za) * 2.2;
        maxSpeed = 7.4;
        startMoveThreshold = 0.3;
        stopMoveThreshold = 0.2;
      } else {
        // Organic Living Pack AI: individual pace, Boids flocking, world distractions, dog-to-dog play & joyful catch-up!
        const distFromPlayer = Math.hypot(this.x - player.x, this.z - player.z);
        const catchupTrigger = isIndoors ? 4.8 : 11.8;
        const catchupDone = isIndoors ? 2.4 : 4.2;

        // Keep fallback rest offset gently varied per dog for safe warp/breadcrumb anchors
        const fallbackAng = packIndex * 1.57 + 0.65;
        this.restSlotOffset.set(Math.cos(fallbackAng) * 1.85, Math.sin(fallbackAng) * 1.45);

        // 1) Elastic Catch-Up: if a distracted/playing dog realizes you wandered ahead, pop ❗ and bound back!
        if (distFromPlayer > catchupTrigger && this.packBehavior !== 'catchup') {
          if (this.packBehavior !== 'swarm') {
            this.showEmote('❗', 1.15);
            if (Math.random() < 0.28) onAmbientBark?.(this, 'catchup', player.x);
          }
          this.cancelDistraction(allDogs);
          this.packBehavior = 'catchup';
        }

        if (
          isIndoors &&
          (this.packBehavior === 'distracted' || this.packBehavior === 'play_chase' || this.packBehavior === 'play_greet')
        ) {
          this.cancelDistraction(allDogs);
        }

        // 2) Active behavior handlers
        if (this.packBehavior === 'catchup') {
          const crumbIdx = Math.max(0, playerTrail.length - 2);
          const crumb = playerTrail[crumbIdx];
          const rawX = player.x + this.restSlotOffset.x;
          const rawZ = player.z + this.restSlotOffset.y;
          if (!params.isBlocked(rawX, rawZ)) {
            desiredX = rawX;
            desiredZ = rawZ;
          } else if (crumb && !params.isBlocked(crumb.x, crumb.z)) {
            desiredX = crumb.x;
            desiredZ = crumb.z;
          } else {
            const safe = findNearestWalkable(rawX, rawZ, params.isBlocked, player.x, player.z);
            desiredX = safe.x;
            desiredZ = safe.z;
          }
          this.sniffAnchor.set(desiredX, desiredZ);
          maxSpeed = 8.4 * (0.94 + this.paceFactor * 0.08);
          startMoveThreshold = 0.7;
          stopMoveThreshold = 0.4;
          if (distFromPlayer <= catchupDone || (this.motionState !== 'trot' && distFromPlayer <= catchupDone + 1.6)) {
            this.packBehavior = 'swarm';
            this.roamDriftTimer = 0.4 + Math.random() * 1.4;
            this.playHappy(0.55);
          }
        } else if (this.packBehavior === 'distracted' && this.distractionGoal) {
          const goal = this.distractionGoal;
          if (!goal.arrived) {
            this.approachTimer -= dt;
            // Live-track fluttering meadow butterflies while chasing them!
            if (goal.kind === 'butterfly') {
              const liveBf = distractions.find((d) => d.id === goal.id);
              if (liveBf && Math.hypot(liveBf.x - player.x, liveBf.z - player.z) < 11.0 && !params.isBlocked(liveBf.x, liveBf.z)) {
                goal.spotX = liveBf.x;
                goal.spotZ = liveBf.z;
                goal.standX = liveBf.x;
                goal.standZ = liveBf.z;
              }
            }
            desiredX = goal.standX;
            desiredZ = goal.standZ;
            maxSpeed = (goal.kind === 'butterfly' ? 5.6 : 4.35) * this.paceFactor;
            startMoveThreshold = 0.85;
            stopMoveThreshold = 0.55;

            if (Math.hypot(this.x - goal.standX, this.z - goal.standZ) <= 0.85) {
              goal.arrived = true;
              this.dirBank = 'side';
              this.facing = goal.spotX >= this.x ? 1 : -1;
              if (this.emote.timer <= 0.25) this.showEmote(goal.emote, 1.8);
              if (goal.kind === 'flower' || goal.kind === 'sunflower' || goal.kind === 'forage') {
                this.sniffPoseTimer = Math.max(this.sniffPoseTimer, 1.8);
                if (goal.kind === 'forage' && Math.random() < 0.18) onAmbientBark?.(this, 'forage', goal.spotX);
              } else if (goal.kind === 'water' || goal.kind === 'butterfly' || goal.kind === 'villager') {
                this.happyPoseTimer = Math.max(this.happyPoseTimer, 1.4);
                const chance = goal.kind === 'butterfly' ? 0.42 : goal.kind === 'water' ? 0.34 : 0.32;
                if (Math.random() < chance) onAmbientBark?.(this, goal.kind, goal.spotX);
              } else if (Math.random() < 0.18) {
                onAmbientBark?.(this, 'campfire', goal.spotX);
              }
            } else if (this.approachTimer <= 0) {
              this.cancelDistraction(allDogs);
              this.distractionCooldown = 4.5 + Math.random() * 3.5;
            }
          } else {
            this.behaviorTimer -= dt;
            desiredX = goal.standX;
            desiredZ = goal.standZ;
            maxSpeed = 2.8;
            startMoveThreshold = 1.65;
            stopMoveThreshold = 0.65;
            if (goal.kind === 'flower' || goal.kind === 'sunflower' || goal.kind === 'forage') {
              this.sniffPoseTimer = Math.max(this.sniffPoseTimer, 0.35);
            } else if (goal.kind === 'water' || goal.kind === 'butterfly' || goal.kind === 'villager') {
              this.happyPoseTimer = Math.max(this.happyPoseTimer, 0.32);
            } else {
              preferSit = true;
            }
            if (this.behaviorTimer <= 0) {
              this.cancelDistraction(allDogs);
              this.distractionCooldown = (5.8 + Math.random() * 6.4) / this.curiosity;
            }
          }
        } else if (this.packBehavior === 'play_chase') {
          const partner = allDogs.find((d) => d.def.id === this.playPartnerId);
          this.behaviorTimer -= dt;
          if (!partner || partner.packBehavior !== 'play_chase' || partner.playPartnerId !== this.def.id || this.behaviorTimer <= 0) {
            this.cancelDistraction(allDogs);
            this.socialCooldown = (8.0 + Math.random() * 6.5) / this.playfulness;
          } else if (this.playRole === 'runner') {
            this.playAnchor.x = THREE.MathUtils.lerp(this.playAnchor.x, player.x, Math.min(1, dt * 0.6));
            this.playAnchor.y = THREE.MathUtils.lerp(this.playAnchor.y, player.z, Math.min(1, dt * 0.6));
            this.playWaypointTimer -= dt;
            if (this.playWaypointTimer <= 0 || Math.hypot(this.x - this.playWaypoint.x, this.z - this.playWaypoint.y) < 1.15) {
              const wp = this.pickPlayWaypoint(this.playAnchor.x, this.playAnchor.y, partner.x, partner.z, params.isBlocked);
              this.playWaypoint.set(wp.x, wp.z);
              this.playWaypointTimer = 1.1 + Math.random() * 0.65;
            }
            desiredX = this.playWaypoint.x;
            desiredZ = this.playWaypoint.y;
            maxSpeed = 6.15 * this.paceFactor;
            startMoveThreshold = 0.55;
            stopMoveThreshold = 0.3;
          } else {
            const pd = Math.hypot(partner.x - this.x, partner.z - this.z);
            if (pd < 1.25 && this.behaviorTimer > 0.8 && this.behaviorTimer < 2.2) {
              // Tag! Swap runner & chaser mid-play!
              this.playRole = 'runner';
              partner.playRole = 'chaser';
              const wp = this.pickPlayWaypoint(this.playAnchor.x, this.playAnchor.y, partner.x, partner.z, params.isBlocked);
              this.playWaypoint.set(wp.x, wp.z);
              this.playWaypointTimer = 1.15;
              this.showEmote('✨', 1.1);
              partner.showEmote('🐾', 1.1);
              if (Math.random() < 0.28) onAmbientBark?.(this, 'play_tag', partner.x);
            }
            desiredX = partner.x;
            desiredZ = partner.z;
            maxSpeed = 6.55 * this.paceFactor;
            startMoveThreshold = 1.15;
            stopMoveThreshold = 0.85;
          }
        } else if (this.packBehavior === 'play_greet') {
          const partner = allDogs.find((d) => d.def.id === this.playPartnerId);
          this.behaviorTimer -= dt;
          if (!partner || partner.packBehavior !== 'play_greet' || partner.playPartnerId !== this.def.id || this.behaviorTimer <= 0) {
            this.cancelDistraction(allDogs);
            this.socialCooldown = (8.0 + Math.random() * 6.5) / this.playfulness;
          } else {
            desiredX = this.playWaypoint.x;
            desiredZ = this.playWaypoint.y;
            maxSpeed = 4.25 * this.paceFactor;
            startMoveThreshold = 0.78;
            stopMoveThreshold = 0.45;
            if (Math.hypot(this.x - this.playWaypoint.x, this.z - this.playWaypoint.y) <= 0.85) {
              this.dirBank = 'side';
              this.facing = partner.x >= this.x ? 1 : -1;
              this.happyPoseTimer = Math.max(this.happyPoseTimer, 0.32);
            }
          }
        }

        // 3) Default Organic Swarm Mode (also tries spontaneous distractions & social play!)
        if (this.packBehavior === 'swarm') {
          let enteredSpecial = false;

          // Spontaneous World Distraction (sniff flowers, chase butterflies, splash creek banks, greet villagers!)
          if (!isIndoors && this.distractionCooldown <= 0 && distractions.length > 0 && distFromPlayer < 9.5) {
            if (this.pickDistraction(distractions, player, allDogs, params.isBlocked)) {
              enteredSpecial = true;
              desiredX = this.distractionGoal!.standX;
              desiredZ = this.distractionGoal!.standZ;
              maxSpeed = 4.5 * this.paceFactor;
              startMoveThreshold = 0.85;
              stopMoveThreshold = 0.55;
            } else {
              this.distractionCooldown = 2.4 + Math.random() * 2.4;
            }
          }

          // Spontaneous Dog-to-Dog Social Play (play-tag chase or nose-boop greeting!)
          if (!enteredSpecial && this.socialCooldown <= 0 && packCount >= 2 && distFromPlayer < 8.5) {
            const partner = allDogs.find(
              (other) =>
                other !== this &&
                other.isCurrentlyWalking &&
                other.packBehavior === 'swarm' &&
                !other.actionTarget &&
                other.socialCooldown <= 0 &&
                Math.hypot(other.x - this.x, other.z - this.z) > 1.6 &&
                Math.hypot(other.x - this.x, other.z - this.z) < 5.8 &&
                Math.hypot(other.x - player.x, other.z - player.z) < 8.5
            );
            if (partner) {
              const mode: 'play_chase' | 'play_greet' = !isIndoors && Math.random() < 0.56 ? 'play_chase' : 'play_greet';
              this.startSocialPlay(partner, mode, player, params.isBlocked);
              if (Math.random() < 0.38) onAmbientBark?.(this, 'play_start', partner.x);
              enteredSpecial = true;
              desiredX = this.playWaypoint.x;
              desiredZ = this.playWaypoint.y;
              maxSpeed = (mode === 'play_chase' ? 6.1 : 4.25) * this.paceFactor;
              startMoveThreshold = 0.65;
              stopMoveThreshold = 0.35;
            } else {
              this.socialCooldown = 2.2 + Math.random() * 2.2;
            }
          }

          if (!enteredSpecial) {
            this.roamDriftTimer -= dt;
            if (this.roamDriftTimer <= 0) {
              const rMin = isIndoors ? 1.15 : 1.85;
              const rMax = isIndoors ? 2.45 : 4.95;
              const ang = this.phaseSeed + Math.random() * Math.PI * 2;
              const rad = rMin + Math.random() * (rMax - rMin);
              this.roamDriftOffset.set(Math.cos(ang) * rad, Math.sin(ang) * rad);
              this.roamDriftTimer = 2.8 + Math.random() * 3.6;

              if (playerSpeed <= 0.35 && !isIndoors && this.motionState !== 'trot' && Math.random() < 0.36) {
                this.sniffPoseTimer = 1.9 + Math.random() * 1.3;
              }
            }

            const maxLooseRadius = isIndoors ? 3.2 : 6.4;
            if (playerSpeed > 0.35) {
              const scout = isIndoors ? 0 : this.scoutBias;
              const rawX = player.x + player.lookDirX * scout + this.roamDriftOffset.x;
              const rawZ = player.z + player.lookDirZ * scout + this.roamDriftOffset.y;
              if (!params.isBlocked(rawX, rawZ)) {
                desiredX = rawX;
                desiredZ = rawZ;
              } else {
                const crumbIdx = Math.max(0, playerTrail.length - 2 - (packIndex % 3));
                const crumb = playerTrail[crumbIdx];
                if (crumb && !params.isBlocked(crumb.x, crumb.z)) {
                  desiredX = crumb.x;
                  desiredZ = crumb.z;
                } else {
                  const safe = findNearestWalkable(rawX, rawZ, params.isBlocked, player.x, player.z);
                  desiredX = safe.x;
                  desiredZ = safe.z;
                }
              }
              this.sniffAnchor.set(desiredX, desiredZ);
              const dist = Math.hypot(desiredX - this.x, desiredZ - this.z);
              maxSpeed = (dist > 6.8 ? 7.8 : 5.25) * this.paceFactor;
              startMoveThreshold = 2.25;
              stopMoveThreshold = 0.85;
            } else {
              // Player paused: dogs drift lazily at their own pace instead of snapping into formation!
              const candX = player.x + this.roamDriftOffset.x;
              const candZ = player.z + this.roamDriftOffset.y;
              if (
                Math.hypot(this.sniffAnchor.x - player.x, this.sniffAnchor.y - player.z) > maxLooseRadius ||
                params.isBlocked(this.sniffAnchor.x, this.sniffAnchor.y) ||
                (this.roamDriftTimer > 2.6 && Math.hypot(candX - this.sniffAnchor.x, candZ - this.sniffAnchor.y) > 1.8)
              ) {
                if (!params.isBlocked(candX, candZ)) {
                  this.sniffAnchor.set(candX, candZ);
                } else {
                  const safe = findNearestWalkable(candX, candZ, params.isBlocked, player.x, player.z);
                  this.sniffAnchor.set(safe.x, safe.z);
                }
              }
              desiredX = this.sniffAnchor.x;
              desiredZ = this.sniffAnchor.y;
              const idleDist = Math.hypot(desiredX - this.x, desiredZ - this.z);
              maxSpeed = (idleDist > 5.4 ? 6.5 : 3.25) * this.paceFactor;
              startMoveThreshold = 1.95;
              stopMoveThreshold = 0.78;
            }
          }
        }
      }
    } else if (state.matchedVillagerId && params.matchedVillagerPos) {
      const mv = params.matchedVillagerPos;
      if (Math.hypot(this.x - mv.x, this.z - mv.y) > 7.5) {
        this.anchorToVillager(mv.x, mv.y);
      }
      if (Math.hypot(this.wanderTarget.x - mv.x, this.wanderTarget.y - mv.y) > 2.4) {
        this.wanderTarget.set(mv.x + 1.45, mv.y + 0.35);
      }
      this.wanderCooldown -= dt;
      if (this.wanderCooldown <= 0) {
        this.wanderCooldown = 6.0 + Math.random() * 5.0;
        if (Math.random() < 0.4) {
          this.sniffPoseTimer = 2.2;
        } else {
          const a = -0.5 + Math.random() * 2.4;
          const r = 1.15 + Math.random() * 0.85;
          const cx = mv.x + Math.cos(a) * r;
          const cz = mv.y + Math.sin(a) * r;
          if (!params.isBlocked(cx, cz)) {
            this.wanderTarget.set(cx, cz);
          }
        }
      }
      desiredX = this.wanderTarget.x;
      desiredZ = this.wanderTarget.y;
      maxSpeed = 2.1;
      startMoveThreshold = 1.0;
      stopMoveThreshold = 0.4;
      preferSit = true;
    } else {
      // Unmatched rescued dog relaxing in Sanctuary Yard (relocate safely if ever stranded off-map or far away!)
      if (!isIndoors && (this.x > 170 || Math.hypot(this.x + 43.5, this.z - 2) > 42)) {
        const homeSpot = findNearestWalkable(-43.5 + (packIndex % 3 - 1) * 2.2, 2.5 + Math.floor(packIndex / 3) * 2.0, params.isBlocked, -43.5, 2.0);
        this.x = homeSpot.x;
        this.z = homeSpot.z;
        this.vx = 0;
        this.vz = 0;
        this.wanderTarget.set(homeSpot.x, homeSpot.z);
        this.clearPath();
      }
      if (this.bellCallTimer > 0) {
        this.bellCallTimer -= dt;
        desiredX = -42.5 + Math.cos(packIndex * 1.2) * 1.8;
        desiredZ = -7.0 + Math.sin(packIndex * 1.2) * 1.3;
        maxSpeed = 6.0;
        startMoveThreshold = 0.6;
        stopMoveThreshold = 0.35;
      } else {
        this.wanderCooldown -= dt;
        if (this.wanderCooldown <= 0) {
          this.wanderCooldown = 6.0 + Math.random() * 6.0;
          if (Math.random() < 0.35) {
            this.sniffPoseTimer = 2.4;
          } else if (params.yardAttractorPositions.length > 0 && Math.random() < 0.72) {
            const pick = params.yardAttractorPositions[Math.floor(Math.random() * params.yardAttractorPositions.length)];
            this.wanderTarget.set(pick.x + (Math.random() - 0.5) * 1.6, pick.y + (Math.random() - 0.5) * 1.4);
          } else {
            this.wanderTarget.set(-48 + Math.random() * 11, -3 + Math.random() * 11);
          }
        }
        desiredX = this.wanderTarget.x;
        desiredZ = this.wanderTarget.y;
        maxSpeed = 2.4;
        startMoveThreshold = 1.2;
        stopMoveThreshold = 0.45;
        preferSit = true;
      }
    }

    // Hysteresis State Machine: zero idle jitter!
    const distToGoal = Math.hypot(desiredX - this.x, desiredZ - this.z);
    if (this.motionState === 'trot') {
      if (distToGoal <= stopMoveThreshold) {
        this.motionState = this.sniffPoseTimer > 0 ? 'sniff' : 'stand';
        this.idleSeconds = 0;
        this.vx = 0;
        this.vz = 0;
      }
    } else {
      if (distToGoal >= startMoveThreshold) {
        this.motionState = 'trot';
        this.sniffPoseTimer = 0;
      } else if (this.sniffPoseTimer > 0) {
        this.motionState = 'sniff';
      } else {
        this.idleSeconds += dt;
        if (preferSit && this.idleSeconds > 0.6) {
          this.motionState = 'sit';
        } else if (this.idleSeconds > 3.2) {
          this.motionState = 'sit';
        } else {
          this.motionState = 'stand';
        }
      }
    }

    // Mood-driven organic tail-wagging engine woven into the dog's entire behavioral routine!
    const distPlayerNow = Math.hypot(player.x - this.x, player.z - this.z);
    this.wagBurstTimer -= dt;
    if (this.wagBurstTimer <= 0) {
      this.wagBurstOn = !this.wagBurstOn;
      this.wagBurstTimer = this.wagBurstOn ? 2.2 + Math.random() * 2.2 : 2.6 + Math.random() * 3.8;
    }

    let targetWagEnergy = 0;
    let wagFreq = 5.5;
    if (!state.rescued) {
      if (puzzleSolved) {
        // Rescue puzzle just solved — sitting eagerly wagging its tail hoping you come befriend it!
        targetWagEnergy = 0.88;
        wagFreq = 9.2;
      } else {
        // Shy unrescued stray waits quietly until its puzzle is solved
        targetWagEnergy = 0;
      }
    } else if (
      this.barkAnimTimer > 0 ||
      this.happyPoseTimer > 0 ||
      this.zoomieTimer > 0 ||
      this.packBehavior === 'play_greet' ||
      this.packBehavior === 'play_chase' ||
      this.actionTarget !== null
    ) {
      // Ecstatic fast tail wag!
      targetWagEnergy = 1.0;
      wagFreq = 11.4;
    } else if (
      bonfireActive ||
      player.sittingBenchId !== null ||
      this.packBehavior === 'distracted' ||
      (state.inWalkingPack && !packWaitMode && distPlayerNow < 4.8)
    ) {
      // Warm cheerful steady tail wag while close to you, sitting by bench/bonfire, or exploring!
      targetWagEnergy = 0.72;
      wagFreq = 7.4;
    } else if (this.wagBurstOn) {
      // Relaxed intermittent content thump-thump-thump (Stay mode, Sanctuary yard, or matched villager dog!)
      targetWagEnergy = 0.45;
      wagFreq = 4.8;
    }

    this.wagEnergy = THREE.MathUtils.lerp(this.wagEnergy, targetWagEnergy, Math.min(1, dt * 3.2));
    if (this.wagEnergy >= 0.08) {
      this.wagPhase += wagFreq * dt;
    }

    let renderFlip = this.dirBank === 'side' ? this.facing : 1;

    if (this.barkAnimTimer > 0 && this.motionState !== 'trot') {
      // Crisp, lively little bark hop & joyful upward snout tilt synced to single or double bark!
      this.vx = 0;
      this.vz = 0;
      renderFlip = this.facing;
      this.applySprite(this.pickWagPair(this.sideHappyWag));
      const u = THREE.MathUtils.clamp(1 - this.barkAnimTimer / Math.max(0.01, this.barkAnimDuration), 0, 1);
      const pulse = this.barkDouble ? Math.abs(Math.sin(u * Math.PI * 2)) : Math.sin(u * Math.PI);
      this.mesh.position.y = pulse * 0.11;
      this.mesh.rotation.z = this.facing * pulse * 0.105;
      this.mesh.scale.set(renderFlip * (1 + pulse * 0.045), 1 + pulse * 0.075, 1);
    } else if (this.motionState === 'trot') {
      // Splashers (Puddles) may wade across shallow/deep creek water ONLY outdoors for actions — NEVER clip walls/cliffs!
      const canPassWater = Boolean(!isIndoors && this.actionTarget && this.def.talent === 'splasher');
      const blockedCheck = (tx: number, tz: number) => params.isBlocked(tx, tz, canPassWater);

      // Gentle immediate unstuck nudge if dog ever spawned inside a prop/collider edge
      if (blockedCheck(this.x, this.z)) {
        const freed = findNearestWalkable(this.x, this.z, blockedCheck, player.x, player.z);
        if (!blockedCheck(freed.x, freed.z)) {
          this.x = freed.x;
          this.z = freed.z;
        }
      }

      let navX = desiredX;
      let navZ = desiredZ;

      const safeGoal = blockedCheck(desiredX, desiredZ)
        ? findNearestWalkable(desiredX, desiredZ, blockedCheck, player.x, player.z)
        : { x: desiredX, z: desiredZ };

      // 1) If we have clear line of sight to the goal, run smoothly straight there!
      if (hasLineOfSight(this.x, this.z, safeGoal.x, safeGoal.z, blockedCheck, 0.6)) {
        this.waypoints = [];
        navX = safeGoal.x;
        navZ = safeGoal.z;
      } else {
        // 2) Advance & string-pull existing waypoints
        while (
          this.waypoints.length > 0 &&
          Math.hypot(this.waypoints[0].x - this.x, this.waypoints[0].z - this.z) < 0.85
        ) {
          this.waypoints.shift();
        }
        if (this.waypoints.length > 1) {
          for (let j = this.waypoints.length - 1; j > 0; j--) {
            if (hasLineOfSight(this.x, this.z, this.waypoints[j].x, this.waypoints[j].z, blockedCheck, 0.6)) {
              this.waypoints.splice(0, j);
              break;
            }
          }
        }

        // Replan if no waypoints, or periodic refresh as player moves around corners
        const goalShifted =
          this.waypoints.length === 0 ||
          Math.hypot(
            this.waypoints[this.waypoints.length - 1].x - safeGoal.x,
            this.waypoints[this.waypoints.length - 1].z - safeGoal.z
          ) > 2.4;

        if ((this.waypoints.length === 0 || goalShifted) && this.repathTimer <= 0) {
          this.repathTimer = 0.42;
          let planned: Point2D[] | null = null;

          // Layer 1: Follow player's guaranteed-walkable breadcrumb trail (also works when returning fetch balls!)
          const returningToPlayer = !this.actionTarget || Math.hypot(desiredX - player.x, desiredZ - player.z) < 2.2;
          if (state.inWalkingPack && returningToPlayer && playerTrail.length > 0) {
            let anchorIdx = -1;
            for (let i = playerTrail.length - 1; i >= 0; i--) {
              const c = playerTrail[i];
              if (
                Math.hypot(c.x - this.x, c.z - this.z) < 16 &&
                hasLineOfSight(this.x, this.z, c.x, c.z, blockedCheck, 0.6)
              ) {
                anchorIdx = i;
                break;
              }
            }
            if (anchorIdx >= 0) {
              const trailSlice = playerTrail.slice(anchorIdx);
              trailSlice.push(safeGoal);
              planned = smoothPath({ x: this.x, z: this.z }, trailSlice, blockedCheck);
            }
          }

          // Layer 2: Bounded local 8-dir A* around cottages, ponds, walls & fetch/dig targets!
          if (!planned || planned.length === 0) {
            planned = findLocalAStarPath(this.x, this.z, safeGoal.x, safeGoal.z, blockedCheck, 260);
          }

          if (planned && planned.length > 0) {
            this.waypoints = planned;
          }
        }

        if (this.waypoints.length > 0) {
          navX = this.waypoints[0].x;
          navZ = this.waypoints[0].z;
        } else {
          navX = safeGoal.x;
          navZ = safeGoal.z;
        }
      }

      const dx = navX - this.x;
      const dz = navZ - this.z;
      const d = Math.max(0.001, Math.hypot(dx, dz));
      const speed = Math.min(maxSpeed, Math.max(1.8, distToGoal * 2.5));
      let targetVx = (dx / d) * speed;
      let targetVz = (dz / d) * speed;

      // 3-Force Boids Flocking (Separation + Pack Cohesion + Velocity Alignment) for organic living pack motion!
      let cohX = 0;
      let cohZ = 0;
      let cohCount = 0;
      let alignVx = 0;
      let alignVz = 0;
      let alignCount = 0;
      const useFlocking = state.inWalkingPack && this.packBehavior === 'swarm' && !this.actionTarget && !bonfireActive;

      for (const other of allDogs) {
        if (other === this) continue;
        const ox = this.x - other.x;
        const oz = this.z - other.z;
        const od = Math.hypot(ox, oz);
        const sepRadius = this.playPartnerId === other.def.id ? 0.92 : 1.38;
        if (od > 0.01 && od < sepRadius) {
          const push = (sepRadius - od) * 2.15;
          targetVx += (ox / od) * push;
          targetVz += (oz / od) * push;
        }
        if (useFlocking && other.isCurrentlyWalking && other.packBehavior === 'swarm' && od < 7.6) {
          cohX += other.x;
          cohZ += other.z;
          cohCount++;
          const otherSpd = Math.hypot(other.vx, other.vz);
          if (otherSpd > 0.65) {
            alignVx += other.vx;
            alignVz += other.vz;
            alignCount++;
          }
        }
      }

      if (useFlocking && cohCount > 0) {
        const cx = cohX / cohCount - this.x;
        const cz = cohZ / cohCount - this.z;
        const cd = Math.hypot(cx, cz);
        if (cd > 3.5) {
          const pull = Math.min(1.15, (cd - 3.5) * 0.34);
          targetVx += (cx / cd) * pull;
          targetVz += (cz / cd) * pull;
        }
      }
      if (useFlocking && alignCount > 0) {
        targetVx += (alignVx / alignCount - targetVx) * 0.2;
        targetVz += (alignVz / alignCount - targetVz) * 0.2;
      }
      const steeredMag = Math.hypot(targetVx, targetVz);
      const speedCap = maxSpeed * 1.12;
      if (steeredMag > speedCap) {
        targetVx = (targetVx / steeredMag) * speedCap;
        targetVz = (targetVz / steeredMag) * speedCap;
      }

      // Layer 3: Local obstacle whisker feelers skirt tree trunks, benches & corners smoothly!
      const steered = steerAroundLocalObstacle(
        this.x,
        this.z,
        targetVx,
        targetVz,
        this.steerSide,
        blockedCheck
      );
      targetVx = steered.vx;
      targetVz = steered.vz;
      if (steered.deflected) {
        this.steerSide = steered.side;
        this.steerMemoryTimer = 0.75;
      }

      this.vx = THREE.MathUtils.lerp(this.vx, targetVx, Math.min(1, dt * 8.0));
      this.vz = THREE.MathUtils.lerp(this.vz, targetVz, Math.min(1, dt * 8.0));

      const nextX = this.x + this.vx * dt;
      const nextZ = this.z + this.vz * dt;
      const canX = !blockedCheck(nextX, this.z);
      const canZ = !blockedCheck(this.x, nextZ);
      if (canX) this.x = nextX;
      if (canZ) this.z = nextZ;

      // Track net movement progress so we immediately repath if genuinely snagging
      this.progressCheckTimer += dt;
      if (this.progressCheckTimer >= 0.55) {
        const moved = Math.hypot(this.x - this.lastProgressPos.x, this.z - this.lastProgressPos.y);
        if (moved < 0.34 && distToGoal > 1.4) {
          this.stuckTimer += this.progressCheckTimer;
          this.repathTimer = 0; // Immediately retry A*!
          if (this.steerMemoryTimer <= 0) this.steerSide = -this.steerSide;
        } else {
          this.stuckTimer = Math.max(0, this.stuckTimer - 0.6);
        }
        this.lastProgressPos.set(this.x, this.z);
        this.progressCheckTimer = 0;
      }

      // Smooth 4-directional heading selection with strong axis hysteresis (zero diagonal flicker!)
      const moveSpeed = Math.hypot(this.vx, this.vz);
      if (this.dirCooldown <= 0 && moveSpeed > 0.5) {
        let nextDir: DogDirBank = this.dirBank;
        let nextFacing = this.facing;
        const absX = Math.abs(this.vx);
        const absZ = Math.abs(this.vz);
        if (this.dirBank === 'side') {
          if (this.vz > absX * 1.15) nextDir = 'down';
          else if (this.vz < -absX * 1.15) nextDir = 'up';
          else if (absX > 0.65) nextFacing = this.vx >= 0 ? 1 : -1;
        } else {
          if (absX > absZ * 1.15) {
            nextDir = 'side';
            if (absX > 0.45) nextFacing = this.vx >= 0 ? 1 : -1;
          } else if (this.vz > 0.45) {
            nextDir = 'down';
          } else if (this.vz < -0.45) {
            nextDir = 'up';
          }
        }
        if (nextDir !== this.dirBank || nextFacing !== this.facing) {
          this.dirBank = nextDir;
          this.facing = nextFacing;
          this.dirCooldown = 0.34;
        }
      }

      // Silky 6-frame mocap-guided distance-locked quadruped walk cycle!
      const animSpeed = Math.min(moveSpeed, 7.0);
      this.strideDist += animSpeed * dt;
      const walkFrame = Math.floor(this.strideDist / 0.42) % 6;
      if (this.dirBank === 'down') {
        renderFlip = 1;
        this.applySprite(this.downWalkPairs[walkFrame]);
      } else if (this.dirBank === 'up') {
        renderFlip = 1;
        this.applySprite(this.upWalkPairs[walkFrame]);
      } else {
        renderFlip = this.facing;
        this.applySprite(this.sideWalkPairs[walkFrame]);
      }

      // Natural suspension bob is baked cleanly into the 6 hand-painted mocap frames!
      // If barking while mid-trot (e.g. bounding to catch up or play-tag), layer a gentle joyful tilt!
      if (this.barkAnimTimer > 0) {
        const u = THREE.MathUtils.clamp(1 - this.barkAnimTimer / Math.max(0.01, this.barkAnimDuration), 0, 1);
        const pulse = this.barkDouble ? Math.abs(Math.sin(u * Math.PI * 2)) : Math.sin(u * Math.PI);
        this.mesh.position.y = pulse * 0.08;
        this.mesh.rotation.z = renderFlip * pulse * 0.075;
        this.mesh.scale.set(renderFlip, 1 + pulse * 0.055, 1);
      } else {
        this.mesh.position.y = 0;
        this.mesh.rotation.z = 0;
        this.mesh.scale.set(renderFlip, 1.0, 1);
      }
    } else if (this.happyPoseTimer > 0) {
      // Joyful play-bow / greeting animation with fast ecstatic tail wag!
      this.vx = 0;
      this.vz = 0;
      renderFlip = this.facing;
      this.applySprite(this.pickWagPair(this.sideHappyWag));
      this.mesh.position.y = Math.abs(Math.sin(timeSec * 9 + this.phaseSeed)) * 0.05;
      this.mesh.rotation.z = 0;
      this.mesh.scale.set(renderFlip, 1.0, 1);
    } else if (this.motionState === 'sniff') {
      // Curious ground-sniffing idle pose!
      this.vx = 0;
      this.vz = 0;
      renderFlip = this.facing;
      this.applySprite(this.sideSniffPair);
      this.mesh.position.y = 0;
      this.mesh.rotation.z = 0;
      const sniffBob = Math.sin(timeSec * 6.5 + this.phaseSeed) * 0.015;
      this.mesh.scale.set(renderFlip, 1 + sniffBob, 1);
    } else {
      // Settled stand/sit matching current facing direction + living mood-driven tail wag!
      this.vx = 0;
      this.vz = 0;
      const isSit = this.motionState === 'sit';
      if (this.dirBank === 'down') {
        renderFlip = 1;
        this.applySprite(this.pickWagPair(isSit ? this.downSitWag : this.downIdleWag));
      } else if (this.dirBank === 'up') {
        renderFlip = 1;
        this.applySprite(this.pickWagPair(isSit ? this.upSitWag : this.upIdleWag));
      } else {
        renderFlip = this.facing;
        this.applySprite(this.pickWagPair(isSit ? this.sideSitWag : this.sideStandWag));
      }
      this.mesh.position.y = 0;
      this.mesh.rotation.z = 0;
      const breath = Math.sin(timeSec * 2.2 + this.phaseSeed) * 0.012;
      this.mesh.scale.set(renderFlip, 1 + breath, 1);
    }

    // Last-resort warp fallback ONLY if truly unreachable (far away > 28u or genuinely stuck)
    const distToPlayer = Math.hypot(player.x - this.x, player.z - this.z);
    const stuckWarpMinDist = this.actionTarget ? 2.15 : 5.5;
    const stuckWarpTime = this.actionTarget ? 3.0 : 4.5;
    if (
      state.rescued &&
      state.inWalkingPack &&
      !packWaitMode &&
      !bonfireActive &&
      (distToPlayer > 28 || (this.stuckTimer >= stuckWarpTime && distToPlayer > stuckWarpMinDist))
    ) {
      const safeWarp = findNearestWalkable(
        player.x + this.restSlotOffset.x,
        player.z + this.restSlotOffset.y,
        params.isBlocked,
        player.x,
        player.z
      );
      this.x = safeWarp.x;
      this.z = safeWarp.z;
      this.vx = 0;
      this.vz = 0;
      this.cancelDistraction(allDogs);
      this.clearPath();
      this.motionState = 'stand';
    }

    this.mesh.rotation.y = cameraYaw;
    const targetGroundY = params.getGroundHeight(this.x, this.z);
    this.y = THREE.MathUtils.lerp(this.y, targetGroundY, Math.min(1, dt * 16));
    this.group.position.set(this.x, this.y, this.z);

    if (this.emote.timer > 0) {
      this.emote.timer -= dt;
      this.emote.sprite.position.y = 1.28 * this.def.sizeScale + 0.36 + Math.sin(timeSec * 4.5) * 0.05;
      if (this.emote.timer <= 0) {
        (this.emote.sprite.material as THREE.SpriteMaterial).opacity = 0;
      }
    }
  }
}

export class VillagerActor {
  public readonly def: VillagerDef;
  public readonly group = new THREE.Group();
  public readonly mesh: THREE.Mesh;
  public readonly shadow: THREE.Mesh;
  public readonly indicator: THREE.Sprite;
  private readonly chatIconTex: THREE.Texture;
  private readonly heartEventTex: THREE.Texture;
  private showingHeartIcon = false;
  private path: Point2D[] = [];
  private lastGoalX = 0;
  private lastGoalZ = 0;
  private repathCooldown = 0;
  public x: number;
  public z: number;

  constructor(scene: THREE.Scene, def: VillagerDef) {
    this.def = def;
    this.x = def.pos.x;
    this.z = def.pos.z;
    this.lastGoalX = def.pos.x;
    this.lastGoalZ = def.pos.z;
    this.group.position.set(this.x, 0, this.z);

    this.mesh = assets.createBillboardMesh(def.spriteId, 1.56, 1.84, { normalScale: 0.7 });
    this.shadow = assets.createContactShadow(0.56, 0.4);

    this.chatIconTex = assets.createEmoteCanvasTexture('💬', '#fff7e0');
    this.heartEventTex = assets.createEmoteCanvasTexture('💛', '#ffe98a');
    const indMat = new THREE.SpriteMaterial({ map: this.chatIconTex, transparent: true, opacity: 0.92, depthTest: false });
    this.indicator = new THREE.Sprite(indMat);
    this.indicator.scale.set(0.64, 0.64, 1);
    this.indicator.position.set(0, 2.25, 0);

    this.group.add(this.mesh, this.shadow, this.indicator);
    scene.add(this.group);
  }

  public update(
    dt: number,
    timeSec: number,
    cameraYaw: number,
    bonfireActive: boolean,
    bonfireSlotIdx: number,
    hasHighlight: boolean,
    groundY = 0,
    scheduledPos?: { x: number; z: number },
    isBlocked?: (x: number, z: number) => boolean,
    hasHeartEvent = false
  ): void {
    let tx = scheduledPos ? scheduledPos.x : this.def.pos.x;
    let tz = scheduledPos ? scheduledPos.z : this.def.pos.z;
    if (bonfireActive) {
      const spots: [number, number][] = [
        [-2.2, 0.8],
        [4.2, 0.8],
        [-1.8, 4.2],
        [3.8, 4.2]
      ];
      [tx, tz] = spots[bonfireSlotIdx % spots.length];
    }

    // Replan collision-aware A* path whenever scheduled target shifts so villagers NEVER walk through walls, fire, or water!
    this.repathCooldown = Math.max(0, this.repathCooldown - dt);
    const goalChanged = Math.hypot(tx - this.lastGoalX, tz - this.lastGoalZ) > 0.6;
    if (goalChanged && isBlocked) {
      this.lastGoalX = tx;
      this.lastGoalZ = tz;
      const safeGoal = findNearestWalkable(tx, tz, isBlocked, this.x, this.z);
      const rawDist = Math.hypot(safeGoal.x - this.x, safeGoal.z - this.z);
      if (rawDist > 1.2 && !hasLineOfSight(this.x, this.z, safeGoal.x, safeGoal.z, isBlocked)) {
        const found = findLocalAStarPath(this.x, this.z, safeGoal.x, safeGoal.z, isBlocked, 26);
        this.path = found ?? [];
      } else {
        this.path = [];
      }
    }

    let wpX = tx;
    let wpZ = tz;
    if (this.path.length > 0) {
      wpX = this.path[0].x;
      wpZ = this.path[0].z;
      if (Math.hypot(wpX - this.x, wpZ - this.z) < 0.65) {
        this.path.shift();
        if (this.path.length > 0) {
          wpX = this.path[0].x;
          wpZ = this.path[0].z;
        }
      }
    }

    const dx = wpX - this.x;
    const dz = wpZ - this.z;
    const dist = Math.hypot(dx, dz);
    const speed = bonfireActive ? 4.4 : 2.7;
    if (dist > 0.08) {
      const step = Math.min(dist, dt * speed);
      let nx = this.x + (dx / dist) * step;
      let nz = this.z + (dz / dist) * step;
      if (isBlocked && isBlocked(nx, nz)) {
        const steered = steerAroundLocalObstacle(this.x, this.z, (dx / dist) * speed, (dz / dist) * speed, 1, isBlocked);
        const sx = this.x + steered.vx * dt;
        const sz = this.z + steered.vz * dt;
        if (steered.deflected && !isBlocked(sx, sz)) {
          nx = sx;
          nz = sz;
        } else if (this.repathCooldown <= 0) {
          this.repathCooldown = 1.8;
          const safeGoal = findNearestWalkable(tx, tz, isBlocked, this.x, this.z);
          const found = findLocalAStarPath(this.x, this.z, safeGoal.x, safeGoal.z, isBlocked, 28);
          if (found && found.length > 1) {
            this.path = found;
          } else if (Math.hypot(tx - this.x, tz - this.z) > 16) {
            nx = safeGoal.x;
            nz = safeGoal.z;
            this.path = [];
          } else {
            nx = this.x;
            nz = this.z;
          }
        } else {
          nx = this.x;
          nz = this.z;
        }
      }
      this.x = nx;
      this.z = nz;
    } else if (this.path.length === 0) {
      this.x = tx;
      this.z = tz;
    }

    const walkBob = dist > 0.16 ? Math.abs(Math.sin(timeSec * 8.5 + bonfireSlotIdx)) * 0.08 : 0;
    this.group.position.set(this.x, groundY + walkBob, this.z);
    this.mesh.rotation.y = cameraYaw;
    const flipX = Math.abs(dx) > 0.15 ? (dx < 0 ? -1 : 1) : 1;
    this.mesh.scale.set(flipX, 1 + Math.sin(timeSec * 2.0 + bonfireSlotIdx) * 0.012, 1);

    // Swap overhead indicator cleanly to glowing golden Heart when an opt-in Heart Story is ready!
    if (hasHeartEvent !== this.showingHeartIcon) {
      this.showingHeartIcon = hasHeartEvent;
      (this.indicator.material as THREE.SpriteMaterial).map = hasHeartEvent ? this.heartEventTex : this.chatIconTex;
      (this.indicator.material as THREE.SpriteMaterial).needsUpdate = true;
    }
    const pulse = hasHeartEvent ? 0.78 + Math.sin(timeSec * 4.2 + bonfireSlotIdx) * 0.08 : 0.64;
    this.indicator.scale.set(pulse, pulse, 1);
    this.indicator.visible = hasHeartEvent || hasHighlight || bonfireActive;
    this.indicator.position.y = 2.22 + Math.sin(timeSec * 3.2 + bonfireSlotIdx) * 0.07;
  }
}
