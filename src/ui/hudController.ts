import {
  BUILDING_DEFS,
  COSMETICS,
  DOG_DEFS,
  getTownRank,
  INGREDIENTS,
  RELIC_DEFS,
  SEASON_META,
  SEASON_ORDER,
  SIGNPOSTS,
  TOWN_RANKS,
  TOWN_REQUESTS,
  TREAT_RECIPES,
  VILLAGER_DEFS,
  YARD_PROPS
} from '../data/gameData';
import { BuildingId, DogCosmetic, PortraitMood, SeasonType, TimePhase, TreatId, ZoneId } from '../data/types';
import { GameStateManager } from '../game/gameState';
import { getVillagerScheduledWaypoint, hasSkillPerk } from '../game/lifeSimSystems';
import { cozyAudio } from '../audio/cozyAudio';
import { getStoredGraphicsQuality, GraphicsQuality } from '../engine/postProcessing';
import {
  cycleFocusedSelect,
  glyphHTML,
  glyphText,
  inputManager,
  navigateModalFocus
} from '../engine/gamepadInput';
import { MAP_TEX_H, MAP_TEX_W, worldToMapNorm } from '../engine/worldMapCapture';
import { FestivalDef, getDisplayName, getFestivalForDate, getLuckTier, VILLAGER_SCHEDULES } from '../data/dataRegistry';
import {
  appendSkillsAndNotesToJournal,
  appendWorkshopGearAndBlueprints,
  buildVillagerGiftRow,
  getFestivalBannerForHud,
  LifeSimModalHost,
  renderCreekSkimmingModal,
  renderExpeditionModal,
  renderFestivalModal,
  renderHeartEventModal,
  renderMorningBulletinModal,
  renderMysteryAppraisalModal,
  renderProcessingStationModal,
  renderRestorationHallModal,
  renderShippingBinModal,
  renderSkillPerkModal,
  renderSunbeamIsleModal,
  renderYardGridModal,
  resetExpeditionUi,
  stepBackFromYardInspector,
  toggleYardGridFocusPane
} from './lifeSimModals';

export type ModalKind =
  | null
  | 'welcome'
  | 'almanac'
  | 'satchel'
  | 'social'
  | 'map'
  | 'board'
  | 'options'
  | 'oven_station'
  | 'yard_station'
  | 'notice_board_station'
  | 'signpost_map'
  | 'ritual'
  | 'villager'
  | 'windmill_gears'
  | 'watermill_sluice'
  | 'clue_board'
  | 'morning_bulletin'
  | 'yard_grid'
  | 'processing_station'
  | 'restoration_hall'
  | 'skill_perk'
  | 'expedition'
  | 'creek_skimming'
  | 'mystery_appraisal'
  | 'sunbeam_isle'
  | 'heart_event'
  | 'festival'
  | 'shipping_bin'
  | 'bed_confirm';

type BinderTabId = 'almanac' | 'satchel' | 'social' | 'map' | 'board' | 'options';
const BINDER_TABS: { id: BinderTabId; label: string; icon: string }[] = [
  { id: 'almanac', label: 'Pack', icon: 'sd_tab_pack' },
  { id: 'satchel', label: 'Satchel', icon: 'sd_tab_kitchen' },
  { id: 'social', label: 'Social', icon: 'sd_tab_social' },
  { id: 'map', label: 'Map', icon: 'icon_map' },
  { id: 'board', label: 'Journal', icon: 'sd_tab_collections' },
  { id: 'options', label: 'Options', icon: 'icon_star' }
];

export type ClueBoardTopic =
  | 'bakery_chalkboard'
  | 'singing_stones'
  | 'ridge_sketch'
  | 'starlight_chart'
  | 'spyglass'
  | 'scrapbook';

export interface ContextPromptInfo {
  key: string;
  label: string;
  worldX: number;
  worldY?: number;
  worldZ: number;
  action: () => void;
}

export interface HudCallbacks {
  onWhistle: () => void;
  onTogglePackWait: () => void;
  onPetNearestPack: () => void;
  onTossTreat: () => void;
  onScentTrack: () => void;
  onThrowFetch: () => void;
  onToggleWeather: () => void;
  onCycleTimePhase: () => void;
  onSetSeason: (season: SeasonType) => void;
  onSetGraphicsQuality?: (quality: GraphicsQuality) => void;
  getGraphicsQuality?: () => GraphicsQuality;
  onEndBonfire: () => void;
  onTogglePostcard: () => void;
  onCapturePostcard: () => void;
  onPostcardPose: () => void;
  onPetDog: (dogId: string) => void;
  onRescueComplete: (dogId: string, name: string) => void;
  onStrayPackHello: (dogId: string) => void;
  onMatchVillager: (dogId: string, villagerId: string) => void;
  onRewardEarned: (kind: 'warmth' | 'renown', amount: number, screenX?: number, screenY?: number) => void;
  onStandFromBench: () => void;
  onFastTravel: (signpostId: string) => void;
  onSolveWindmillGears: () => void;
  onSolveWatermillSluice: () => void;
  onExitBuilding: () => void;
  onConfirmSleep?: () => void;
  hasCreekMasterBuff?: () => boolean;
  getActiveBuilding: () => BuildingId | null;
  getPlayerPos: () => { x: number; z: number };
  getWorldMapSnapshot: () => HTMLCanvasElement;
  onWorldMapReady: (fn: () => void) => () => void;
}

const ZONE_LABELS: Record<ZoneId, string> = {
  sanctuary: 'Sanctuary',
  village: 'Cloverbrook',
  orchard: 'Orchard & Mill',
  creek: 'Willow Creek',
  ridge: 'Bramble Ridge',
  woods: 'Pine Ruins',
  lake: 'Starlight Lake'
};

const TALENT_ICONS: Record<string, string> = {
  digger: '🕳️',
  tracker: '👃',
  splasher: '💦',
  herder: '🍎',
  heartwarmer: '💛'
};

function pxIcon(name: string, size = 18): string {
  return `<img class="ui-px-icon" src="./assets/ui/${name}.webp" style="width:${size}px;height:${size}px;" alt="" />`;
}

function spritePxIcon(spriteId: string, size = 18): string {
  return `<img class="ui-px-icon" src="./assets/sprites/${spriteId}.webp" style="width:${size}px;height:${size}px;" alt="" />`;
}

const HUD_SIZE_STORAGE_KEY = 'cloverbrook_hud_size';
export type HudSizeMode = 'standard' | 'large';

export function getStoredHudSize(): HudSizeMode {
  try {
    return localStorage.getItem(HUD_SIZE_STORAGE_KEY) === 'large' ? 'large' : 'standard';
  } catch {
    return 'standard';
  }
}

export function applyHudSizeMode(mode: HudSizeMode): void {
  try {
    localStorage.setItem(HUD_SIZE_STORAGE_KEY, mode);
  } catch {
    // ignore storage errors in restricted contexts
  }
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.hudSize = mode;
  }
}

function pxHearts(count: number, size = 12, max = 5): string {
  const n = Math.max(0, Math.min(max, count));
  let out = '';
  for (let i = 0; i < n; i++) out += pxIcon('icon_heart', size);
  return out;
}

function escapeAttr(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function qualityStarHTML(tier: 'none' | 'silver' | 'gold' | 'iridium'): string {
  if (tier === 'none') return '';
  return `<span class="sd-quality-star ${tier}">★</span>`;
}

export class HudController {
  private root: HTMLElement;
  private state: GameStateManager;
  private cb: HudCallbacks;

  public activeModal: ModalKind = null;
  public activeDogId: string | null = null;
  public activeVillagerId: string | null = null;
  public activeClueTopic: ClueBoardTopic | null = null;
  public ovenStationMode: 'home' | 'bakery' = 'home';
  public activeSignpostId: string | null = null;
  private activeStationTile: { col: number; row: number } = { col: 0, row: 0 };
  private activeSkimmingZone: 'creek' | 'lake' = 'creek';
  private activeHeartEvent: { villagerId: string; milestone: number } | null = null;
  private activeHeartReplay = false;
  private activeFestival: FestivalDef | null = null;
  private workshopTab: 'props' | 'gear' | 'machines' = 'props';
  private confirmMatchVillagerId: string | null = null;
  private villagerCustomReaction: string | null = null;
  public postcardMode = false;
  public bonfireActive = false;
  public packWaitMode = false;
  public sittingLabel: string | null = null;

  private currentZone: ZoneId = 'sanctuary';
  private currentBuildingLabel: string | null = null;
  private contextPrompt: ContextPromptInfo | null = null;
  private renderedSitting = false;
  private toasts: { id: number; text: string }[] = [];
  private toastSeq = 1;
  private ritualNameDraft = '';
  private ritualFeedback = '';
  private ritualClearedBrambles = new Map<string, Set<number>>();
  private welcomeGuardUntil = 0;
  private renamingDogId: string | null = null;
  private confirmResetActive = false;
  private villagerDialogueIdx = 0;
  private villagerMood: PortraitMood = 'neutral';
  private lastModalConfirmAt = 0;
  private activePepText: string | null = null;

  private hudOverlayEl: HTMLDivElement;
  private worldBubbleLayerEl: HTMLDivElement;
  private modalLayerEl: HTMLDivElement;
  private toastLayerEl: HTMLDivElement;
  private flyLayerEl: HTMLDivElement;
  private floatLayerEl: HTMLDivElement;
  private rankBannerEl: HTMLDivElement;
  private promptSlotEl: HTMLDivElement;
  private doorFadeEl: HTMLDivElement;
  private tooltipEl: HTMLDivElement;
  private clockTextEl: HTMLElement | null = null;
  private clockIconEl: HTMLImageElement | null = null;
  private zoneTextEl: HTMLElement | null = null;
  private pepPillEl: HTMLElement | null = null;
  private playerSpriteImg: HTMLImageElement;
  private unsubMapReady: (() => void) | null = null;
  private rankBannerTimer: number | null = null;
  private lastHoverTickTarget: HTMLElement | null = null;

  constructor(root: HTMLElement, state: GameStateManager, cb: HudCallbacks) {
    this.root = root;
    this.state = state;
    this.cb = cb;
    applyHudSizeMode(getStoredHudSize());
    this.playerSpriteImg = new Image();
    this.playerSpriteImg.src = './assets/sprites/player_front.webp';

    this.worldBubbleLayerEl = document.createElement('div');
    this.worldBubbleLayerEl.className = 'world-action-bubble-anchor';
    this.hudOverlayEl = document.createElement('div');
    this.toastLayerEl = document.createElement('div');
    this.toastLayerEl.className = 'toast-stack';
    this.flyLayerEl = document.createElement('div');
    this.flyLayerEl.className = 'hud-fly-layer';
    this.floatLayerEl = document.createElement('div');
    this.floatLayerEl.className = 'hud-float-layer';
    this.rankBannerEl = document.createElement('div');
    this.promptSlotEl = document.createElement('div');
    this.promptSlotEl.className = 'hud-bottom-center';
    this.modalLayerEl = document.createElement('div');
    this.modalLayerEl.className = 'modal-layer-root';
    this.doorFadeEl = document.createElement('div');
    this.doorFadeEl.className = 'door-fade-overlay';
    this.tooltipEl = document.createElement('div');
    this.tooltipEl.className = 'sd-tooltip';

    this.root.append(
      this.worldBubbleLayerEl,
      this.hudOverlayEl,
      this.floatLayerEl,
      this.flyLayerEl,
      this.toastLayerEl,
      this.rankBannerEl,
      this.promptSlotEl,
      this.modalLayerEl,
      this.doorFadeEl,
      this.tooltipEl
    );
    this.bindTooltipDelegation();
    this.bindHoverTickDelegation();

    if (!this.state.save.tutorialSeen) {
      this.activeModal = 'welcome';
      this.welcomeGuardUntil = performance.now() + 450;
    }

    this.state.subscribe(() => {
      this.renderHUD();
      const skipAutoRerender = new Set<ModalKind>([
        'ritual',
        'windmill_gears',
        'watermill_sluice',
        'creek_skimming',
        'expedition',
        'yard_grid',
        'restoration_hall',
        'processing_station',
        'mystery_appraisal',
        'sunbeam_isle',
        'festival',
        'shipping_bin',
        'heart_event',
        'villager'
      ]);
      if (this.activeModal && !skipAutoRerender.has(this.activeModal)) {
        this.renderModal();
      }
    });

    inputManager.subscribe((_mode, connectedName) => {
      if (connectedName) this.pushToast(`🎮 ${connectedName}`);
      this.renderHUD();
      this.refreshContextPrompt();
      if (
        this.activeModal &&
        this.activeModal !== 'ritual' &&
        this.activeModal !== 'windmill_gears' &&
        this.activeModal !== 'watermill_sluice' &&
        this.activeModal !== 'creek_skimming' &&
        this.activeModal !== 'expedition' &&
        this.activeModal !== 'yard_grid'
      ) {
        this.renderModal();
      }
    });

    this.renderHUD();
    this.renderModal();
  }

  public handleGamepadModalNav(dx: number, dy: number): void {
    if (!this.activeModal) return;
    if (navigateModalFocus(this.modalLayerEl, dx, dy)) {
      cozyAudio.playClick();
    }
  }

  public handleGamepadModalConfirm(): void {
    if (!this.activeModal) return;
    const now = performance.now();
    if (now - this.lastModalConfirmAt < 110) return;
    this.lastModalConfirmAt = now;

    const active = document.activeElement as HTMLElement | null;
    if (active && this.modalLayerEl.contains(active)) {
      if (active instanceof HTMLSelectElement) {
        cycleFocusedSelect(this.modalLayerEl, 1);
        cozyAudio.playClick();
        return;
      }
      if (active instanceof HTMLButtonElement && !active.disabled) {
        active.click();
        return;
      }
    }
    const firstBtn =
      this.modalLayerEl.querySelector<HTMLButtonElement>('.modal-body .cozy-btn.primary:not(:disabled):not(#btn-reset-save)') ??
      this.modalLayerEl.querySelector<HTMLButtonElement>('.modal-body button:not(:disabled):not(#btn-reset-save)') ??
      this.modalLayerEl.querySelector<HTMLButtonElement>('button:not(:disabled):not(#btn-close-modal):not(#btn-reset-save)');
    if (firstBtn) {
      firstBtn.focus();
      firstBtn.click();
    }
  }

  public handleGamepadTabSwitch(dir: number): void {
    if (this.activeModal === 'yard_grid') {
      if (toggleYardGridFocusPane(this.modalLayerEl)) cozyAudio.playClick();
      return;
    }
    if (this.activeModal === 'yard_station') {
      const order: ('props' | 'gear' | 'machines')[] = ['props', 'gear', 'machines'];
      const idx = order.indexOf(this.workshopTab);
      this.workshopTab = order[(idx + dir + order.length) % order.length];
      cozyAudio.playTabFlip();
      this.renderModal();
      return;
    }
    const idx = BINDER_TABS.findIndex((t) => t.id === this.activeModal);
    if (idx >= 0) {
      const next = BINDER_TABS[(idx + dir + BINDER_TABS.length) % BINDER_TABS.length];
      this.activeModal = next.id;
      cozyAudio.playTabFlip();
      this.hideTooltip();
      this.renderModal();
      return;
    }
    if (this.activeModal && cycleFocusedSelect(this.modalLayerEl, dir)) {
      cozyAudio.playClick();
    }
  }

  public handleGamepadCancel(): void {
    if (this.activeModal === 'yard_grid' && stepBackFromYardInspector(this.modalLayerEl)) {
      cozyAudio.playClick();
      return;
    }
    this.closeModal();
  }

  public scrollModalBody(deltaPx: number): void {
    const body = this.modalLayerEl.querySelector<HTMLElement>('.modal-body');
    if (body) body.scrollTop += deltaPx;
  }

  private bindHoverTickDelegation(): void {
    const hoverSelector =
      '.sd-hotbar-slot, .sd-inv-slot, .polaroid-card:not(.locked), .sd-social-row, .binder-tab, .yard-grid-tile';
    this.root.addEventListener('pointerover', (e) => {
      const target = (e.target as HTMLElement | null)?.closest<HTMLElement>(hoverSelector) ?? null;
      if (target && target !== this.lastHoverTickTarget) {
        this.lastHoverTickTarget = target;
        cozyAudio.playHoverTick();
      } else if (!target) {
        this.lastHoverTickTarget = null;
      }
    });
    this.root.addEventListener('pointerleave', () => {
      this.lastHoverTickTarget = null;
    });
  }

  private bindTooltipDelegation(): void {
    const showFor = (el: HTMLElement, x: number, y: number, anchorRect?: DOMRect) => {
      const title = el.dataset.ttTitle;
      const body = el.dataset.ttBody;
      if (!title) {
        this.hideTooltip();
        return;
      }
      const badge = el.dataset.ttBadge ? `<span style="color:var(--accent-terracotta);">${el.dataset.ttBadge}</span>` : '';
      this.tooltipEl.innerHTML = `
        <div class="sd-tooltip-title"><span>${title}</span>${badge}</div>
        ${body ? `<div class="sd-tooltip-body">${body}</div>` : ''}
      `;
      this.tooltipEl.classList.add('visible');
      const tw = this.tooltipEl.offsetWidth || 220;
      const th = this.tooltipEl.offsetHeight || 68;
      if (anchorRect) {
        // Position cleanly BELOW or ABOVE the focused element — NEVER covering the focused button/card!
        const left = Math.min(window.innerWidth - tw - 12, Math.max(12, anchorRect.left + anchorRect.width * 0.5 - tw * 0.5));
        const spaceBelow = window.innerHeight - anchorRect.bottom - 12;
        const top = spaceBelow >= th + 8 ? anchorRect.bottom + 8 : Math.max(12, anchorRect.top - th - 8);
        this.tooltipEl.style.left = `${left}px`;
        this.tooltipEl.style.top = `${top}px`;
      } else {
        const left = Math.min(window.innerWidth - tw - 12, Math.max(12, x + 14));
        const top = y + 18 + th > window.innerHeight ? Math.max(12, y - th - 12) : y + 18;
        this.tooltipEl.style.left = `${left}px`;
        this.tooltipEl.style.top = `${top}px`;
      }
    };

    this.root.addEventListener('pointermove', (e) => {
      const target = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-tt-title]');
      if (target) showFor(target, e.clientX, e.clientY);
      else this.hideTooltip();
    });
    this.root.addEventListener('pointerleave', () => this.hideTooltip());
    this.root.addEventListener('focusin', (e) => {
      const active = e.target as HTMLElement | null;
      // Only show focus tooltips on compact slots/HUD items (never cover full polaroid cards!)
      const target = active?.matches('[data-tt-title]')
        ? active
        : active?.closest<HTMLElement>('.sd-inv-slot[data-tt-title], .sd-hotbar-slot[data-tt-title]');
      if (target) {
        const r = target.getBoundingClientRect();
        showFor(target, r.left + r.width * 0.5, r.bottom, r);
      } else {
        this.hideTooltip();
      }
    });
    this.root.addEventListener('focusout', () => this.hideTooltip());
  }

  public spawnFlyingRewards(kind: 'warmth' | 'renown', amount: number, startX?: number, startY?: number): void {
    const targetId = kind === 'warmth' ? '#hud-warmth-cell' : '#hud-rank-cell';
    const targetEl = this.hudOverlayEl.querySelector<HTMLElement>(targetId);
    const tRect = targetEl?.getBoundingClientRect();
    const endX = tRect && tRect.width > 0 ? tRect.left + tRect.width * 0.5 : window.innerWidth - 135;
    const endY = tRect && tRect.height > 0 ? tRect.top + tRect.height * 0.5 : 108;
    const sx = startX ?? window.innerWidth * 0.5;
    const sy = startY ?? window.innerHeight * 0.48;
    const orbCount = Math.max(2, Math.min(6, Math.ceil(amount / 6)));
    const iconName = kind === 'warmth' ? 'icon_sparkle' : 'icon_star';

    for (let i = 0; i < orbCount; i++) {
      const delayMs = i * 75;
      window.setTimeout(() => {
        const img = document.createElement('img');
        img.className = 'hud-fly-orb';
        img.src = `./assets/ui/${iconName}.webp`;
        this.flyLayerEl.appendChild(img);

        const ctrlX = (sx + endX) * 0.5 + (i - (orbCount - 1) * 0.5) * 44;
        const ctrlY = Math.min(sy, endY) - 65 - (i % 3) * 22;
        const duration = 560 + i * 28;
        const t0 = performance.now();

        const step = (now: number) => {
          const t = Math.min(1, (now - t0) / duration);
          const e = 1 - Math.pow(1 - t, 3);
          const inv = 1 - e;
          const x = inv * inv * sx + 2 * inv * e * ctrlX + e * e * endX;
          const y = inv * inv * sy + 2 * inv * e * ctrlY + e * e * endY;
          const sc = 0.85 + Math.sin(e * Math.PI) * 0.45;
          img.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0) scale(${sc.toFixed(2)})`;
          img.style.opacity = t > 0.88 ? String(Math.max(0, (1 - t) / 0.12)) : '1';
          if (t < 1) {
            requestAnimationFrame(step);
          } else {
            img.remove();
            cozyAudio.playCoinSlot(i);
            const liveCell = this.hudOverlayEl.querySelector<HTMLElement>(targetId);
            if (liveCell) {
              liveCell.classList.remove('pop-flash');
              void liveCell.offsetWidth;
              liveCell.classList.add('pop-flash');
            }
          }
        };
        requestAnimationFrame(step);
      }, delayMs);
    }
  }

  public spawnWorldFloatText(
    text: string,
    screenX: number,
    screenY: number,
    variant: 'gold' | 'heart' | 'sage' = 'gold'
  ): void {
    const el = document.createElement('div');
    el.className = `world-float-text accent-${variant}`;
    el.textContent = text;
    el.style.left = `${Math.round(Math.max(48, Math.min(window.innerWidth - 48, screenX)))}px`;
    el.style.top = `${Math.round(Math.max(54, Math.min(window.innerHeight - 90, screenY)))}px`;
    this.floatLayerEl.appendChild(el);
    window.setTimeout(() => el.remove(), 1280);
  }

  public showRankUpBanner(rank: number, title: string, perk: string): void {
    if (this.rankBannerTimer !== null) window.clearTimeout(this.rankBannerTimer);
    this.rankBannerEl.innerHTML = `
      <div class="sd-rank-banner">
        <div class="sd-rank-banner-kicker">★ CLOVERBROOK TOWN RANK UP! ★</div>
        <div class="sd-rank-banner-title">Rank ${rank} · ${title}</div>
        <div class="sd-rank-banner-perk">✨ ${perk}</div>
      </div>
    `;
    this.rankBannerTimer = window.setTimeout(() => {
      this.rankBannerEl.innerHTML = '';
      this.rankBannerTimer = null;
    }, 3900);
  }

  public setActivePepBuff(label: string | null, secondsLeft: number): void {
    const text = label && secondsLeft > 0 ? `${label} · ${Math.ceil(secondsLeft)}s` : null;
    if (text === this.activePepText) return;
    this.activePepText = text;
    if (this.pepPillEl) {
      if (text) {
        this.pepPillEl.textContent = text;
        this.pepPillEl.style.display = 'flex';
      } else {
        this.pepPillEl.style.display = 'none';
      }
    }
  }

  private hideTooltip(): void {
    this.tooltipEl.classList.remove('visible');
  }

  private refreshContextPrompt(): void {
    const prev = this.contextPrompt;
    this.contextPrompt = null;
    this.setContextPrompt(prev);
  }

  public isPausedByUI(): boolean {
    return this.activeModal !== null;
  }

  public pushToast(text: string): void {
    const id = this.toastSeq++;
    this.toasts.push({ id, text });
    if (this.toasts.length > 3) this.toasts.shift();
    this.renderToasts();
    window.setTimeout(() => {
      this.toasts = this.toasts.filter((t) => t.id !== id);
      this.renderToasts();
    }, 3000);
  }

  public flashDoorFade(onMidpoint: () => void): void {
    this.doorFadeEl.classList.add('active');
    window.setTimeout(() => {
      onMidpoint();
      window.setTimeout(() => {
        this.doorFadeEl.classList.remove('active');
      }, 65);
    }, 155);
  }

  public updateLiveClock(zone: ZoneId, buildingLabel: string | null = null): void {
    this.currentZone = zone;
    this.currentBuildingLabel = buildingLabel;
    if (this.clockTextEl) {
      this.clockTextEl.textContent = this.state.formatClock();
    }
    if (this.clockIconEl) {
      const iconName =
        this.state.save.weather === 'rain'
          ? 'icon_rain'
          : this.state.save.weather === 'snow'
            ? 'sd_season_winter'
            : this.phaseIconName(this.state.getTimePhase());
      const wanted = `./assets/ui/${iconName}.webp`;
      if (!this.clockIconEl.src.endsWith(`/ui/${iconName}.webp`)) {
        this.clockIconEl.src = wanted;
      }
    }
    if (this.zoneTextEl) {
      this.zoneTextEl.textContent = buildingLabel ?? ZONE_LABELS[zone];
    }
  }

  public setContextPrompt(info: ContextPromptInfo | null): void {
    const sittingNow = Boolean(this.sittingLabel);
    const same =
      sittingNow === this.renderedSitting &&
      ((info === null && this.contextPrompt === null) ||
        (info !== null &&
          this.contextPrompt !== null &&
          info.label === this.contextPrompt.label &&
          info.key === this.contextPrompt.key &&
          Math.abs(info.worldX - this.contextPrompt.worldX) < 0.08 &&
          Math.abs(info.worldZ - this.contextPrompt.worldZ) < 0.08));
    this.contextPrompt = info;
    this.renderedSitting = sittingNow;
    if (same) return;

    this.promptSlotEl.innerHTML = '';
    this.worldBubbleLayerEl.innerHTML = '';
    if (this.postcardMode || this.activeModal) {
      this.worldBubbleLayerEl.classList.remove('visible');
      return;
    }

    if (this.sittingLabel) {
      this.worldBubbleLayerEl.classList.remove('visible');
      const m = inputManager.mode;
      const sitEl = document.createElement('div');
      sitEl.className = 'cozy-panel context-prompt hud-interactive';
      sitEl.innerHTML = `<button class="cozy-btn primary" id="btn-stand-up">${glyphHTML('interact', m)} Stand</button> <button class="cozy-btn" id="btn-sit-photo">${glyphHTML('postcard', m)} 📸</button>`;
      sitEl.querySelector('#btn-stand-up')?.addEventListener('click', () => this.cb.onStandFromBench());
      sitEl.querySelector('#btn-sit-photo')?.addEventListener('click', () => this.cb.onTogglePostcard());
      this.promptSlotEl.appendChild(sitEl);
      return;
    }

    if (info) {
      const el = document.createElement('button');
      el.className = 'world-action-bubble hud-interactive';
      el.type = 'button';
      el.innerHTML = `${glyphHTML('interact', inputManager.mode)} <span class="world-action-label">${info.label}</span>`;
      el.addEventListener('click', () => {
        cozyAudio.playClick();
        info.action();
      });
      this.worldBubbleLayerEl.appendChild(el);
    } else {
      this.worldBubbleLayerEl.classList.remove('visible');
    }
  }

  public updateWorldBubbleScreenPos(screenX: number, screenY: number, visible: boolean): void {
    if (!visible || !this.contextPrompt || this.sittingLabel || this.postcardMode || this.activeModal) {
      this.worldBubbleLayerEl.classList.remove('visible');
      return;
    }
    const padX = 112;
    const minY = 64;
    const maxY = Math.max(minY + 10, window.innerHeight - 146);
    const cx = Math.max(padX, Math.min(window.innerWidth - padX, screenX));
    const cy = Math.max(minY, Math.min(maxY, screenY));
    this.worldBubbleLayerEl.style.transform = `translate3d(${Math.round(cx)}px, ${Math.round(cy)}px, 0)`;
    this.worldBubbleLayerEl.classList.add('visible');
  }

  public openModal(kind: ModalKind): void {
    cozyAudio.playClick();
    this.activeModal = kind;
    this.renamingDogId = null;
    this.confirmResetActive = false;
    this.promptSlotEl.innerHTML = '';
    this.worldBubbleLayerEl.innerHTML = '';
    this.worldBubbleLayerEl.classList.remove('visible');
    this.renderHUD();
    this.renderModal();
  }

  public openOvenStation(mode: 'home' | 'bakery'): void {
    this.ovenStationMode = mode;
    this.openModal('oven_station');
  }

  public openYardStation(): void {
    this.openModal('yard_station');
  }

  public openNoticeBoardStation(): void {
    this.openModal('notice_board_station');
  }

  public openSignpostTravelMap(signpostId: string): void {
    this.activeSignpostId = signpostId;
    this.openModal('signpost_map');
  }

  public openMorningBulletin(): void {
    this.openModal('morning_bulletin');
  }

  public openYardGrid(): void {
    this.openModal('yard_grid');
  }

  public openProcessingStation(col: number, row: number): void {
    this.activeStationTile = { col, row };
    this.openModal('processing_station');
  }

  public openRestorationHall(): void {
    this.openModal('restoration_hall');
  }

  public openSkillPerkModal(): void {
    this.openModal('skill_perk');
  }

  public openExpedition(mode: 'pine_hollows' | 'starlight_endless', startGlade = 1): void {
    resetExpeditionUi(mode, startGlade);
    this.openModal('expedition');
  }

  public openCreekSkimming(zone: 'creek' | 'lake'): void {
    this.activeSkimmingZone = zone;
    this.openModal('creek_skimming');
  }

  public openMysteryAppraisal(): void {
    this.openModal('mystery_appraisal');
  }

  public openSunbeamIsle(): void {
    this.openModal('sunbeam_isle');
  }

  public openHeartEvent(villagerId: string, milestone: number, replayOnly = false): void {
    this.activeHeartEvent = { villagerId, milestone };
    this.activeHeartReplay = replayOnly;
    this.openModal('heart_event');
  }

  public openFestivalModal(festival: FestivalDef): void {
    this.activeFestival = festival;
    this.openModal('festival');
  }

  public openShippingBin(): void {
    this.openModal('shipping_bin');
  }

  public openBedConfirm(): void {
    this.openModal('bed_confirm');
  }

  private getLifeSimHost(): LifeSimModalHost & { openSkillPerk: () => void } {
    return {
      state: this.state,
      pushToast: (msg) => this.pushToast(msg),
      closeModal: () => this.closeModal(),
      rerender: () => this.renderModal(),
      onRewardEarned: (k, amt, sx, sy) => this.cb.onRewardEarned(k, amt, sx, sy),
      createStationShell: (t, p, w) => this.createStationShell(t, p, w),
      hasCreekMasterBuff: () => Boolean(this.cb.hasCreekMasterBuff?.()),
      openSkillPerk: () => this.openSkillPerkModal()
    };
  }

  public closeModal(): void {
    if (this.activeModal === 'welcome' && performance.now() < this.welcomeGuardUntil) {
      return;
    }
    this.hideTooltip();
    this.renamingDogId = null;
    this.confirmResetActive = false;
    this.confirmMatchVillagerId = null;
    this.villagerCustomReaction = null;
    if (this.unsubMapReady) {
      this.unsubMapReady();
      this.unsubMapReady = null;
    }
    if (this.activeModal === 'welcome') {
      this.state.save.tutorialSeen = true;
      this.state.persist();
    }
    this.activeModal = null;
    this.activeDogId = null;
    this.activeVillagerId = null;
    this.activeClueTopic = null;
    this.activeSignpostId = null;
    this.activeHeartEvent = null;
    this.activeHeartReplay = false;
    this.renderHUD();
    this.renderModal();
  }

  public openClueBoard(topic: ClueBoardTopic): void {
    cozyAudio.playClick();
    this.activeClueTopic = topic;
    this.activeModal = 'clue_board';
    this.promptSlotEl.innerHTML = '';
    this.renderHUD();
    this.renderModal();
  }

  public openWindmillGears(): void {
    cozyAudio.playGearClick();
    this.activeModal = 'windmill_gears';
    this.promptSlotEl.innerHTML = '';
    this.renderHUD();
    this.renderModal();
  }

  public openWatermillSluice(): void {
    cozyAudio.playValveTurn();
    this.activeModal = 'watermill_sluice';
    this.promptSlotEl.innerHTML = '';
    this.renderHUD();
    this.renderModal();
  }

  public openStrayRitual(dogId: string): void {
    const def = DOG_DEFS.find((d) => d.id === dogId);
    const st = this.state.save.dogs[dogId];
    if (!def || !st) return;
    cozyAudio.playBark(def.barkPitch);
    this.activeDogId = dogId;
    this.activeModal = 'ritual';
    this.ritualNameDraft = st.name;
    this.ritualFeedback = st.brushedClean ? 'Offer a treat or pack greeting.' : 'Gently brush the tangled brambles.';
    this.promptSlotEl.innerHTML = '';
    this.renderModal();
  }

  public openVillagerDialogue(villagerId: string): void {
    const st = this.state.save.villagers[villagerId];
    if (!st) return;
    if (this.state.recordVillagerDailyChat(villagerId)) {
      this.state.save.warmth += 4;
      this.state.persist();
    }
    cozyAudio.playClick();
    this.activeVillagerId = villagerId;
    this.villagerDialogueIdx = Math.floor(Math.random() * 2);
    this.villagerMood = this.bonfireActive || st.matchedDogId ? 'happy' : 'neutral';
    this.activeModal = 'villager';
    this.promptSlotEl.innerHTML = '';
    this.renderModal();
  }

  public setPostcardMode(enabled: boolean): void {
    this.postcardMode = enabled;
    if (enabled) this.activeModal = null;
    this.promptSlotEl.innerHTML = '';
    this.renderHUD();
    this.renderModal();
  }

  private phaseIconName(phase: TimePhase): string {
    if (phase === 'twilight') return 'icon_moon';
    return 'icon_sun';
  }

  private renderToasts(): void {
    this.toastLayerEl.innerHTML = '';
    for (const t of this.toasts) {
      const div = document.createElement('div');
      div.className = 'cozy-panel toast-item';
      div.textContent = t.text;
      this.toastLayerEl.appendChild(div);
    }
  }

  public renderHUD(): void {
    this.hudOverlayEl.innerHTML = '';
    this.clockTextEl = null;
    this.clockIconEl = null;
    this.zoneTextEl = null;
    this.pepPillEl = null;

    if (this.postcardMode) {
      const m = inputManager.mode;
      const rescuedCount = this.state.getRescuedDogs().length;
      const frame = document.createElement('div');
      frame.className = 'postcard-frame';
      const cap = document.createElement('div');
      cap.className = 'postcard-caption';
      cap.innerHTML = `
        <span>Cloverbrook · Day ${this.state.save.day} · Pack of ${rescuedCount}</span>
        <button class="cozy-btn sage" id="btn-say-cheese">🐾 Say Cheese!</button>
        <button class="cozy-btn primary" id="btn-save-postcard">${glyphHTML('interact', m)} Save</button>
        <button class="cozy-btn" id="btn-exit-postcard">${glyphHTML('cancel', m)} Close</button>
      `;
      cap.querySelector('#btn-say-cheese')?.addEventListener('click', () => this.cb.onPostcardPose());
      cap.querySelector('#btn-save-postcard')?.addEventListener('click', () => this.cb.onCapturePostcard());
      cap.querySelector('#btn-exit-postcard')?.addEventListener('click', () => this.cb.onTogglePostcard());
      this.hudOverlayEl.append(frame, cap);
      if (inputManager.isGamepadMode()) {
        (cap.querySelector('#btn-save-postcard') as HTMLButtonElement | null)?.focus();
      }
      return;
    }

    const mode = inputManager.mode;
    const season = this.state.getSeason();
    const sMeta = SEASON_META[season];

    const { current, next } = getTownRank(this.state.save.renown);
    const rankPct = next
      ? Math.min(100, Math.round(((this.state.save.renown - current.minRenown) / (next.minRenown - current.minRenown)) * 100))
      : 100;
    const rescuedDogs = this.state.getRescuedDogs();
    const rescuedCount = rescuedDogs.length;
    const avgJoyPct =
      rescuedCount > 0
        ? Math.round(
            (rescuedDogs.reduce((acc, d) => acc + (this.state.save.dogs[d.id]?.hearts ?? 0), 0) / (rescuedCount * 5)) *
              100
          )
        : 40;
    const pack = this.state.getWalkingPack();
    const hasTracker = Boolean(this.state.hasTalentInPack('tracker'));
    const activeBld = this.cb.getActiveBuilding();
    const pendingClaim =
      TOWN_REQUESTS.some((r) => !this.state.save.completedRequests.includes(r.id) && r.check(this.state.save)) ||
      this.state.save.pendingSkillChoices.length > 0;
    const selTreatId = this.state.getSelectedTreat();
    const selTreatDef = TREAT_RECIPES.find((t) => t.id === selTreatId) ?? TREAT_RECIPES[0];
    const selTreatQty = this.state.save.treats[selTreatDef.id] ?? 0;

    // Optional compact indoor badge top-left when inside a building
    if (activeBld) {
      const indoorBanner = document.createElement('div');
      indoorBanner.className = 'cozy-panel sd-indoor-banner hud-interactive';
      indoorBanner.innerHTML = `
        <button class="cozy-btn primary" id="btn-exit-building" title="Step Outside">🚪 Step Outside</button>
      `;
      indoorBanner.querySelector('#btn-exit-building')?.addEventListener('click', () => this.cb.onExitBuilding());
      this.hudOverlayEl.appendChild(indoorBanner);
    }

    // 1) PERSISTENT COMPACT STARDEW CORNER CLOCK & LEDGER WIDGET (Clean, Zero Debug Clutter!)
    const clockIconName =
      this.state.save.weather === 'rain'
        ? 'icon_rain'
        : this.state.save.weather === 'snow'
          ? 'sd_season_winter'
          : this.phaseIconName(this.state.getTimePhase());
    const luckTier = getLuckTier(this.state.save.dailyLuck ?? 1.0);
    const festBanner = getFestivalBannerForHud(this.state.save);
    const clockWidget = document.createElement('div');
    clockWidget.className = 'cozy-panel sd-clock-widget hud-interactive';
    clockWidget.innerHTML = `
      <div class="sd-clock-top">
        <span class="sd-season-pill" style="cursor:default;" data-tt-title="${sMeta.label} Year ${this.state.save.year ?? 1}" data-tt-body="${escapeAttr(sMeta.desc)}">
          ${pxIcon(sMeta.iconImg, 20)} ${sMeta.label}
        </span>
        <span class="sd-day-text" data-tt-title="${luckTier.icon} ${luckTier.label}" data-tt-body="${escapeAttr(luckTier.desc)}">Day ${this.state.save.day} ${luckTier.icon}</span>
      </div>
      <div class="sd-clock-mid">
        <div class="sd-time-readout">
          <div class="sd-time-val">
            <img class="ui-px-icon" id="hud-clock-icon" src="./assets/ui/${clockIconName}.webp" style="width:22px;height:22px;" alt="" />
            <span id="hud-clock-text">${this.state.formatClock()}</span>
          </div>
          <div class="sd-zone-val" id="hud-zone-text">${this.currentBuildingLabel ?? ZONE_LABELS[this.currentZone]}</div>
        </div>
      </div>
      <div class="sd-ledger-strip">
        <span class="sd-ledger-cell" id="hud-warmth-cell" data-tt-title="Warmth Bells (✨)" data-tt-body="Cozy valley currency — spend at Toby’s Workshop or Valley Projects!">${pxIcon('icon_sparkle', 20)} ${this.state.save.warmth}</span>
        <span class="sd-ledger-cell" id="hud-rank-cell" data-tt-title="Town Rank ${current.rank}" data-tt-badge="${escapeAttr(current.title)}" data-tt-body="${escapeAttr(current.perk)}">${pxIcon('icon_star', 20)} R${current.rank}</span>
        <span class="sd-ledger-cell" id="hud-pack-cell" data-tt-title="Rescued Pack" data-tt-body="${rescuedCount} of ${DOG_DEFS.length} strays rescued.">${pxIcon('icon_paw', 20)} ${rescuedCount}/${DOG_DEFS.length}</span>
      </div>
      ${festBanner ? `<div class="sd-festival-pill">${festBanner}</div>` : ''}
      ${this.state.save.pep <= 0 || this.state.save.drowsyMorning ? `<div class="sd-festival-pill" style="background:#f9d7ba;">😴 ${this.state.save.pep <= 0 ? 'Sleepy Paws · Share Treat/Tea' : 'Drowsy Morning · Sip Tea'}</div>` : ''}
      <div class="sd-pep-pill" id="hud-pep-pill" style="display:${this.activePepText ? 'flex' : 'none'};">${this.activePepText ?? ''}</div>
      <div class="sd-quick-row">
        ${
          !activeBld && this.bonfireActive
            ? `<button class="cozy-btn rose" id="btn-end-bonfire">🔥 End Bonfire</button>`
            : `<button class="cozy-btn" id="btn-open-options" data-tt-title="Binder & Options" data-tt-body="Audio, HUD size, controller prompts, photo sandbox & save.">⚙ Options</button>`
        }
        <button class="cozy-btn icon-only" id="btn-postcard" style="flex:0;" data-tt-title="Postcard Mode" data-tt-body="Frame and save a cozy photo (${glyphText('postcard', mode)}).">${glyphHTML('postcard', mode)} ${pxIcon('icon_camera', 18)}</button>
        <button class="cozy-btn icon-only" id="btn-mute" style="flex:0;" data-tt-title="Audio" data-tt-body="Toggle cozy soundtrack & SFX.">${cozyAudio.isMuted() ? '🔇' : '🔊'}</button>
      </div>
    `;
    this.clockTextEl = clockWidget.querySelector('#hud-clock-text');
    this.clockIconEl = clockWidget.querySelector('#hud-clock-icon');
    this.zoneTextEl = clockWidget.querySelector('#hud-zone-text');
    this.pepPillEl = clockWidget.querySelector('#hud-pep-pill');
    clockWidget.querySelector('#btn-end-bonfire')?.addEventListener('click', () => this.cb.onEndBonfire());
    clockWidget.querySelector('#btn-open-options')?.addEventListener('click', () => this.openModal('options'));
    clockWidget.querySelector('#btn-postcard')?.addEventListener('click', () => this.cb.onTogglePostcard());
    clockWidget.querySelector('#btn-mute')?.addEventListener('click', () => {
      cozyAudio.unlock();
      cozyAudio.toggleMute();
      this.renderHUD();
    });

    // 2) COMPACT STARDEW WOODEN BOTTOM HOTBAR (Walking Pack + Pack Actions + Strictly Pocket Tabs!)
    const hotbarWrap = document.createElement('div');
    hotbarWrap.className = 'sd-hotbar-wrap hud-interactive';
    const hotbar = document.createElement('div');
    hotbar.className = `cozy-panel sd-hotbar${pack.length >= 4 ? ' compact' : ''}`;

    for (const def of pack) {
      const st = this.state.save.dogs[def.id];
      const slot = document.createElement('button');
      slot.className = 'sd-hotbar-slot sd-dog-slot';
      slot.dataset.ttTitle = st.name;
      slot.dataset.ttBadge = `${st.hearts}/5 ♥`;
      slot.dataset.ttBody = `${def.talentLabel} · Click to pet!`;
      slot.innerHTML = `
        <span class="sd-dog-name-tag">${st.name}</span>
        <img class="sd-dog-avatar" src="./assets/sprites/${def.spriteId}.webp" alt="${st.name}" />
        <span class="sd-dog-hearts">${pxHearts(st.hearts, 11)}</span>
      `;
      slot.addEventListener('mouseenter', () => cozyAudio.playHoverTick());
      slot.addEventListener('click', () => this.cb.onPetDog(def.id));
      hotbar.appendChild(slot);
    }

    const div1 = document.createElement('div');
    div1.className = 'sd-hotbar-divider';
    hotbar.appendChild(div1);

    const actionSlots: {
      id: string;
      glyph: Parameters<typeof glyphHTML>[0];
      iconHtml: string;
      label: string;
      badge?: string;
      ttTitle: string;
      ttBody: string;
      cls?: string;
      onClick: () => void;
    }[] = [
      {
        id: 'btn-pet-pack',
        glyph: 'pet',
        iconHtml: pxIcon('icon_heart', 26),
        label: 'Pet',
        ttTitle: 'Pet Nearby Dog',
        ttBody: 'Pet your nearest rescued dog (+1 ♥ daily; pet every walking dog for Pack Harmony!).',
        onClick: () => this.cb.onPetNearestPack()
      },
      {
        id: 'btn-toss-treat',
        glyph: 'treat',
        iconHtml: selTreatDef.iconImg ? pxIcon(selTreatDef.iconImg, 26) : `<span style="font-size:22px;">${selTreatDef.icon}</span>`,
        label: 'Treat',
        badge: String(selTreatQty),
        ttTitle: `Toss ${selTreatDef.name}`,
        ttBody: `${selTreatDef.buffLabel}: ${selTreatDef.buffDesc}. Switch active treat in Satchel.`,
        cls: selTreatQty > 0 ? '' : 'locked',
        onClick: () => this.cb.onTossTreat()
      },
      {
        id: 'btn-fetch',
        glyph: 'fetch',
        iconHtml: spritePxIcon('prop_fetch_ball', 28),
        label: 'Fetch',
        ttTitle: 'Throw Fetch Ball',
        ttBody: 'Toss up to 1 ball per walking dog — chain catches & Pack Relays for bonus Warmth!',
        onClick: () => this.cb.onThrowFetch()
      },
      {
        id: 'btn-whistle',
        glyph: 'whistle',
        iconHtml: pxIcon('icon_whistle', 26),
        label: 'Call',
        ttTitle: 'Whistle Pack',
        ttBody: 'Call all walking dogs right to your side (helps herd orchard ducks!).',
        onClick: () => this.cb.onWhistle()
      },
      {
        id: 'btn-stay',
        glyph: 'packWait',
        iconHtml: pxIcon('icon_paw', 26),
        label: this.packWaitMode ? 'Stay' : 'Follow',
        ttTitle: this.packWaitMode ? 'Pack Waiting Here' : 'Pack Following You',
        ttBody: 'Toggle Follow / Stay — park your pack on heavy counterweight slabs!',
        cls: this.packWaitMode ? 'active-slot' : '',
        onClick: () => this.cb.onTogglePackWait()
      }
    ];
    if (hasTracker) {
      actionSlots.push({
        id: 'btn-scent',
        glyph: 'sniff',
        iconHtml: pxIcon('icon_sparkle', 26),
        label: 'Sniff',
        ttTitle: 'Tracker Scent Ribbon',
        ttBody: 'Follow a glowing golden scent trail to the nearest stray, relic, or daily treasure!',
        cls: 'active-slot',
        onClick: () => this.cb.onScentTrack()
      });
    }

    for (const act of actionSlots) {
      const btn = document.createElement('button');
      btn.id = act.id;
      btn.className = `sd-hotbar-slot ${act.cls ?? ''}`;
      btn.dataset.ttTitle = act.ttTitle;
      btn.dataset.ttBody = act.ttBody;
      btn.innerHTML = `<span class="sd-slot-key">${glyphHTML(act.glyph, mode)}</span>${act.badge !== undefined ? `<span class="sd-slot-count">${act.badge}</span>` : ''}${act.iconHtml}<span class="sd-slot-label">${act.label}</span>`;
      btn.addEventListener('mouseenter', () => cozyAudio.playHoverTick());
      btn.addEventListener('click', act.onClick);
      hotbar.appendChild(btn);
    }

    const div2 = document.createElement('div');
    div2.className = 'sd-hotbar-divider';
    hotbar.appendChild(div2);

    const menuSlots: {
      id: string;
      glyph: Parameters<typeof glyphHTML>[0];
      icon: string;
      label: string;
      modal: ModalKind;
      ttTitle: string;
      ttBody: string;
      alert?: boolean;
    }[] = [
      { id: 'btn-almanac', glyph: 'almanac', icon: 'sd_tab_pack', label: 'Pack', modal: 'almanac', ttTitle: 'Pack Binder', ttBody: 'Manage your walking pack, hearts & stray clues.' },
      { id: 'btn-map', glyph: 'map', icon: 'icon_map', label: 'Map', modal: 'map', ttTitle: 'Pocket Valley Map', ttBody: 'View biomes & strays (use physical Signposts to fast-travel!).' },
      {
        id: 'btn-board',
        glyph: 'board',
        icon: 'sd_tab_collections',
        label: pendingClaim ? 'Journal!' : 'Journal',
        modal: 'board',
        ttTitle: 'Keepsake & Request Journal',
        ttBody: pendingClaim ? 'Request ready! Visit Cloverbrook Notice Board to claim!' : 'Track donated keepsakes, Town Ranks & Requests.',
        alert: pendingClaim
      }
    ];

    for (const ms of menuSlots) {
      const btn = document.createElement('button');
      btn.id = ms.id;
      btn.className = `sd-hotbar-slot ${ms.alert ? 'alert-slot' : ''}`;
      btn.dataset.ttTitle = ms.ttTitle;
      btn.dataset.ttBody = ms.ttBody;
      btn.innerHTML = `<span class="sd-slot-key">${glyphHTML(ms.glyph, mode)}</span>${pxIcon(ms.icon, 28)}<span class="sd-slot-label">${ms.label}</span>`;
      btn.addEventListener('mouseenter', () => cozyAudio.playHoverTick());
      btn.addEventListener('click', () => this.openModal(ms.modal));
      hotbar.appendChild(btn);
    }

    hotbarWrap.appendChild(hotbar);

    // 3) ICONIC STARDEW BOTTOM-RIGHT TRIPLE VERTICAL METERS (Energy ⚡, Bond ♥ & Town Rank ★)
    const pepPct = Math.round((this.state.save.pep / Math.max(1, this.state.save.maxPep)) * 100);
    const metersDock = document.createElement('div');
    metersDock.className = 'sd-meters-dock hud-interactive';
    metersDock.innerHTML = `
      <div class="cozy-panel sd-vmeter-box">
        <div class="sd-vmeter-col" data-tt-title="⚡ Energy" data-tt-badge="${Math.round(this.state.save.pep)}/${this.state.save.maxPep}" data-tt-body="Spent on digging, skimming & expeditions. Restore with treats, bench naps or Hearth Tea!">
          <div class="sd-vmeter-track"><div class="sd-vmeter-fill pep ${pepPct <= 25 ? 'low' : ''}" style="height:${Math.max(6, pepPct)}%"></div></div>
          <span class="sd-vmeter-cap" style="color:#1b6d85;">⚡${Math.round(this.state.save.pep)}</span>
        </div>
        <div class="sd-vmeter-col" data-tt-title="♥ Pack Bond" data-tt-badge="${avgJoyPct}%" data-tt-body="Average friendship hearts across your rescued pack.">
          <div class="sd-vmeter-track"><div class="sd-vmeter-fill joy" style="height:${Math.max(10, avgJoyPct)}%"></div></div>
          <span class="sd-vmeter-cap" style="color:#367a22;">♥</span>
        </div>
        <div class="sd-vmeter-col" data-tt-title="★ Town Rank ${current.rank}" data-tt-badge="${rankPct}%" data-tt-body="${escapeAttr(next ? `Next: Rank ${next.rank} (${next.title})` : 'Max Rank · Valley Heart!')}">
          <div class="sd-vmeter-track"><div class="sd-vmeter-fill rank" style="height:${Math.max(10, rankPct)}%"></div></div>
          <span class="sd-vmeter-cap" style="color:#b8581c;">★</span>
        </div>
      </div>
    `;

    this.hudOverlayEl.append(clockWidget, hotbarWrap, metersDock);
  }

  public renderModal(): void {
    // Snapshot focus & scroll position so rerendering interactive modals NEVER teleports couch focus or scroll!
    const prevActive = document.activeElement as HTMLElement | null;
    const prevFocusKey =
      prevActive && this.modalLayerEl.contains(prevActive)
        ? prevActive.dataset.focusKey || (prevActive.id ? `#${prevActive.id}` : null)
        : null;
    const prevBody = this.modalLayerEl.querySelector<HTMLElement>('.modal-body');
    const prevScrollTop = prevBody ? prevBody.scrollTop : 0;

    this.hideTooltip();
    this.modalLayerEl.innerHTML = '';
    this.hudOverlayEl.classList.toggle('hud-hidden-by-modal', this.activeModal !== null);
    if (!this.activeModal) return;

    if (this.activeModal === 'welcome') this.renderWelcomeModal();
    else if (this.activeModal === 'almanac') this.renderAlmanacModal();
    else if (this.activeModal === 'satchel') this.renderSatchelModal();
    else if (this.activeModal === 'social') this.renderSocialModal();
    else if (this.activeModal === 'board') this.renderJournalModal();
    else if (this.activeModal === 'map') this.renderMapModal(false);
    else if (this.activeModal === 'options') this.renderOptionsModal();
    else if (this.activeModal === 'oven_station') this.renderOvenStationModal();
    else if (this.activeModal === 'yard_station') this.renderYardStationModal();
    else if (this.activeModal === 'notice_board_station') this.renderNoticeBoardStationModal();
    else if (this.activeModal === 'signpost_map') this.renderMapModal(true);
    else if (this.activeModal === 'ritual' && this.activeDogId) this.renderStrayRitualModal(this.activeDogId);
    else if (this.activeModal === 'villager' && this.activeVillagerId) this.renderVillagerDialogue(this.activeVillagerId);
    else if (this.activeModal === 'windmill_gears') this.renderWindmillGearsModal();
    else if (this.activeModal === 'watermill_sluice') this.renderWatermillSluiceModal();
    else if (this.activeModal === 'clue_board' && this.activeClueTopic) this.renderClueBoardModal(this.activeClueTopic);
    else if (this.activeModal === 'morning_bulletin') renderMorningBulletinModal(this.getLifeSimHost());
    else if (this.activeModal === 'yard_grid') renderYardGridModal(this.getLifeSimHost());
    else if (this.activeModal === 'processing_station') renderProcessingStationModal(this.getLifeSimHost(), this.activeStationTile.col, this.activeStationTile.row);
    else if (this.activeModal === 'restoration_hall') renderRestorationHallModal(this.getLifeSimHost());
    else if (this.activeModal === 'skill_perk') renderSkillPerkModal(this.getLifeSimHost());
    else if (this.activeModal === 'expedition') renderExpeditionModal(this.getLifeSimHost());
    else if (this.activeModal === 'creek_skimming') renderCreekSkimmingModal(this.getLifeSimHost(), this.activeSkimmingZone);
    else if (this.activeModal === 'mystery_appraisal') renderMysteryAppraisalModal(this.getLifeSimHost());
    else if (this.activeModal === 'sunbeam_isle') renderSunbeamIsleModal(this.getLifeSimHost());
    else if (this.activeModal === 'heart_event' && this.activeHeartEvent)
      renderHeartEventModal(
        this.getLifeSimHost(),
        this.activeHeartEvent.villagerId,
        this.activeHeartEvent.milestone,
        this.activeHeartReplay
      );
    else if (this.activeModal === 'festival' && this.activeFestival) renderFestivalModal(this.getLifeSimHost(), this.activeFestival);
    else if (this.activeModal === 'shipping_bin') renderShippingBinModal(this.getLifeSimHost());
    else if (this.activeModal === 'bed_confirm') this.renderBedConfirmModal();

    const newBody = this.modalLayerEl.querySelector<HTMLElement>('.modal-body');
    if (newBody && prevScrollTop > 0) newBody.scrollTop = prevScrollTop;

    let restored: HTMLElement | null = null;
    if (prevFocusKey) {
      const candidate = prevFocusKey.startsWith('#')
        ? this.modalLayerEl.querySelector<HTMLElement>(prevFocusKey)
        : this.modalLayerEl.querySelector<HTMLElement>(`[data-focus-key="${prevFocusKey}"]`);
      if (candidate && !(candidate as HTMLButtonElement).disabled) {
        restored = candidate;
      }
    }
    if (restored) {
      restored.focus();
    } else if (inputManager.isGamepadMode()) {
      const targetBtn =
        this.modalLayerEl.querySelector<HTMLElement>('.modal-body .cozy-btn.primary:not(:disabled):not(#btn-reset-save)') ??
        this.modalLayerEl.querySelector<HTMLElement>('.modal-body button:not(:disabled):not(#btn-reset-save)') ??
        this.modalLayerEl.querySelector<HTMLElement>('.modal-body [tabindex="0"]') ??
        this.modalLayerEl.querySelector<HTMLElement>('.dialogue-actions button:not(:disabled)') ??
        this.modalLayerEl.querySelector<HTMLElement>('button:not(:disabled):not(.binder-tab):not(#btn-close-modal):not(#btn-reset-save)') ??
        this.modalLayerEl.querySelector<HTMLElement>('#btn-close-modal');
      targetBtn?.focus();
    }
  }

  private renderBedConfirmModal(): void {
    const save = this.state.save;
    const readyCount = Object.values(save.yardTiles).filter(
      (t) => t.objectKind === 'machine' && t.job && t.job.remainingMinutes <= 0
    ).length;
    const { body } = this.createStationShell(
      `🛏️ Tuck In for the Night?`,
      `${SEASON_META[this.state.getSeason()].label} Day ${save.day} · ${this.state.formatClock()}`,
      '520px'
    );
    body.innerHTML = `
      <div class="polaroid-card" style="gap:8px;text-align:center;">
        <div style="font-size:15.5px;">Rest peacefully in Sanctuary Bed until <strong>6:00 AM tomorrow</strong>?</div>
        <div style="font-size:13.5px;color:var(--ink-secondary);">
          • Restores full ⚡ Energy (${save.maxPep}/${save.maxPep}) & refreshes daily forage/treasures<br/>
          • Tomorrow’s Weather: <strong>${save.tomorrowWeather === 'rain' ? '🌧️ Gentle Rain' : save.tomorrowWeather === 'snow' ? '❄️ Soft Snowfall' : '☀️ Clear & Sunny'}</strong>
          ${readyCount > 0 ? `<br/>• Reminder: ${readyCount} artisan batch${readyCount > 1 ? 'es are' : ' is'} waiting outside!` : ''}
        </div>
        <div style="display:flex;gap:10px;justify-content:center;margin-top:6px;">
          <button class="cozy-btn primary" id="btn-confirm-sleep">🛏️ Sleep Until Morning</button>
          <button class="cozy-btn" id="btn-cancel-sleep">Stay Awake</button>
        </div>
      </div>
    `;
    body.querySelector('#btn-confirm-sleep')?.addEventListener('click', () => {
      this.closeModal();
      this.cb.onConfirmSleep?.();
    });
    body.querySelector('#btn-cancel-sleep')?.addEventListener('click', () => this.closeModal());
  }

  private createStationShell(
    titleHtml: string,
    pillHtml: string,
    maxWidth = '820px'
  ): { bg: HTMLDivElement; card: HTMLDivElement; body: HTMLDivElement } {
    const bg = this.createBackdrop();
    const card = document.createElement('div');
    card.className = 'modal-card';
    card.style.maxWidth = maxWidth;
    const footerHint =
      inputManager.isGamepadMode() && this.activeModal !== 'yard_grid'
        ? `<div class="puzzle-ctrl-hint" style="margin:0 16px 12px;">${glyphHTML('move', inputManager.mode)} Navigate · ${glyphHTML('interact', inputManager.mode)} Confirm · ${glyphHTML('cancel', inputManager.mode)} Close</div>`
        : '';
    card.innerHTML = `
      <div class="modal-header">
        <h2 class="pixel-title">${titleHtml} <span class="pause-pill">${pillHtml}</span></h2>
        <button class="cozy-btn ghost" id="btn-close-modal">${inputManager.isGamepadMode() ? glyphHTML('cancel', inputManager.mode) : '✕'}</button>
      </div>
      <div class="modal-body" id="station-body"></div>
      ${footerHint}
    `;
    card.querySelector('#btn-close-modal')?.addEventListener('click', () => this.closeModal());
    bg.appendChild(card);
    this.modalLayerEl.appendChild(bg);
    return { bg, card, body: card.querySelector('#station-body') as HTMLDivElement };
  }

  /**
   * Classic Stardew Valley centralized wooden binder with protruding folder-style top icon tabs!
   */
  private createBinderShell(
    activeTab: BinderTabId,
    titleHtml: string,
    pillHtml: string
  ): { bg: HTMLDivElement; card: HTMLDivElement; body: HTMLDivElement } {
    const bg = this.createBackdrop();
    const shell = document.createElement('div');
    shell.className = 'binder-shell';

    const tabsBar = document.createElement('div');
    tabsBar.className = 'binder-tabs';

    if (inputManager.isGamepadMode()) {
      const lb = document.createElement('span');
      lb.className = 'binder-tab-nav-hint';
      lb.innerHTML = glyphHTML('tabPrev', inputManager.mode);
      tabsBar.appendChild(lb);
    }

    for (const tab of BINDER_TABS) {
      const btn = document.createElement('button');
      btn.className = `binder-tab ${tab.id === activeTab ? 'active' : ''}`;
      btn.id = `binder-tab-${tab.id}`;
      btn.innerHTML = `${pxIcon(tab.icon, 18)} <span>${tab.label}</span>`;
      btn.addEventListener('mouseenter', () => cozyAudio.playHoverTick());
      btn.addEventListener('click', () => {
        if (this.activeModal === tab.id) return;
        cozyAudio.playTabFlip();
        this.activeModal = tab.id;
        this.renderModal();
      });
      tabsBar.appendChild(btn);
    }

    if (inputManager.isGamepadMode()) {
      const rb = document.createElement('span');
      rb.className = 'binder-tab-nav-hint';
      rb.innerHTML = glyphHTML('tabNext', inputManager.mode);
      tabsBar.appendChild(rb);
    }

    const card = document.createElement('div');
    card.className = 'modal-card';
    card.innerHTML = `
      <div class="modal-header">
        <h2 class="pixel-title">${titleHtml} <span class="pause-pill">${pillHtml}</span></h2>
        <button class="cozy-btn ghost" id="btn-close-modal">${inputManager.isGamepadMode() ? glyphHTML('cancel', inputManager.mode) : '✕'}</button>
      </div>
      <div class="modal-body" id="binder-body"></div>
    `;
    card.querySelector('#btn-close-modal')?.addEventListener('click', () => this.closeModal());

    shell.append(tabsBar, card);
    bg.appendChild(shell);
    this.modalLayerEl.appendChild(bg);

    return { bg, card, body: card.querySelector('#binder-body') as HTMLDivElement };
  }

  private createBackdrop(closeOnBg = true): HTMLDivElement {
    const bg = document.createElement('div');
    bg.className = 'modal-backdrop';
    if (closeOnBg) {
      bg.addEventListener('click', (e) => {
        if (e.target === bg) this.closeModal();
      });
    }
    return bg;
  }

  private renderWelcomeModal(): void {
    const m = inputManager.mode;
    const bg = this.createBackdrop(false);
    const card = document.createElement('div');
    card.className = 'modal-card';
    card.style.maxWidth = '510px';
    card.innerHTML = `
      <div class="modal-body welcome-banner">
        <div style="display:flex;justify-content:center;align-items:flex-end;gap:14px;margin-bottom:10px;">
          <img src="./assets/sprites/dog_bramble.webp" style="width:66px;height:66px;object-fit:contain;image-rendering:pixelated;" />
          <img src="./assets/sprites/player_front.webp" style="width:74px;height:86px;object-fit:contain;image-rendering:pixelated;" />
          <img src="./assets/sprites/dog_maple.webp" style="width:66px;height:66px;object-fit:contain;image-rendering:pixelated;" />
        </div>
        <h1 class="pixel-title">CLOVERBROOK PACK</h1>
        <p style="margin:0 0 14px;font-size:14.5px;color:var(--ink-secondary);">
          Say hello to Bramble, explore 7 cozy biomes, solve gentle puzzles, and grow your pack!
        </p>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:14px;font-size:13px;">
          <div class="tag-pill" style="padding:8px;display:flex;align-items:center;justify-content:center;gap:6px;">${glyphHTML('move', m)} Walk &nbsp; ${glyphHTML('interact', m)} Interact</div>
          <div class="tag-pill" style="padding:8px;display:flex;align-items:center;justify-content:center;gap:6px;">${glyphHTML('pet', m)} Pet &nbsp; ${glyphHTML('treat', m)} Treat</div>
          <div class="tag-pill" style="padding:8px;display:flex;align-items:center;justify-content:center;gap:6px;">${glyphHTML('fetch', m)} Fetch &nbsp; ${glyphHTML('whistle', m)} Call</div>
          <div class="tag-pill" style="padding:8px;display:flex;align-items:center;justify-content:center;gap:6px;">${glyphHTML('almanac', m)} Pack &nbsp; ${glyphHTML('map', m)} Map</div>
        </div>
        <label style="display:inline-flex;align-items:center;justify-content:center;gap:8px;margin-bottom:14px;padding:6px 12px;border-radius:4px;background:rgba(255,248,224,0.65);border:2px solid rgba(114,62,26,0.28);font-size:13.5px;font-weight:700;cursor:pointer;">
          <input type="checkbox" id="chk-welcome-starlight-eve" />
          <span>❄️ Start on Starlight Eve (Winter Day 24)</span>
        </label>
        <div>
          <button class="cozy-btn primary" id="btn-start-game" style="font-size:15px;padding:10px 28px;">${glyphHTML('interact', m)} Play</button>
        </div>
      </div>
    `;
    card.querySelector('#btn-start-game')?.addEventListener('click', () => {
      cozyAudio.unlock();
      const startStarlight = Boolean(
        (card.querySelector('#chk-welcome-starlight-eve') as HTMLInputElement | null)?.checked
      );
      if (startStarlight) {
        this.state.resetSave({ startOnStarlightEve: true });
        this.state.save.tutorialSeen = true;
        this.state.persist();
      }
      cozyAudio.playPorchBell();
      this.closeModal();
    });
    bg.appendChild(card);
    this.modalLayerEl.appendChild(bg);
  }

  private renderMapModal(travelEnabled: boolean): void {
    const season = this.state.getSeason();
    const sMeta = SEASON_META[season];
    const fromSp = this.activeSignpostId ? SIGNPOSTS.find((s) => s.id === this.activeSignpostId) : null;
    const { body } = travelEnabled
      ? this.createStationShell(
          `🪧 Travel Signpost${fromSp ? ` · ${fromSp.label}` : ''}`,
          `${pxIcon(sMeta.iconImg, 14)} Choose Destination`,
          '880px'
        )
      : this.createBinderShell(
          'map',
          `${pxIcon('icon_map', 20)} Pocket Valley Map`,
          `${pxIcon(sMeta.iconImg, 14)} ${sMeta.label} · ⏸ Paused`
        );
    body.style.padding = '12px 16px 14px';
    body.style.gap = '10px';
    body.innerHTML = `
      <div class="valley-map-wrap">
        <div class="valley-map-stage">
          <canvas class="valley-map-canvas" id="valley-map-canvas" width="${MAP_TEX_W}" height="${MAP_TEX_H}"></canvas>
        </div>
        <div class="valley-map-footer">
          <div class="valley-map-legend">
            <span class="map-legend-item"><i style="background:#d45a47;"></i>You</span>
            <span class="map-legend-item"><i style="background:#e8a941;"></i>Stray</span>
            <span class="map-legend-item"><i style="background:#5c9462;"></i>Ready</span>
            <span class="map-legend-item"><i style="background:#5b82ad;"></i>Signpost</span>
          </div>
          <div class="valley-map-travel" id="map-travel-row"></div>
        </div>
      </div>
    `;

    const canvas = body.querySelector('#valley-map-canvas') as HTMLCanvasElement;
    const ctx = canvas.getContext('2d')!;
    const W = canvas.width;
    const H = canvas.height;
    const snapshot = this.cb.getWorldMapSnapshot();

    const mapPt = (wx: number, wz: number) => {
      const { u, v } = worldToMapNorm(wx, wz);
      return { x: u * W, y: v * H };
    };

    const playerSprite = this.playerSpriteImg;

    let hoveredSignpostId: string | null = null;

    const drawPillLabel = (text: string, cx: number, cy: number, fontSize = 13, bgFill = 'rgba(252, 245, 231, 0.88)', textFill = '#463022') => {
      ctx.save();
      ctx.font = `700 ${fontSize}px "Pixelify Sans", monospace`;
      const tw = ctx.measureText(text).width;
      const padX = 8;
      const ph = fontSize + 7;
      const pw = Math.round(tw + padX * 2);
      const x = Math.round(cx - pw * 0.5);
      const y = Math.round(cy - ph * 0.5);
      ctx.fillStyle = bgFill;
      ctx.fillRect(x + 2, y, pw - 4, ph);
      ctx.fillRect(x, y + 2, pw, ph - 4);
      ctx.fillStyle = textFill;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, cx, cy + 0.5);
      ctx.restore();
    };

    const redrawMap = () => {
      ctx.clearRect(0, 0, W, H);

      // 1. Real top-down orthographic 3D photograph of Cloverbrook Valley!
      ctx.drawImage(snapshot, 0, 0, W, H);

      // 2. Subtle warm parchment corner vignette
      const vig = ctx.createRadialGradient(W * 0.5, H * 0.5, W * 0.34, W * 0.5, H * 0.5, W * 0.65);
      vig.addColorStop(0, 'rgba(62, 42, 28, 0)');
      vig.addColorStop(1, 'rgba(58, 39, 25, 0.20)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, W, H);

      // 3. Soft biome region labels placed neatly clear of cottages & ponds
      const regionLabels: [string, number, number][] = [
        ['Sanctuary', -47, 17],
        ['Cloverbrook', 2, -29],
        ['Bramble Ridge', -76, -90],
        ['Orchard & Mill', -4, 84],
        ['Willow Creek', 58, -56],
        ['Pine Ruins', 102, -88],
        ['Starlight Lake', 103, 72],
        ['Cloverbrook Bay', 36, 111]
      ];
      for (const [label, wx, wz] of regionLabels) {
        const pt = mapPt(wx, wz);
        drawPillLabel(label, pt.x, pt.y, 15, 'rgba(252, 245, 231, 0.88)', '#463022');
      }

      // 4. Interactive Fast-Travel Signpost markers
      for (const sp of SIGNPOSTS) {
        const unlocked = this.state.save.discoveredSignposts.includes(sp.id);
        const pt = mapPt(sp.pos.x, sp.pos.z);
        const isHovered = hoveredSignpostId === sp.id && unlocked;

        if (isHovered) {
          ctx.fillStyle = 'rgba(255, 248, 224, 0.52)';
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 16, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = '#fff9eb';
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, isHovered ? 10.5 : 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = unlocked ? '#5b82ad' : '#a89a87';
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, isHovered ? 7.8 : 6.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fffdf8';
        ctx.font = 'bold 9px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(unlocked ? '★' : '·', pt.x, pt.y + 0.5);

        if (isHovered) {
          drawPillLabel(`Travel · ${sp.label}`, pt.x, pt.y - 22, 13.5, '#3f2a1e', '#fff9eb');
        }
      }

      // 5. Unrescued Stray Dog markers (exact world coordinates!)
      for (const d of DOG_DEFS) {
        if (this.state.save.dogs[d.id].rescued) continue;
        const pt = mapPt(d.strayPos.x, d.strayPos.z);
        const solved = this.state.isDogPuzzleSolved(d.id);

        ctx.fillStyle = '#fff9eb';
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 11.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = solved ? '#5c9462' : '#e49f3a';
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fffdf8';
        ctx.font = 'bold 10.5px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('🐾', pt.x, pt.y + 0.5);
        drawPillLabel(d.defaultName, pt.x, pt.y + 19, 13, 'rgba(255, 250, 238, 0.92)', '#4a3122');
      }

      // 6. Live Player In-Game Pixel Character Beacon (matches exact in-world sprite!)
      const p = this.cb.getPlayerPos();
      const pp = mapPt(p.x, p.z);
      ctx.fillStyle = 'rgba(212, 90, 71, 0.28)';
      ctx.beginPath();
      ctx.arc(pp.x, pp.y, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#d45a47';
      ctx.beginPath();
      ctx.arc(pp.x, pp.y, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff8e8';
      ctx.beginPath();
      ctx.arc(pp.x, pp.y, 13.2, 0, Math.PI * 2);
      ctx.fill();

      if (playerSprite.complete && playerSprite.naturalWidth > 0) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(pp.x, pp.y, 12.2, 0, Math.PI * 2);
        ctx.clip();
        ctx.imageSmoothingEnabled = false;
        // Crop cleanly around her charming pixel-art head & shoulders inside 80x92 player_front.png
        ctx.drawImage(playerSprite, 16, 2, 48, 48, pp.x - 13, pp.y - 12, 26, 26);
        ctx.restore();
      } else {
        ctx.fillStyle = '#d45a47';
        ctx.beginPath();
        ctx.arc(pp.x, pp.y, 6, 0, Math.PI * 2);
        ctx.fill();
      }

      // 7. Minimal Compass Rose (N) top-right
      const crx = W - 34;
      const cry = 34;
      ctx.fillStyle = 'rgba(252, 245, 231, 0.86)';
      ctx.beginPath();
      ctx.arc(crx, cry, 17, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#c85a45';
      ctx.beginPath();
      ctx.moveTo(crx, cry - 11);
      ctx.lineTo(crx + 4.8, cry + 1.5);
      ctx.lineTo(crx - 4.8, cry + 1.5);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#6c5749';
      ctx.font = '700 12px "Pixelify Sans", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('N', crx, cry + 9.5);
    };

    if (!playerSprite.complete) {
      playerSprite.addEventListener('load', redrawMap, { once: true });
    }
    if (this.unsubMapReady) this.unsubMapReady();
    this.unsubMapReady = this.cb.onWorldMapReady(() => {
      if (canvas.isConnected) redrawMap();
    });
    redrawMap();

    if (travelEnabled) {
      // Direct map-pin hover & click to fast-travel (exclusively at physical valley Signposts!)
      const findSignpostAtCanvas = (clientX: number, clientY: number) => {
        const rect = canvas.getBoundingClientRect();
        const mx = ((clientX - rect.left) / rect.width) * W;
        const my = ((clientY - rect.top) / rect.height) * H;
        for (const sp of SIGNPOSTS) {
          if (!this.state.save.discoveredSignposts.includes(sp.id)) continue;
          const pt = mapPt(sp.pos.x, sp.pos.z);
          if (Math.hypot(mx - pt.x, my - pt.y) <= 19) return sp;
        }
        return null;
      };

      canvas.addEventListener('pointermove', (e) => {
        const hit = findSignpostAtCanvas(e.clientX, e.clientY);
        const nextId = hit ? hit.id : null;
        canvas.style.cursor = hit ? 'pointer' : 'default';
        if (nextId !== hoveredSignpostId) {
          hoveredSignpostId = nextId;
          redrawMap();
        }
      });

      canvas.addEventListener('pointerdown', (e) => {
        const hit = findSignpostAtCanvas(e.clientX, e.clientY);
        if (hit) {
          this.cb.onFastTravel(hit.id);
          this.closeModal();
        }
      });

      const row = body.querySelector('#map-travel-row') as HTMLDivElement;
      for (const sp of SIGNPOSTS) {
        const unlocked = this.state.save.discoveredSignposts.includes(sp.id);
        const isCurrent = sp.id === this.activeSignpostId;
        const btn = document.createElement('button');
        btn.className = `cozy-btn ${isCurrent ? '' : unlocked ? 'primary' : ''}`;
        btn.disabled = !unlocked || isCurrent;
        btn.textContent = isCurrent ? `📍 ${sp.label} (Here)` : unlocked ? `🪧 ${sp.label}` : `🔒 ${sp.label}`;
        btn.addEventListener('click', () => {
          this.cb.onFastTravel(sp.id);
          this.closeModal();
        });
        row.appendChild(btn);
      }
      if (this.state.save.sunbeamIsle.purchasedShopIds.includes('isle_ferry_pass')) {
        const isleBtn = document.createElement('button');
        isleBtn.className = 'cozy-btn sage';
        isleBtn.textContent = '⛵ Sunbeam Isle (Express Ferry)';
        isleBtn.addEventListener('click', () => this.openSunbeamIsle());
        row.appendChild(isleBtn);
      }
    } else {
      // Pocket Map is strictly read-only — shows discovered signposts and points players to physical wooden Signposts!
      const row = body.querySelector('#map-travel-row') as HTMLDivElement;
      row.innerHTML = `
        <div class="sd-station-note" style="width:100%;" tabindex="0">
          <span>🪧 Visit any wooden <strong>Valley Signpost</strong> in the world to fast-travel (${this.state.save.discoveredSignposts.length}/${SIGNPOSTS.length} discovered).</span>
        </div>
      `;
    }
  }

  private renderAlmanacModal(): void {
    const rescued = this.state.getRescuedDogs().length;
    const walking = this.state.getWalkingPack().length;
    const maxWalk = hasSkillPerk(this.state.save, 'pack_captain') ? 5 : 4;
    const { body } = this.createBinderShell(
      'almanac',
      `${pxIcon('sd_tab_pack', 20)} Pack Roster`,
      `${pxIcon('icon_paw', 14)} ${rescued}/${DOG_DEFS.length} · Walking ${walking}/${maxWalk}`
    );

    const grid = document.createElement('div');
    grid.className = 'card-grid';

    for (const def of DOG_DEFS) {
      const st = this.state.save.dogs[def.id];
      const el = document.createElement('div');
      el.className = `polaroid-card ${st.rescued ? '' : 'locked'}`;

      if (!st.rescued) {
        const progress = this.state.getPuzzleProgressLabel(def.id);
        el.tabIndex = 0;
        el.innerHTML = `
          <div class="polaroid-frame silhouette">
            <img src="./assets/sprites/${def.spriteId}.webp" alt="Unmet Stray" />
          </div>
          <strong>??? · Unmet Stray</strong>
          <div style="font-size:13.5px;color:var(--ink-secondary);">Spotted around <strong>${ZONE_LABELS[def.strayZone]}</strong> — follow clues & trails to befriend!</div>
          <div class="badge-row">
            <span class="tag-pill">${TALENT_ICONS[def.talent]} ${def.talentLabel}</span>
            ${progress ? `<span class="tag-pill" style="background:#ffe0a3;">${progress}</span>` : ''}
          </div>
        `;
      } else {
        const matchedVil = VILLAGER_DEFS.find((v) => v.id === st.matchedVillagerId);
        const starTier = st.hearts >= 5 ? 'iridium' : st.hearts >= 4 ? 'gold' : st.hearts >= 3 ? 'silver' : 'none';
        const isRenaming = this.renamingDogId === def.id;
        const unlockedCols = COSMETICS.filter(
          (c) => c.id === 'none' || this.state.save.unlockedCosmetics.includes(c.id) || c.id === st.cosmetic
        );

        el.innerHTML = `
          <div class="polaroid-frame">
            <img src="./assets/sprites/${def.spriteId}.webp" alt="${st.name}" />
            <span style="position:absolute;top:6px;right:7px;display:inline-flex;gap:2px;">${pxHearts(st.hearts, 12)}</span>
            ${qualityStarHTML(starTier)}
          </div>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:5px;">
            ${
              isRenaming
                ? `<input type="text" value="${escapeAttr(st.name)}" class="dog-rename-input" style="font-weight:700;font-size:13.5px;width:112px;padding:3px 6px;" />
                   <button class="cozy-btn primary" data-save-rename="${def.id}" style="padding:4px 7px;font-size:12px;">✓</button>`
                : `<strong style="font-size:15.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${st.name}</strong>
                   <div style="display:inline-flex;gap:4px;flex-shrink:0;">
                     <button class="cozy-btn ghost" data-start-rename="${def.id}" title="Rename ${escapeAttr(st.name)}" style="padding:3px 6px;font-size:12px;">✏️</button>
                     <button class="cozy-btn ${st.inWalkingPack ? 'sage' : 'primary'}" data-toggle-pack="${def.id}" data-focus-key="pack-walk-${def.id}" style="padding:4px 8px;font-size:12.5px;">
                       ${st.inWalkingPack ? '✓ Walk' : '+ Walk'}
                     </button>
                   </div>`
            }
          </div>
          <div class="badge-row">
            <span class="tag-pill">${TALENT_ICONS[def.talent]} ${def.talentLabel}</span>
            ${matchedVil ? `<span class="tag-pill" style="background:#e0f0c8;">🏠 ${matchedVil.name}</span>` : ''}
          </div>
          <div style="font-size:13px;color:var(--ink-secondary);">“${def.quirk}”</div>
          <label style="display:flex;align-items:center;gap:6px;margin-top:auto;font-size:12px;color:var(--ink-muted);">
            🎀
            <select data-cosmetic="${def.id}" style="flex:1;font-size:12px;padding:3px 6px;">
              ${unlockedCols.map((c) => `<option value="${c.id}" ${st.cosmetic === c.id ? 'selected' : ''}>${c.icon} ${c.name}</option>`).join('')}
            </select>
          </label>
        `;

        const renameInp = el.querySelector('.dog-rename-input') as HTMLInputElement | null;
        if (renameInp) {
          const commitRename = () => {
            this.state.renameDog(def.id, renameInp.value);
            this.renamingDogId = null;
            this.renderModal();
          };
          renameInp.addEventListener('change', commitRename);
          el.querySelector(`[data-save-rename="${def.id}"]`)?.addEventListener('click', commitRename);
          window.setTimeout(() => renameInp.focus(), 10);
        }
        el.querySelector(`[data-start-rename="${def.id}"]`)?.addEventListener('click', () => {
          this.renamingDogId = def.id;
          this.renderModal();
        });
        el.querySelector(`[data-toggle-pack="${def.id}"]`)?.addEventListener('click', () => {
          const res = this.state.toggleWalkingPack(def.id);
          cozyAudio.playBark(def.barkPitch);
          this.pushToast(res.msg);
        });
        el.querySelector(`[data-cosmetic="${def.id}"]`)?.addEventListener('change', (ev) => {
          const val = (ev.target as HTMLSelectElement).value as DogCosmetic;
          this.state.setDogCosmetic(def.id, val);
          cozyAudio.playHeartChime();
          this.pushToast(`🎀 Dressed ${st.name} in ${COSMETICS.find((c) => c.id === val)?.name ?? 'new look'}!`);
        });
      }
      grid.appendChild(el);
    }
    body.appendChild(grid);
  }

  /**
   * POCKET SATCHEL TAB (Strictly Read-Only Pantry + Equip Active Treat for T/L3 Toss — NO Anytime Baking!)
   */
  private renderSatchelModal(): void {
    const totalTreats = Object.values(this.state.save.treats).reduce((a, b) => a + b, 0);
    const activeTreatId = this.state.getSelectedTreat();
    const m = inputManager.mode;
    const { body } = this.createBinderShell(
      'satchel',
      `${pxIcon('sd_tab_kitchen', 20)} Pantry & Treat Satchel`,
      `🧁 ${totalTreats} Treats · ⏸ Paused`
    );

    const pantryTitle = document.createElement('div');
    pantryTitle.className = 'sd-section-title';
    pantryTitle.innerHTML = `<span>Foraged Ingredients</span><span>Bake at Brick Oven (×2) or Bakery (×3)</span>`;
    body.appendChild(pantryTitle);

    const pantryGrid = document.createElement('div');
    pantryGrid.className = 'sd-slot-grid';
    for (const ing of Object.values(INGREDIENTS)) {
      const qty = this.state.save.ingredients[ing.id] ?? 0;
      const slot = document.createElement('div');
      slot.className = `sd-inv-slot ${qty === 0 ? 'locked' : ''}`;
      slot.tabIndex = 0;
      slot.dataset.ttTitle = ing.name;
      slot.dataset.ttBadge = `×${qty}`;
      slot.dataset.ttBody = ing.desc ?? 'Gathered across Cloverbrook Valley.';
      slot.innerHTML = `
        ${ing.iconImg ? `<img src="./assets/ui/${ing.iconImg}.webp" alt="${ing.name}" />` : `<span class="sd-slot-emoji">${ing.icon}</span>`}
        ${qty >= 4 ? qualityStarHTML('gold') : qty >= 2 ? qualityStarHTML('silver') : ''}
        <span class="sd-stack-num">${qty}</span>
      `;
      pantryGrid.appendChild(slot);
    }
    body.appendChild(pantryGrid);

    const treatTitle = document.createElement('div');
    treatTitle.className = 'sd-section-title';
    treatTitle.innerHTML = `<span>Pocket Treats (Press ${glyphText('treat', m)} to Toss!)</span><span>Select Active Snack</span>`;
    body.appendChild(treatTitle);

    const grid = document.createElement('div');
    grid.className = 'card-grid';
    for (const rec of TREAT_RECIPES) {
      const owned = this.state.save.treats[rec.id] ?? 0;
      const isSelected = activeTreatId === rec.id;
      const reqStr = Object.entries(rec.ingredients)
        .map(([k, q]) => {
          const ing = INGREDIENTS[k as keyof typeof INGREDIENTS];
          return `${ing.icon}×${q}`;
        })
        .join(' ');

      const el = document.createElement('div');
      el.className = 'polaroid-card';
      el.innerHTML = `
        <div style="display:flex;align-items:center;gap:10px;">
          <div class="sd-inv-slot ${owned === 0 ? 'locked' : ''}" style="width:50px;height:50px;flex-shrink:0;">
            ${rec.iconImg ? `<img src="./assets/ui/${rec.iconImg}.webp" alt="${rec.name}" />` : `<span class="sd-slot-emoji">${rec.icon}</span>`}
            ${qualityStarHTML(rec.id === 'warm_bakery_pretzel' ? 'iridium' : 'gold')}
            <span class="sd-stack-num">${owned}</span>
          </div>
          <div style="display:flex;flex-direction:column;gap:2px;">
            <strong style="font-size:15px;">${rec.name}</strong>
            <span style="font-size:12.5px;font-weight:700;color:var(--accent-terracotta);">${rec.buffLabel}</span>
            <span style="font-size:12px;color:var(--ink-secondary);">${rec.buffDesc}</span>
          </div>
        </div>
        <div style="font-size:12px;color:var(--ink-muted);">Recipe: ${reqStr}</div>
        <button class="cozy-btn ${isSelected ? 'sage' : 'primary'}" data-equip-treat="${rec.id}" style="margin-top:auto;justify-content:center;">
          ${isSelected ? '✓ Equipped for Toss' : owned > 0 ? '🦴 Equip Treat' : 'Bake at Oven'}
        </button>
      `;
      el.querySelector(`[data-equip-treat="${rec.id}"]`)?.addEventListener('click', () => {
        if (owned <= 0) {
          this.pushToast(`🔥 Bake ${rec.name} at Sanctuary Brick Oven (×2) or Maren’s Bakery (×3)!`);
          return;
        }
        this.state.setSelectedTreat(rec.id);
        cozyAudio.playClick();
        this.pushToast(`🦴 Equipped ${rec.name} — press ${glyphText('treat', m)} to toss to your pack!`);
      });
      grid.appendChild(el);
    }
    body.appendChild(grid);

    const note = document.createElement('div');
    note.className = 'sd-station-note';
    note.innerHTML = `<span>🔥 Bake fresh batches at your <strong>Sanctuary Brick Oven (×2)</strong> or visit <strong>Maren’s Bakery Oven (×3 Artisan Bonus!)</strong></span>`;
    body.appendChild(note);
  }

  /**
   * PHYSICAL WORLD STATION: Sanctuary Brick Oven (×2) OR Maren's Artisan Bakery Oven (×3 Bonus!)
   */
  private renderOvenStationModal(): void {
    const isBakery = this.ovenStationMode === 'bakery';
    const batchYield = isBakery ? 3 : 2;
    const displayYield = batchYield + (hasSkillPerk(this.state.save, 'artisan_baker') ? 1 : 0);
    const warmthReward = isBakery ? 8 : 5;
    const { body } = this.createStationShell(
      isBakery ? `${pxIcon('icon_oven', 20)} Maren’s Artisan Bakery Oven` : `${pxIcon('icon_oven', 20)} Sanctuary Brick Oven`,
      isBakery ? '✨ ×3 Artisan Yield!' : '🔥 ×2 Homemade Batch'
    );

    const note = document.createElement('div');
    note.className = 'sd-station-note';
    note.innerHTML = isBakery
      ? `<span>🥐 Maren’s stone hearth bakes <strong>×3 treats per batch</strong> (+8 ✨ Warmth)!</span>`
      : `<span>🏡 Your cozy yard brick oven bakes <strong>×2 treats per batch</strong> (+5 ✨ Warmth). Tip: Maren’s Bakery Oven bakes ×3!</span>`;
    body.appendChild(note);

    const pantryGrid = document.createElement('div');
    pantryGrid.className = 'sd-slot-grid';
    for (const ing of Object.values(INGREDIENTS)) {
      const qty = this.state.save.ingredients[ing.id] ?? 0;
      const slot = document.createElement('div');
      slot.className = `sd-inv-slot ${qty === 0 ? 'locked' : ''}`;
      slot.tabIndex = 0;
      slot.dataset.ttTitle = ing.name;
      slot.dataset.ttBadge = `×${qty}`;
      slot.dataset.ttBody = ing.desc ?? 'Gathered across Cloverbrook Valley.';
      slot.innerHTML = `
        ${ing.iconImg ? `<img src="./assets/ui/${ing.iconImg}.webp" alt="${ing.name}" />` : `<span class="sd-slot-emoji">${ing.icon}</span>`}
        <span class="sd-stack-num">${qty}</span>
      `;
      pantryGrid.appendChild(slot);
    }
    body.appendChild(pantryGrid);

    const grid = document.createElement('div');
    grid.className = 'card-grid';
    for (const rec of TREAT_RECIPES) {
      const can = this.state.canBake(rec.id);
      const owned = this.state.save.treats[rec.id] ?? 0;
      const reqStr = Object.entries(rec.ingredients)
        .map(([k, q]) => {
          const ing = INGREDIENTS[k as keyof typeof INGREDIENTS];
          const have = this.state.save.ingredients[ing.id] ?? 0;
          const ok = have >= (q ?? 0);
          return `<span style="color:${ok ? '#265c1b' : '#a8331c'};font-weight:700;">${ing.icon}${have}/${q}</span>`;
        })
        .join('  ');

      const el = document.createElement('div');
      el.className = 'polaroid-card';
      el.innerHTML = `
        <div style="display:flex;align-items:center;gap:10px;">
          <div class="sd-inv-slot" style="width:52px;height:52px;flex-shrink:0;">
            ${rec.iconImg ? `<img src="./assets/ui/${rec.iconImg}.webp" alt="${rec.name}" />` : `<span class="sd-slot-emoji">${rec.icon}</span>`}
            ${qualityStarHTML(rec.id === 'warm_bakery_pretzel' ? 'iridium' : 'gold')}
            <span class="sd-stack-num">${owned}</span>
          </div>
          <div style="display:flex;flex-direction:column;gap:2px;">
            <strong style="font-size:15px;">${rec.name}</strong>
            <div style="font-size:13.5px;">${reqStr}</div>
            <span style="font-size:11.5px;color:var(--ink-secondary);">${rec.buffLabel}</span>
          </div>
        </div>
        <button class="cozy-btn ${can ? 'primary' : 'ghost'}" data-bake="${rec.id}" style="margin-top:auto;justify-content:center;${can ? '' : 'opacity:0.65;'}">
          ${can ? `🔥 Bake ×${displayYield}` : 'Need Ingredients'}
        </button>
      `;
      el.querySelector(`[data-bake="${rec.id}"]`)?.addEventListener('click', (ev) => {
        if (!can) {
          cozyAudio.playClick();
          this.pushToast(`🧺 Gather the highlighted ingredients to bake ${rec.name}!`);
          return;
        }
        const rect = (ev.currentTarget as HTMLElement).getBoundingClientRect();
        if (this.state.bakeTreat(rec.id, batchYield)) {
          cozyAudio.playHeartChime();
          this.cb.onRewardEarned('warmth', warmthReward, rect.left + rect.width * 0.5, rect.top);
          this.pushToast(`🧁 Baked ${displayYield}× ${rec.name}! (+${warmthReward} ✨)`);
        }
      });
      grid.appendChild(el);
    }
    body.appendChild(grid);
  }

  /**
   * PHYSICAL WORLD STATION: Toby's Yard Workshop (3 Clean Sub-Tabs: Landmarks | Pack Gear | Machines & Trail Gear!)
   */
  private renderYardStationModal(): void {
    const disc = hasSkillPerk(this.state.save, 'civic_benefactor') ? 0.75 : 1.0;
    const { body } = this.createStationShell(
      `${pxIcon('icon_yard', 20)} Toby’s Yard Workshop`,
      `${pxIcon('icon_sparkle', 14)} ${this.state.save.warmth} Warmth${disc < 1 ? ' · 25% Civic Off!' : ''}`
    );

    const tabs = document.createElement('div');
    tabs.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;';
    const tabSpecs: { id: 'props' | 'gear' | 'machines'; label: string }[] = [
      { id: 'props', label: '🏡 Yard Landmarks' },
      { id: 'gear', label: '🔧 Pack Gear Forge' },
      { id: 'machines', label: '🍯 Machines & Trail Gear' }
    ];
    for (const ts of tabSpecs) {
      const tb = document.createElement('button');
      tb.className = `cozy-btn ${this.workshopTab === ts.id ? 'sage' : ''}`;
      tb.dataset.focusKey = `wk-tab-${ts.id}`;
      tb.textContent = ts.label;
      tb.addEventListener('click', () => {
        this.workshopTab = ts.id;
        cozyAudio.playTabFlip();
        this.renderModal();
      });
      tabs.appendChild(tb);
    }
    body.appendChild(tabs);

    if (this.workshopTab === 'props') {
      const note = document.createElement('div');
      note.className = 'sd-station-note';
      note.innerHTML = `<span>🪵 Instant Sanctuary Yard Landmarks — placed right in your yard for your pack to play on daily! (+15 ★ Renown each)</span>`;
      body.appendChild(note);

      const propPerks: Record<string, string> = {
        sunbeam_blanket: 'Lounge with your pack for a daily cozy nap (+8 ✨)',
        splash_tub: 'Give your pack a bubbly splash bath (+8 ✨)',
        woven_basket: 'Launch an instant multi-ball Fetch Volley!',
        treat_table: 'Share daily Sanctuary biscuits (+1 ♥ & +8 ✨)',
        lantern_arch: 'Release a golden firefly swirl (+6 ✨)'
      };

      const grid = document.createElement('div');
      grid.className = 'card-grid';
      for (const prop of YARD_PROPS) {
        const placed = this.state.save.placedYardProps.includes(prop.id);
        const cost = Math.round(prop.costWarmth * disc);
        const afford = this.state.save.warmth >= cost;
        const el = document.createElement('div');
        el.className = 'polaroid-card';
        el.innerHTML = `
          <div class="polaroid-frame" style="height:76px;">
            <span style="font-size:38px;">${prop.icon}</span>
            ${placed ? qualityStarHTML('gold') : ''}
          </div>
          <strong style="text-align:center;">${prop.name}</strong>
          <div style="font-size:12.5px;color:var(--ink-secondary);text-align:center;">${propPerks[prop.id] ?? ''}</div>
          <button class="cozy-btn ${placed ? 'sage' : afford ? 'primary' : 'ghost'}" data-prop="${prop.id}" data-focus-key="prop-${prop.id}" style="margin-top:auto;justify-content:center;${!placed && !afford ? 'opacity:0.65;' : ''}">
            ${placed ? '✓ Built in Yard' : `✨ Build (${cost})`}
          </button>
        `;
        el.querySelector(`[data-prop="${prop.id}"]`)?.addEventListener('click', (ev) => {
          if (placed) {
            this.pushToast(`🏡 ${prop.name} is already placed in your Sanctuary Yard!`);
            return;
          }
          if (!afford) {
            this.pushToast(`✨ Needs ${cost} Warmth (pet, fetch & bake to earn more!)`);
            return;
          }
          const rect = (ev.currentTarget as HTMLElement).getBoundingClientRect();
          const res = this.state.placeYardProp(prop.id);
          if (res.ok) {
            cozyAudio.playHeartChime();
            this.cb.onRewardEarned('renown', 15, rect.left + rect.width * 0.5, rect.top);
            this.pushToast(`🏡 Toby built ${prop.name} in Sanctuary Hollow! (+15 ★)`);
            for (const a of res.announcements) this.pushToast(a);
          }
        });
        grid.appendChild(el);
      }
      body.appendChild(grid);
    } else if (this.workshopTab === 'gear') {
      appendWorkshopGearAndBlueprints(this.getLifeSimHost(), body, 'gear');
    } else {
      appendWorkshopGearAndBlueprints(this.getLifeSimHost(), body, 'machines');
    }
  }

  private renderSocialModal(): void {
    const matchedCount = Object.values(this.state.save.villagers).filter((v) => v.matchedDogId).length;
    const { body } = this.createBinderShell(
      'social',
      `${pxIcon('sd_tab_social', 20)} Cloverbrook Neighbors`,
      `💛 ${matchedCount}/${VILLAGER_DEFS.length} Forever Homes`
    );

    const list = document.createElement('div');
    list.className = 'sd-social-list';
    for (const v of VILLAGER_DEFS) {
      const st = this.state.save.villagers[v.id];
      const matchedDef = st.matchedDogId ? DOG_DEFS.find((d) => d.id === st.matchedDogId) : null;
      const matchedState = st.matchedDogId ? this.state.save.dogs[st.matchedDogId] : null;
      const intendedDef = DOG_DEFS.find((d) => d.id === v.intendedDogId);
      const intendedState = intendedDef ? this.state.save.dogs[intendedDef.id] : null;
      const dynamicWish =
        intendedDef && intendedState && intendedState.name !== intendedDef.defaultName
          ? v.wishText.replace(intendedDef.defaultName, intendedState.name)
          : v.wishText;
      const mood: PortraitMood = matchedDef ? 'happy' : st.hearts >= 3 ? 'blush' : 'neutral';
      const giftReady = Boolean(matchedDef && !this.state.save.dailyClaimed[`vil_gift_${v.id}`]);
      const sched = VILLAGER_SCHEDULES[v.id];
      const bdayStr = sched ? `🎂 ${sched.birthday.season[0].toUpperCase()}${sched.birthday.season.slice(1)} ${sched.birthday.day}` : '';
      const todayFest = Boolean(getFestivalForDate(this.state.save.season, this.state.save.day));
      const nowActivity = getVillagerScheduledWaypoint(v.id, this.state.getTimePhase(), this.state.save.weather, todayFest).activity;
      const discovered = Object.entries(st.discoveredTastes ?? {});
      const tasteHtml =
        discovered.length > 0
          ? `<div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:2px;">${discovered
              .map(([k, tier]) => {
                const badge = tier === 'loved' ? '❤️' : tier === 'liked' ? '💛' : tier === 'hated' ? '💦' : tier === 'disliked' ? '😅' : '😊';
                return `<span class="tag-pill" style="font-size:12px;padding:1px 6px;">${badge} ${getDisplayName(k)}</span>`;
              })
              .join('')}</div>`
          : `<div style="font-size:12.5px;color:var(--ink-muted);">Offer gifts or read Secret Notes to log favorite tastes!</div>`;

      const seenEvs = (sched?.heartEvents ?? []).filter((e) => st.seenHeartEvents.includes(e.hearts));

      const row = document.createElement('div');
      row.className = 'sd-social-row';
      row.tabIndex = 0;
      row.innerHTML = `
        <div class="sd-social-portrait">
          <img src="./assets/portraits/portrait_${v.id}_${mood}.webp" alt="${v.name}" />
        </div>
        <div style="flex:1;display:flex;flex-direction:column;gap:4px;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
            <div>
              <strong style="font-size:17px;">${v.name}${st.roommate ? ' 🏡' : st.dating ? ' 🍀' : ''}</strong>
              <span style="font-size:13px;color:var(--ink-secondary);margin-left:8px;">${v.role} · ${bdayStr}</span>
            </div>
            <span style="display:inline-flex;gap:2px;align-items:center;">${pxHearts(st.hearts, 13, 10)} <small style="margin-left:4px;font-weight:700;">${st.hearts}/10 (${st.friendshipPts} pts)</small></span>
          </div>
          <div style="font-size:13px;color:var(--ink-muted);">📍 Now: ${nowActivity}</div>
          <div style="font-size:14px;color:var(--ink-secondary);">${matchedState ? `Happy forever home with ${matchedState.name}!${giftReady ? ' · 🎁 Daily gift waiting!' : ''}` : dynamicWish}</div>
          ${tasteHtml}
          <div class="replay-mem-row" style="display:flex;flex-wrap:wrap;gap:5px;margin-top:2px;"></div>
        </div>
        ${
          matchedDef && matchedState
            ? `<div class="sd-inv-slot" style="width:58px;height:58px;" data-tt-title="${escapeAttr(matchedState.name)}" data-tt-badge="Matched ✓" data-tt-body="Living happily with ${escapeAttr(v.name)}!">
                 <img src="./assets/sprites/${matchedDef.spriteId}.webp" alt="${matchedState.name}" />
                 ${qualityStarHTML('iridium')}
               </div>`
            : `<span class="tag-pill">🐾 Waiting</span>`
        }
      `;
      const memRow = row.querySelector('.replay-mem-row') as HTMLDivElement;
      for (const se of seenEvs) {
        const rb = document.createElement('button');
        rb.className = 'cozy-btn ghost';
        rb.style.cssText = 'font-size:11.5px;padding:3px 7px;';
        rb.textContent = `📖 Replay ${se.hearts}♥ “${se.title}”`;
        rb.addEventListener('click', () => this.openHeartEvent(v.id, se.hearts, true));
        memRow.appendChild(rb);
      }
      list.appendChild(row);
    }
    body.appendChild(list);
  }

  /**
   * POCKET JOURNAL TAB (Strictly Read-Only Keepsake Collection, Town Ranks & Request Tracker — Claim at Notice Board!)
   */
  private renderJournalModal(): void {
    const { current, next } = getTownRank(this.state.save.renown);
    const donated = this.state.save.donatedRelics.length;
    const { body } = this.createBinderShell(
      'board',
      `${pxIcon('sd_tab_collections', 20)} Valley Journal & Keepsakes`,
      `${pxIcon('icon_star', 14)} Rank ${current.rank} (${this.state.save.renown}${next ? `/${next.minRenown}` : ''}) · 🏺 ${donated}/${RELIC_DEFS.length}`
    );

    const colTitle = document.createElement('div');
    colTitle.className = 'sd-section-title';
    colTitle.innerHTML = `<span>Jun’s Keepsake Collection (${donated}/${RELIC_DEFS.length})</span><span>Donate inside Jun’s Bookshop</span>`;
    body.appendChild(colTitle);

    const colGrid = document.createElement('div');
    colGrid.className = 'sd-slot-grid';
    for (const r of RELIC_DEFS) {
      const found = this.state.save.foundRelics.includes(r.id);
      const isDonated = this.state.save.donatedRelics.includes(r.id);
      const slot = document.createElement('div');
      slot.className = `sd-inv-slot ${found ? '' : 'locked'}`;
      slot.tabIndex = 0;
      slot.dataset.ttTitle = found ? r.name : `Hidden Keepsake (${ZONE_LABELS[r.zone]})`;
      slot.dataset.ttBadge = isDonated ? 'Donated ★' : found ? 'Bring to Jun’s Bookshop' : `${r.method}`;
      slot.dataset.ttBody = found
        ? `${r.caption} (+${r.renown} Renown)`
        : `Explore ${ZONE_LABELS[r.zone]} with a ${r.method} dog in your pack.`;
      slot.innerHTML = `
        <span class="sd-slot-emoji">${found ? r.icon : '❓'}</span>
        ${isDonated ? qualityStarHTML('iridium') : found ? qualityStarHTML('silver') : ''}
      `;
      colGrid.appendChild(slot);
    }
    body.appendChild(colGrid);

    const reqTitle = document.createElement('div');
    reqTitle.className = 'sd-section-title';
    reqTitle.innerHTML = `<span>Cloverbrook Town Requests</span><span>Claim at Cloverbrook Notice Board!</span>`;
    body.appendChild(reqTitle);

    const grid = document.createElement('div');
    grid.className = 'card-grid';
    for (const req of TOWN_REQUESTS) {
      const done = this.state.save.completedRequests.includes(req.id);
      const ready = !done && req.check(this.state.save);
      const el = document.createElement('div');
      el.className = 'polaroid-card';
      el.tabIndex = 0;
      el.innerHTML = `
        <strong>${req.title}</strong>
        <div style="font-size:13.5px;color:var(--ink-secondary);">${req.desc}</div>
        <span class="tag-pill" style="margin-top:auto;justify-content:center;background:${done ? '#cde8b5' : ready ? '#ffe082' : 'var(--parchment-mid)'};">
          ${done ? '✓ Claimed' : ready ? '❗ Ready — Visit Notice Board!' : `+${req.renown} ★ Renown`}
        </span>
      `;
      grid.appendChild(el);
    }
    body.appendChild(grid);

    const ranksEl = document.createElement('div');
    ranksEl.style.display = 'flex';
    ranksEl.style.flexWrap = 'wrap';
    ranksEl.style.gap = '6px';
    ranksEl.innerHTML = TOWN_RANKS.map(
      (r) =>
        `<span class="tag-pill" style="background:${current.rank >= r.rank ? '#cde8b5' : 'var(--parchment-mid)'};">★${r.rank} (${r.minRenown}) ${r.perk}</span>`
    ).join('');
    body.appendChild(ranksEl);

    appendSkillsAndNotesToJournal(this.getLifeSimHost(), body);
  }

  /**
   * PHYSICAL WORLD STATION: Cloverbrook Square Town Notice Board (Exclusive place to stamp & claim requests!)
   */
  private renderNoticeBoardStationModal(): void {
    const { current, next } = getTownRank(this.state.save.renown);
    const { body } = this.createStationShell(
      `${pxIcon('icon_board', 20)} Cloverbrook Town Notice Board`,
      `${pxIcon('icon_star', 14)} Rank ${current.rank}${next ? ` · ${this.state.save.renown}/${next.minRenown}` : ' · Max!'}`
    );

    const note = document.createElement('div');
    note.className = 'sd-station-note';
    note.innerHTML = `<span>📋 Stamp completed village requests right here at the Town Square Notice Board to earn ★ Renown & ✨ Warmth!</span>`;
    body.appendChild(note);

    const grid = document.createElement('div');
    grid.className = 'card-grid';
    for (const req of TOWN_REQUESTS) {
      const done = this.state.save.completedRequests.includes(req.id);
      const ready = !done && req.check(this.state.save);
      const el = document.createElement('div');
      el.className = 'polaroid-card';
      el.innerHTML = `
        <strong>${req.title}</strong>
        <div style="font-size:13.5px;color:var(--ink-secondary);">${req.desc}</div>
        <button class="cozy-btn ${done ? 'sage' : ready ? 'primary' : 'ghost'}" data-claim="${req.id}" style="margin-top:auto;justify-content:center;${!done && !ready ? 'opacity:0.65;' : ''}">
          ${done ? '✓ Claimed' : ready ? `✨ Stamp & Claim +${req.renown} ★` : `In Progress (+${req.renown} ★)`}
        </button>
      `;
      el.querySelector(`[data-claim="${req.id}"]`)?.addEventListener('click', (ev) => {
        if (done) {
          this.pushToast(`✓ ${req.title} is already stamped complete!`);
          return;
        }
        if (!ready) {
          this.pushToast(`📋 Goal: ${req.desc}`);
          return;
        }
        const rect = (ev.currentTarget as HTMLElement).getBoundingClientRect();
        const res = this.state.claimRequest(req.id);
        if (res.ok) {
          const wAmt = hasSkillPerk(this.state.save, 'town_hero') ? 38 : 25;
          cozyAudio.playRescueFanfare();
          this.cb.onRewardEarned('renown', req.renown, rect.left + rect.width * 0.5, rect.top);
          this.cb.onRewardEarned('warmth', wAmt, rect.left + rect.width * 0.5, rect.top + 16);
          this.pushToast(`✨ Noice! Claimed ${res.title}! (+${req.renown} ★, +${wAmt} ✨)`);
          for (const a of res.announcements) this.pushToast(a);
        }
      });
      grid.appendChild(el);
    }
    body.appendChild(grid);
  }

  private renderOptionsModal(): void {
    const curSeason = this.state.getSeason();
    const curGfx = this.cb.getGraphicsQuality?.() ?? getStoredGraphicsQuality();
    const curHudSize = getStoredHudSize();
    const { body } = this.createBinderShell(
      'options',
      `${pxIcon('icon_star', 20)} Options & Cozy Sandbox`,
      `Day ${this.state.save.day} · ${SEASON_META[curSeason].label}`
    );

    const ctrlTitle = document.createElement('div');
    ctrlTitle.className = 'sd-section-title';
    ctrlTitle.innerHTML = `<span>Audio, Display, Controller & Save</span><span>Instant apply</span>`;
    body.appendChild(ctrlTitle);

    const footer = document.createElement('div');
    footer.style.cssText = 'display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;';
    footer.innerHTML = `
      <button class="cozy-btn" id="opt-mute">${cozyAudio.isMuted() ? '🔇 Unmute Audio' : '🔊 Mute Audio'}</button>
      <label style="display:flex;align-items:center;gap:8px;font-size:15px;font-weight:700;color:var(--ink-secondary);">
        🔍 HUD Size:
        <select id="opt-hud-size">
          <option value="standard" ${curHudSize === 'standard' ? 'selected' : ''}>Standard (Cozy)</option>
          <option value="large" ${curHudSize === 'large' ? 'selected' : ''}>Large (Extra Readable)</option>
        </select>
      </label>
      <label style="display:flex;align-items:center;gap:8px;font-size:15px;font-weight:700;color:var(--ink-secondary);">
        🖥️ Graphics:
        <select id="opt-graphics-quality">
          <option value="high" ${curGfx === 'high' ? 'selected' : ''}>High (Crisp & Bloom)</option>
          <option value="performance" ${curGfx === 'performance' ? 'selected' : ''}>Performance (Laptop / Smooth)</option>
        </select>
      </label>
      <label style="display:flex;align-items:center;gap:8px;font-size:15px;font-weight:700;color:var(--ink-secondary);">
        🎮 Prompts:
        <select id="input-glyph-override">
          <option value="auto">Auto-Detect</option>
          <option value="kbm" ${inputManager.mode === 'kbm' ? 'selected' : ''}>Keyboard & Mouse</option>
          <option value="xbox" ${inputManager.mode === 'xbox' ? 'selected' : ''}>Xbox</option>
          <option value="playstation" ${inputManager.mode === 'playstation' ? 'selected' : ''}>PlayStation</option>
          <option value="switch" ${inputManager.mode === 'switch' ? 'selected' : ''}>Nintendo Switch</option>
        </select>
      </label>
    `;
    footer.querySelector('#opt-mute')?.addEventListener('click', () => {
      cozyAudio.unlock();
      cozyAudio.toggleMute();
      this.renderHUD();
      this.renderModal();
    });
    footer.querySelector('#opt-hud-size')?.addEventListener('change', (e) => {
      const val: HudSizeMode = (e.target as HTMLSelectElement).value === 'large' ? 'large' : 'standard';
      applyHudSizeMode(val);
      cozyAudio.playClick();
      this.pushToast(val === 'large' ? '🔍 HUD Size: Large' : '🔍 HUD Size: Standard');
    });
    footer.querySelector('#opt-graphics-quality')?.addEventListener('change', (e) => {
      const val = (e.target as HTMLSelectElement).value === 'performance' ? 'performance' : 'high';
      this.cb.onSetGraphicsQuality?.(val);
      cozyAudio.playClick();
      this.pushToast(val === 'performance' ? '⚡ Graphics: Performance mode' : '✨ Graphics: High quality');
    });
    footer.querySelector('#input-glyph-override')?.addEventListener('change', (e) => {
      const val = (e.target as HTMLSelectElement).value;
      inputManager.setForcedMode(val === 'auto' ? null : (val as typeof inputManager.mode));
    });
    body.appendChild(footer);

    const resetRow = document.createElement('div');
    resetRow.className = 'sd-station-note';
    resetRow.style.cssText = 'justify-content:space-between;flex-wrap:wrap;gap:10px;';
    resetRow.innerHTML = `
      <label style="display:inline-flex;align-items:center;gap:8px;font-size:14px;font-weight:700;color:var(--ink-primary);cursor:pointer;">
        <input type="checkbox" id="chk-reset-starlight-eve" />
        <span>❄️ Start on Starlight Eve (Winter Day 24)</span>
      </label>
      <button class="cozy-btn rose" id="btn-reset-save">${this.confirmResetActive ? '⚠ Press Again to Reset' : '↺ Reset Save'}</button>
    `;
    const resetBtn = resetRow.querySelector('#btn-reset-save') as HTMLButtonElement | null;
    resetBtn?.addEventListener('click', () => {
      if (!this.confirmResetActive) {
        this.confirmResetActive = true;
        resetBtn.textContent = '⚠ Press Again to Reset';
        window.setTimeout(() => {
          this.confirmResetActive = false;
          if (resetBtn.isConnected) resetBtn.textContent = '↺ Reset Save';
        }, 6500);
        return;
      }
      const startStarlight = Boolean(
        (resetRow.querySelector('#chk-reset-starlight-eve') as HTMLInputElement | null)?.checked
      );
      this.confirmResetActive = false;
      this.ritualClearedBrambles.clear();
      this.state.resetSave(startStarlight ? { startOnStarlightEve: true } : undefined);
      window.location.reload();
    });
    body.appendChild(resetRow);

    // Collapsible Photo Sandbox Overrides so casual players don't accidentally overwrite their 28-day seasonal calendar!
    const sandboxDetails = document.createElement('details');
    sandboxDetails.style.cssText = 'border:2px solid rgba(114,62,26,0.28);border-radius:8px;padding:8px 12px;background:rgba(255,248,230,0.55);';
    sandboxDetails.innerHTML = `<summary style="cursor:pointer;font-weight:700;font-size:14px;color:var(--ink-primary);">📸 Photo Sandbox Overrides (Optional Season / Time / Weather)</summary>`;

    const sRow = document.createElement('div');
    sRow.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;margin-top:10px;';
    for (const s of SEASON_ORDER) {
      const m = SEASON_META[s];
      const active = s === curSeason;
      const btn = document.createElement('button');
      btn.className = `cozy-btn ${active ? 'primary' : ''}`;
      btn.style.cssText = 'flex-direction:column;padding:10px;align-items:center;gap:4px;white-space:normal;text-align:center;';
      btn.innerHTML = `
        ${pxIcon(m.iconImg, 30)}
        <strong>${m.label}${active ? ' ✓' : ''}</strong>
        <span style="font-size:12.5px;font-weight:500;color:var(--ink-secondary);">${m.desc}</span>
      `;
      btn.addEventListener('click', () => {
        this.cb.onSetSeason(s);
        this.renderModal();
      });
      sRow.appendChild(btn);
    }
    sandboxDetails.appendChild(sRow);

    const ctrlRow = document.createElement('div');
    ctrlRow.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:10px;';
    ctrlRow.innerHTML = `
      <button class="cozy-btn" id="opt-time">${pxIcon('icon_sun', 16)} Cycle Time (${this.state.formatClock()})</button>
      <button class="cozy-btn" id="opt-weather">${pxIcon('icon_rain', 16)} Weather: ${this.state.save.weather === 'rain' ? 'Rain' : this.state.save.weather === 'snow' ? 'Snow' : 'Sunny'}</button>
    `;
    ctrlRow.querySelector('#opt-time')?.addEventListener('click', () => this.cb.onCycleTimePhase());
    ctrlRow.querySelector('#opt-weather')?.addEventListener('click', () => this.cb.onToggleWeather());
    sandboxDetails.appendChild(ctrlRow);
    body.appendChild(sandboxDetails);
  }

  /**
   * Upgraded Trust Ritual with tactile canvas-based Bramble-Clearing & Gentle Brushing!
   * Drag smoothly along each thorny bramble twig tangled on the dog; moving too roughly warns "Gently...".
   */
  private renderStrayRitualModal(dogId: string): void {
    const def = DOG_DEFS.find((d) => d.id === dogId);
    const st = this.state.save.dogs[dogId];
    if (!def || !st) return;

    const bg = this.createBackdrop();
    const card = document.createElement('div');
    card.className = 'modal-card';
    card.style.maxWidth = '580px';

    const readyToAdopt = st.trustProgress >= 100 && st.brushedClean && (!def.needsHeartWarmer || st.packGreeted);
    const favTreat = TREAT_RECIPES.find((t) => t.id === def.favoriteTreat);
    const hasHeartWarmer = this.state.hasTalentInPack('heartwarmer');
    const packLead = this.state.getWalkingPack()[0];

    card.innerHTML = `
      <div class="modal-header">
        <h2 class="pixel-title">🐾 ${def.defaultName} <span class="pause-pill">${st.trustProgress}% Trust</span></h2>
        <button class="cozy-btn ghost" id="btn-close-modal">${inputManager.isGamepadMode() ? glyphHTML('cancel', inputManager.mode) : '✕'}</button>
      </div>
      <div class="modal-body" id="ritual-body"></div>
    `;
    card.querySelector('#btn-close-modal')?.addEventListener('click', () => this.closeModal());

    const body = card.querySelector('#ritual-body') as HTMLDivElement;

    const meterWrap = document.createElement('div');
    meterWrap.innerHTML = `
      <div class="trust-meter"><div class="trust-meter-fill" style="width:${st.trustProgress}%"></div></div>
      <div style="margin-top:6px;font-size:13px;color:var(--ink-secondary);display:flex;justify-content:space-between;">
        <span>${this.ritualFeedback}</span>
        <span>${TALENT_ICONS[def.talent]} ${def.talentLabel}</span>
      </div>
    `;
    body.appendChild(meterWrap);

    if (!readyToAdopt) {
      // Tactile Bramble-Clearing & Brush Canvas + Explicit Controller-Friendly Brush Button!
      const pad = document.createElement('div');
      pad.className = 'brush-pad';
      const canvas = document.createElement('canvas');
      canvas.width = 520;
      canvas.height = 210;
      pad.appendChild(canvas);
      body.appendChild(pad);

      let brushBtn: HTMLButtonElement | null = null;
      const brushApi = this.mountBrambleBrushCanvas(canvas, dogId, def.spriteId, st.brushedClean, (remaining) => {
        if (brushBtn) {
          brushBtn.textContent = remaining > 0 ? `🪥 Brush Coat (${remaining} burrs left)` : '✨ Coat Clean!';
          if (remaining === 0) brushBtn.disabled = true;
        }
      }, () => {
        this.ritualClearedBrambles.delete(dogId);
        this.state.completeStrayBrush(dogId);
        cozyAudio.playHeartChime();
        const brushBonus = (this.state.save.gearTiers.brush ?? 0) * 5;
        const pctGain = Math.round((35 + brushBonus) * (hasSkillPerk(this.state.save, 'gentle_hands') ? 1.25 : 1.0));
        this.ritualFeedback = `✨ Coat gleaming clean! (+${pctGain}% Trust)`;
        this.renderModal();
      });

      const actions = document.createElement('div');
      actions.style.display = 'flex';
      actions.style.flexDirection = 'column';
      actions.style.gap = '10px';

      const topRow = document.createElement('div');
      topRow.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;align-items:center;';

      if (!st.brushedClean) {
        brushBtn = document.createElement('button');
        brushBtn.className = 'cozy-btn primary';
        brushBtn.id = 'btn-brush-bramble';
        brushBtn.textContent = `🪥 Brush Coat (${brushApi.getRemaining()} burrs left)`;
        brushBtn.addEventListener('click', () => brushApi.brushOnce());
        topRow.appendChild(brushBtn);
      }

      const helperDog = hasHeartWarmer ?? packLead;
      const greetBtn = document.createElement('button');
      greetBtn.className = 'cozy-btn sage';
      greetBtn.disabled = st.packGreeted || (Boolean(def.needsHeartWarmer) && !hasHeartWarmer);
      greetBtn.textContent = st.packGreeted
        ? '✓ Pack Greeted'
        : def.needsHeartWarmer && !hasHeartWarmer
          ? '💛 Needs Biscuit (Heart-Warmer)'
          : `🐾 ${this.state.save.dogs[helperDog.id].name} Say Hello (+40%)`;
      greetBtn.addEventListener('click', () => {
        if (this.state.doPackGreeting(dogId)) {
          cozyAudio.playBark(helperDog.barkPitch);
          this.cb.onStrayPackHello(dogId);
          this.ritualFeedback = `💛 Tail wagging!`;
          this.renderModal();
        }
      });
      topRow.appendChild(greetBtn);
      actions.appendChild(topRow);

      const treatRow = document.createElement('div');
      treatRow.style.display = 'flex';
      treatRow.style.flexWrap = 'wrap';
      treatRow.style.gap = '6px';
      for (const rec of TREAT_RECIPES) {
        const qty = this.state.save.treats[rec.id] ?? 0;
        const isFav = rec.id === def.favoriteTreat;
        const btn = document.createElement('button');
        btn.className = `cozy-btn ${isFav ? 'primary' : ''}`;
        btn.disabled = qty <= 0;
        btn.textContent = `${rec.icon} ${rec.name} (${qty})${isFav ? ' ★' : ''}`;
        btn.addEventListener('click', () => {
          const res = this.state.giveStrayTreat(dogId, rec.id as TreatId);
          cozyAudio.playHeartChime();
          if (res.needsHeartWarmerHold) {
            this.ritualFeedback = `💛 Almost there! Introduce a Heart-Warmer dog (Biscuit) so ${def.defaultName} feels safe!`;
          } else if (this.state.save.dogs[dogId].trustProgress >= 100 && !this.state.save.dogs[dogId].brushedClean) {
            this.ritualFeedback = `✨ 100% Trust! Brush off the remaining brambles to welcome ${def.defaultName} home!`;
          } else {
            this.ritualFeedback = res.favorite ? `🧡 Favorite! (+${res.delta}%)` : `🦴 Yum! (+${res.delta}%)`;
          }
          this.renderModal();
        });
        treatRow.appendChild(btn);
      }
      if (favTreat) {
        const hint = document.createElement('div');
        hint.style.cssText = 'font-size:12px;color:var(--ink-muted);';
        hint.textContent = `Favorite: ${favTreat.icon} ${favTreat.name}`;
        actions.appendChild(hint);
      }
      actions.appendChild(treatRow);
      body.appendChild(actions);
    } else {
      const adoptBox = document.createElement('div');
      adoptBox.style.textAlign = 'center';
      adoptBox.innerHTML = `
        <img src="./assets/sprites/${def.spriteId}_sit.webp" style="width:116px;height:116px;image-rendering:pixelated;" />
        <h3 style="margin:6px 0 12px;color:var(--accent-terracotta);">🎉 ${def.defaultName} Trusts You!</h3>
        <div style="display:flex;gap:10px;justify-content:center;align-items:center;flex-wrap:wrap;margin-bottom:14px;">
          <input id="adopt-name-input" type="text" value="${this.ritualNameDraft}" placeholder="Dog's name" style="font-weight:700;width:168px;text-align:center;" />
        </div>
        <button class="cozy-btn primary" id="btn-welcome-home" style="font-size:15px;padding:9px 24px;">🏡 Welcome Home</button>
      `;
      adoptBox.querySelector('#adopt-name-input')?.addEventListener('input', (e) => {
        this.ritualNameDraft = (e.target as HTMLInputElement).value;
      });
      adoptBox.querySelector('#btn-welcome-home')?.addEventListener('click', () => {
        const finalName = this.ritualNameDraft.trim() || def.defaultName;
        this.cb.onRescueComplete(dogId, finalName);
        this.closeModal();
      });
      body.appendChild(adoptBox);
    }

    bg.appendChild(card);
    this.modalLayerEl.appendChild(bg);
  }

  private mountBrambleBrushCanvas(
    canvas: HTMLCanvasElement,
    dogId: string,
    spriteId: string,
    alreadyClean: boolean,
    onProgress: (remaining: number) => void,
    onAllClean: () => void
  ): { brushOnce: () => void; getRemaining: () => number } {
    const ctx = canvas.getContext('2d')!;
    const dogImg = new Image();
    dogImg.src = `./assets/sprites/${spriteId}.webp`;

    interface BrambleTwig {
      idx: number;
      x: number;
      y: number;
      angle: number;
      progress: number; // 0..100
      cleared: boolean;
      hasRose: boolean;
    }

    let clearedSet = this.ritualClearedBrambles.get(dogId);
    if (!clearedSet) {
      clearedSet = new Set<number>();
      this.ritualClearedBrambles.set(dogId, clearedSet);
    }
    if (alreadyClean) clearedSet.clear();

    const rawSpecs = alreadyClean
      ? []
      : [
          { x: 224, y: 76, angle: -0.45, hasRose: true },
          { x: 288, y: 82, angle: 0.35, hasRose: false },
          { x: 245, y: 120, angle: 0.7, hasRose: true },
          { x: 294, y: 126, angle: -0.6, hasRose: false },
          { x: 264, y: 98, angle: 0.12, hasRose: true }
        ];
    const brambles: BrambleTwig[] = rawSpecs.map((spec, idx) => {
      const isCleared = clearedSet!.has(idx);
      return {
        idx,
        x: spec.x,
        y: spec.y,
        angle: spec.angle,
        progress: isCleared ? 100 : 0,
        cleared: isCleared,
        hasRose: spec.hasRose
      };
    });

    const particles: { x: number; y: number; vx: number; vy: number; color: string; life: number; sym?: string }[] = [];
    let pointerX = 260;
    let pointerY = 105;
    let pointerDown = false;
    let lastX = 260;
    let lastY = 105;
    let lastT = performance.now();
    let warnTimer = 0;
    let wiggle = 0;
    let completed = alreadyClean;
    let lastSound = 0;

    const spawnLeaf = (x: number, y: number, sym?: string) => {
      for (let i = 0; i < (sym ? 2 : 5); i++) {
        particles.push({
          x,
          y,
          vx: (Math.random() - 0.5) * 90,
          vy: -35 - Math.random() * 65,
          color: Math.random() > 0.4 ? '#55874b' : '#f0a6b2',
          life: 0.8 + Math.random() * 0.4,
          sym
        });
      }
    };

    const handleMove = (clientX: number, clientY: number, active: boolean) => {
      const rect = canvas.getBoundingClientRect();
      const x = ((clientX - rect.left) / rect.width) * canvas.width;
      const y = ((clientY - rect.top) / rect.height) * canvas.height;
      const now = performance.now();
      const dt = Math.max(0.008, (now - lastT) / 1000);
      const speed = Math.hypot(x - lastX, y - lastY) / dt;

      pointerX = x;
      pointerY = y;

      if (active && !completed) {
        if (speed > 1150) {
          warnTimer = 0.8;
          wiggle = 6;
        } else {
          const brushTier = this.state.save.gearTiers.brush ?? 0;
          const dragStep = [22, 42, 100, 100, 100][brushTier] ?? 22;
          let touched = false;
          for (const b of brambles) {
            if (b.cleared) continue;
            if (Math.hypot(x - b.x, y - b.y) < 34 + brushTier * 6) {
              touched = true;
              b.progress += dragStep;
              if (b.progress >= 100) {
                b.cleared = true;
                clearedSet!.add(b.idx);
                spawnLeaf(b.x, b.y);
                spawnLeaf(b.x, b.y - 10, '❤️');
                cozyAudio.playHeartChime();
                onProgress(brambles.filter((x) => !x.cleared).length);
              }
            }
          }
          if (touched && now - lastSound > 160) {
            lastSound = now;
            cozyAudio.playBrush();
          }
          if (brambles.every((b) => b.cleared)) {
            completed = true;
            window.setTimeout(() => {
              if (canvas.isConnected) onAllClean();
            }, 320);
          }
        }
      }

      lastX = x;
      lastY = y;
      lastT = now;
    };

    canvas.addEventListener('pointerdown', (e) => {
      pointerDown = true;
      canvas.setPointerCapture(e.pointerId);
      handleMove(e.clientX, e.clientY, true);
    });
    canvas.addEventListener('pointermove', (e) => {
      handleMove(e.clientX, e.clientY, pointerDown);
    });
    canvas.addEventListener('pointerup', () => {
      pointerDown = false;
    });

    let raf = 0;
    const brushOnce = () => {
      if (completed) return;
      const brushTier = this.state.save.gearTiers.brush ?? 0;
      const remainingList = brambles.filter((b) => !b.cleared);
      if (remainingList.length === 0) return;
      const targets =
        brushTier >= 4 ? remainingList : brushTier >= 3 ? remainingList.slice(0, 2) : remainingList.slice(0, 1);
      const clickGain = brushTier >= 2 ? 100 : brushTier === 1 ? 75 : 55;
      pointerX = targets[0].x;
      pointerY = targets[0].y;
      cozyAudio.playBrush();
      for (const target of targets) {
        target.progress += clickGain;
        if (target.progress >= 100) {
          target.cleared = true;
          clearedSet!.add(target.idx);
          spawnLeaf(target.x, target.y);
          spawnLeaf(target.x, target.y - 10, '❤️');
          cozyAudio.playHeartChime();
        } else {
          spawnLeaf(target.x, target.y);
        }
      }
      onProgress(brambles.filter((x) => !x.cleared).length);
      if (brambles.every((b) => b.cleared)) {
        completed = true;
        window.setTimeout(() => {
          if (canvas.isConnected) onAllClean();
        }, 240);
      }
    };
    const draw = () => {
      if (!canvas.isConnected) {
        cancelAnimationFrame(raf);
        return;
      }
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // Analog Left-Stick OR Right-Stick gentle brushing for controller players!
      const ls = inputManager.leftStick;
      const rs = inputManager.rightStick;
      const lsMag = Math.hypot(ls.x, ls.y);
      const rsMag = Math.hypot(rs.x, rs.y);
      const stickX = lsMag >= rsMag ? ls.x : rs.x;
      const stickY = lsMag >= rsMag ? ls.y : rs.y;
      const stickMag = Math.max(lsMag, rsMag);
      if (!completed && stickMag > 0.14) {
        pointerX = Math.max(40, Math.min(canvas.width - 40, pointerX + stickX * 4.4));
        pointerY = Math.max(24, Math.min(canvas.height - 28, pointerY + stickY * 4.4));
        let touched = false;
        for (const b of brambles) {
          if (b.cleared) continue;
          if (Math.hypot(pointerX - b.x, pointerY - b.y) < 38) {
            touched = true;
            b.progress += 5.0;
            if (b.progress >= 100) {
              b.cleared = true;
              clearedSet!.add(b.idx);
              spawnLeaf(b.x, b.y);
              spawnLeaf(b.x, b.y - 10, '❤️');
              cozyAudio.playHeartChime();
              onProgress(brambles.filter((x) => !x.cleared).length);
            }
          }
        }
        const now = performance.now();
        if (touched && now - lastSound > 170) {
          lastSound = now;
          cozyAudio.playBrush();
        }
        if (brambles.every((b) => b.cleared)) {
          completed = true;
          window.setTimeout(() => {
            if (canvas.isConnected) onAllClean();
          }, 320);
        }
      }

      // Soft warm backdrop circle
      ctx.fillStyle = '#faeeda';
      ctx.beginPath();
      ctx.arc(260, 105, 84, 0, Math.PI * 2);
      ctx.fill();

      // Draw crisp pixel dog
      ctx.imageSmoothingEnabled = false;
      const wx = wiggle > 0.1 ? Math.sin(performance.now() * 0.06) * wiggle : 0;
      wiggle *= 0.88;
      if (dogImg.complete) {
        ctx.drawImage(dogImg, 260 - 72 + wx, 105 - 72, 144, 144);
      }

      // Draw tangled thorny brambles
      for (const b of brambles) {
        if (b.cleared) continue;
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(b.angle);
        ctx.globalAlpha = Math.max(0.25, 1 - b.progress / 120);
        // Dark thorny vine arc
        ctx.strokeStyle = '#3b5732';
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-22, -4);
        ctx.quadraticCurveTo(0, 10, 22, -6);
        ctx.stroke();
        // Little thorns & leaves
        ctx.fillStyle = '#5f8f4f';
        ctx.fillRect(-14, -7, 7, 5);
        ctx.fillRect(6, -2, 7, 5);
        if (b.hasRose) {
          ctx.fillStyle = '#f2a5b0';
          ctx.beginPath();
          ctx.arc(2, 2, 5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Particles
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.x += p.vx * 0.016;
        p.y += p.vy * 0.016;
        p.vy += 120 * 0.016;
        p.life -= 0.025;
        if (p.life <= 0) {
          particles.splice(i, 1);
          continue;
        }
        ctx.globalAlpha = Math.min(1, p.life);
        if (p.sym) {
          ctx.font = '15px sans-serif';
          ctx.fillText(p.sym, p.x, p.y);
        } else {
          ctx.fillStyle = p.color;
          ctx.fillRect(p.x, p.y, 6, 6);
        }
      }
      ctx.globalAlpha = 1;

      // Status hint
      const left = brambles.filter((b) => !b.cleared).length;
      ctx.fillStyle = warnTimer > 0 ? '#cc5a47' : '#6e513f';
      ctx.font = '600 14px "Pixelify Sans", monospace';
      ctx.textAlign = 'center';
      if (warnTimer > 0) {
        warnTimer -= 0.016;
        ctx.fillText('Gently... brush slowly!', 260, 196);
      } else if (left > 0) {
        const brushPrompt = inputManager.isGamepadMode()
          ? `Wiggle ${glyphText('brush', inputManager.mode)} or press ${glyphText('interact', inputManager.mode)} Brush (${left} left)`
          : `Drag brush or click Brush Coat (${left} left)`;
        ctx.fillText(brushPrompt, 260, 196);
      } else {
        ctx.fillText('✨ Soft & clean!', 260, 196);
      }

      // Cozy wooden brush cursor
      ctx.save();
      ctx.translate(pointerX, pointerY);
      ctx.rotate(pointerDown ? -0.45 : -0.2);
      ctx.fillStyle = '#a86f42';
      ctx.beginPath();
      ctx.roundRect(-14, -6, 28, 12, 5);
      ctx.fill();
      ctx.fillStyle = '#f2dec0';
      ctx.fillRect(-10, 6, 20, 6);
      ctx.restore();

      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return { brushOnce, getRemaining: () => brambles.filter((b) => !b.cleared).length };
  }

  private renderVillagerDialogue(villagerId: string): void {
    const def = VILLAGER_DEFS.find((v) => v.id === villagerId);
    const st = this.state.save.villagers[villagerId];
    if (!def || !st) return;

    const bg = this.createBackdrop();
    const box = document.createElement('div');
    box.className = 'dialogue-box';

    const matchedDog = st.matchedDogId ? this.state.save.dogs[st.matchedDogId] : null;
    const baseGreetings =
      villagerId === 'toby' && this.state.save.bridgeRepaired && def.postBridgeGreetings
        ? def.postBridgeGreetings
        : villagerId === 'maren' && this.state.save.puzzles.bakerySpiceProgress >= 3
          ? def.greetings.slice(1)
          : villagerId === 'sal' && this.state.save.puzzles.sluiceBalanced
            ? def.greetings.slice(1)
            : def.greetings;
    const pool = this.bonfireActive ? def.bonfireLines : matchedDog ? def.matchedGreetings : baseGreetings;
    const line = this.villagerCustomReaction ?? pool[this.villagerDialogueIdx % pool.length];

    const pendingRelics =
      this.state.save.foundRelics.filter((r) => !this.state.save.donatedRelics.includes(r)).length +
      this.state.save.appraisedArtifacts.filter((a) => !this.state.save.donatedArtifacts.includes(a)).length;
    const intendedDef = DOG_DEFS.find((d) => d.id === def.intendedDogId);
    const intendedState = intendedDef ? this.state.save.dogs[intendedDef.id] : null;
    const dynamicWish =
      intendedDef && intendedState && intendedState.name !== intendedDef.defaultName
        ? def.wishText.replace(intendedDef.defaultName, intendedState.name)
        : def.wishText;
    const canMatchIntended = Boolean(!matchedDog && intendedDef && intendedState?.rescued && !intendedState.matchedVillagerId);
    const canClaimGift = Boolean(matchedDog && !this.state.save.dailyClaimed[`vil_gift_${villagerId}`]);

    box.innerHTML = `
      <div class="dialogue-content">
        <div class="dialogue-text-pane">
          <p class="dialogue-text">${line}</p>
          ${
            villagerId === 'jun' && pendingRelics > 0
              ? `<div style="font-size:13.5px;font-weight:700;color:var(--accent-terracotta);">🏺 You’re carrying ${pendingRelics} keepsake${pendingRelics > 1 ? 's' : ''}! Step inside Jun’s Bookshop to donate at the east-wall Donation Desk.</div>`
              : ''
          }
          ${!matchedDog && !this.bonfireActive ? `<div style="font-size:13.5px;color:var(--ink-secondary);margin-top:auto;">💛 ${dynamicWish}</div>` : ''}
          ${matchedDog ? `<div class="tag-pill" style="align-self:flex-start;background:#d6f0be;margin-top:auto;">🐾 Living happily with ${matchedDog.name}</div>` : ''}
        </div>
        <div class="dialogue-actions" id="vil-actions"></div>
      </div>
      <div class="dialogue-portrait-col">
        <div class="portrait-box">
          <img src="./assets/portraits/portrait_${def.id}_${this.villagerMood}.webp" alt="${def.name}" />
        </div>
        <div class="dialogue-name-plaque">
          <span class="dialogue-name">${def.name}${st.roommate ? ' 🏡' : st.dating ? ' 🍀' : ''}</span>
          <span class="dialogue-role">${def.shopName}</span>
        </div>
        <span style="display:inline-flex;gap:2px;flex-wrap:wrap;justify-content:center;">${pxHearts(st.hearts, 12, 10)}</span>
      </div>
    `;

    const textPane = box.querySelector('.dialogue-text-pane') as HTMLDivElement;
    textPane.appendChild(
      buildVillagerGiftRow(this.getLifeSimHost(), villagerId, {
        onOpenHeartEvent: (milestone) => this.openHeartEvent(villagerId, milestone, false),
        onGiftReaction: (mood, quote) => {
          this.villagerMood = mood;
          this.villagerCustomReaction = quote;
        }
      })
    );

    const actions = box.querySelector('#vil-actions') as HTMLDivElement;

    if (canClaimGift) {
      const giftBtn = document.createElement('button');
      giftBtn.className = 'cozy-btn primary';
      giftBtn.textContent = '🎁 Accept Neighbor Gift';
      giftBtn.addEventListener('click', (ev) => {
        const rect = (ev.currentTarget as HTMLElement).getBoundingClientRect();
        const gift = this.state.claimVillagerDailyGift(villagerId);
        if (gift.ok) {
          this.villagerMood = 'excited';
          this.villagerCustomReaction = null;
          cozyAudio.playHeartChime();
          this.cb.onRewardEarned('warmth', gift.warmth, rect.left + rect.width * 0.5, rect.top);
          this.pushToast(gift.label);
          this.renderModal();
        }
      });
      actions.appendChild(giftBtn);
    }

    if (canMatchIntended && intendedDef && intendedState) {
      const confirming = this.confirmMatchVillagerId === villagerId;
      const matchBtn = document.createElement('button');
      matchBtn.className = `cozy-btn ${confirming ? 'primary' : 'sage'}`;
      matchBtn.innerHTML = confirming
        ? `✓ Confirm Forever Home (${intendedState.name} can still join via Pack → + Walk!)`
        : `<img src="./assets/sprites/${intendedDef.spriteId}.webp" style="width:22px;height:22px;image-rendering:pixelated;" /> 💛 Match ${intendedState.name}`;
      matchBtn.addEventListener('click', () => {
        if (!confirming) {
          this.confirmMatchVillagerId = villagerId;
          this.villagerCustomReaction = `“Would ${intendedState.name} really like to stay with me? Don’t worry—you can always invite ${intendedState.name} back on walks from your Pack tab anytime!”`;
          cozyAudio.playClick();
          this.renderModal();
          return;
        }
        this.confirmMatchVillagerId = null;
        this.villagerCustomReaction = null;
        this.villagerMood = 'blush';
        this.cb.onMatchVillager(intendedDef.id, villagerId);
        this.renderModal();
      });
      actions.appendChild(matchBtn);
    }

    const chatBtn = document.createElement('button');
    chatBtn.className = 'cozy-btn';
    chatBtn.textContent = '💬 Chat';
    chatBtn.addEventListener('click', () => {
      const moods: PortraitMood[] = ['neutral', 'happy', 'blush', 'excited'];
      this.villagerCustomReaction = null;
      this.confirmMatchVillagerId = null;
      this.villagerDialogueIdx = (this.villagerDialogueIdx + 1) % Math.max(1, pool.length);
      this.villagerMood = moods[(moods.indexOf(this.villagerMood) + 1) % moods.length];
      cozyAudio.playClick();
      this.renderModal();
    });
    actions.appendChild(chatBtn);

    const closeBtn = document.createElement('button');
    closeBtn.className = 'cozy-btn primary';
    closeBtn.innerHTML = inputManager.isGamepadMode() ? `${glyphHTML('cancel', inputManager.mode)} Close` : 'Close';
    closeBtn.addEventListener('click', () => this.closeModal());
    actions.appendChild(closeBtn);

    bg.appendChild(box);
    this.modalLayerEl.appendChild(bg);
  }

  /**
   * Puzzle 2 (Maple): Old Windmill Coupled 3-Gear Clockwork Alignment!
   * Start [2, 3, 1] mod 4 -> Goal [0, 0, 0] (all 3 golden notches straight up at 12 o'clock).
   * Gear I turns I+II, Gear II turns II+III, Gear III turns III alone (AHA: solve left-to-right!).
   */
  private renderWindmillGearsModal(): void {
    const bg = this.createBackdrop();
    const card = document.createElement('div');
    card.className = 'modal-card';
    card.style.maxWidth = '640px';

    let solved = this.state.save.puzzles.windmillFixed;
    const mapleRescued = Boolean(this.state.save.dogs.maple?.rescued);
    const gears: [number, number, number] = solved ? [0, 0, 0] : [2, 3, 1];
    const visualDeg: [number, number, number] = [gears[0] * 90, gears[1] * 90, gears[2] * 90];

    const makeGearSvg = (idx: number) => `
      <svg class="gear-svg" id="gear-svg-${idx}" viewBox="0 0 100 100" shape-rendering="crispEdges" style="transform:rotate(${visualDeg[idx]}deg)">
        <g fill="#7d512d">
          <rect x="42" y="4" width="16" height="18" />
          <rect x="42" y="78" width="16" height="18" />
          <rect x="4" y="42" width="18" height="16" />
          <rect x="78" y="42" width="18" height="16" />
          <rect x="16" y="16" width="16" height="16" />
          <rect x="68" y="16" width="16" height="16" />
          <rect x="16" y="68" width="16" height="16" />
          <rect x="68" y="68" width="16" height="16" />
        </g>
        <rect x="18" y="24" width="64" height="52" fill="#ba834e" />
        <rect x="24" y="18" width="52" height="64" fill="#ba834e" />
        <rect x="28" y="28" width="44" height="44" fill="#e5c593" />
        <rect x="40" y="40" width="20" height="20" fill="#6b452e" />
        <rect x="46" y="46" width="8" height="8" fill="#3f291e" />
        <rect x="46" y="8" width="8" height="20" fill="#f5bd3d" />
        <rect x="42" y="16" width="16" height="8" fill="#f5bd3d" />
      </svg>
    `;

    card.innerHTML = `
      <div class="modal-header">
        <h2 class="pixel-title">⚙️ Windmill Clockwork <span class="pause-pill" id="gear-status-pill">${solved ? '✓ Aligned' : 'Align All ▲'}</span></h2>
        <button class="cozy-btn ghost" id="btn-close-modal">${inputManager.isGamepadMode() ? glyphHTML('cancel', inputManager.mode) : '✕'}</button>
      </div>
      <div class="modal-body">
        <div class="puzzle-stage">
          <div style="font-size:13.5px;color:var(--ink-secondary);text-align:center;" id="gear-subtitle">
            ${solved ? '✨ All three golden brass teeth are locked! Maple’s brambles have cleared outside.' : 'Point all three golden ▲ teeth straight up to lock your Brass Pin.'}
          </div>
          <div class="gear-row">
            ${[
              { idx: 0, title: 'Gear I', link: 'Turns I + II' },
              { idx: 1, title: 'Gear II', link: 'Turns II + III' },
              { idx: 2, title: 'Gear III', link: 'Turns III only' }
            ]
              .map(
                (g) => `
              <div class="gear-pod ${gears[g.idx] === 0 ? 'aligned' : ''}" id="gear-pod-${g.idx}">
                <strong style="font-size:13.5px;">${g.title}</strong>
                <div class="gear-wheel-wrap">
                  <div class="gear-clasp"></div>
                  ${makeGearSvg(g.idx)}
                </div>
                <span class="tag-pill">${g.link}</span>
                <button class="cozy-btn primary puzzle-ctrl-btn" id="btn-turn-gear-${g.idx}" ${solved ? 'disabled' : ''}>↻ Turn ${g.title}</button>
              </div>
            `
              )
              .join('')}
          </div>
          <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;justify-content:center;">
            <button class="cozy-btn puzzle-ctrl-btn" id="btn-gear-reset" ${solved ? 'disabled' : ''}>↺ Reset Gears</button>
            <button class="cozy-btn sage puzzle-ctrl-btn" id="btn-gear-done" style="display:${solved ? 'inline-flex' : 'none'};">${mapleRescued ? '🚪 Step Outside' : '✨ Step Outside to Maple'}</button>
          </div>
          <div class="puzzle-ctrl-hint">
            ${glyphHTML('move', inputManager.mode)} <span>Pick Gear</span>
            <span>·</span>
            ${glyphHTML('interact', inputManager.mode)} <span>Turn</span>
            <span>·</span>
            ${glyphHTML('cancel', inputManager.mode)} <span>Close</span>
          </div>
        </div>
      </div>
    `;

    card.querySelector('#btn-close-modal')?.addEventListener('click', () => this.closeModal());
    card.querySelector('#btn-gear-done')?.addEventListener('click', () => {
      this.closeModal();
      this.cb.onExitBuilding();
    });

    const gearLinks: number[][] = [
      [0, 1],
      [1, 2],
      [2]
    ];
    const highlightGear = (idx: number | null) => {
      const linked = idx !== null && !solved ? gearLinks[idx] ?? [] : [];
      for (let i = 0; i < 3; i++) {
        card.querySelector(`#gear-pod-${i}`)?.classList.toggle('linked-active', linked.includes(i));
      }
    };

    const syncGearUI = () => {
      for (let i = 0; i < 3; i++) {
        const svg = card.querySelector(`#gear-svg-${i}`) as HTMLElement | null;
        const pod = card.querySelector(`#gear-pod-${i}`) as HTMLElement | null;
        const btn = card.querySelector(`#btn-turn-gear-${i}`) as HTMLButtonElement | null;
        if (svg) svg.style.transform = `rotate(${visualDeg[i]}deg)`;
        if (pod) pod.classList.toggle('aligned', gears[i] === 0);
        if (btn) btn.disabled = solved;
      }
      const pill = card.querySelector('#gear-status-pill');
      const sub = card.querySelector('#gear-subtitle');
      const resetBtn = card.querySelector('#btn-gear-reset') as HTMLButtonElement | null;
      const doneBtn = card.querySelector('#btn-gear-done') as HTMLElement | null;
      if (pill) pill.textContent = solved ? '✓ Aligned' : `${gears.filter((v) => v === 0).length}/3 Up`;
      if (sub) {
        sub.textContent = solved
          ? mapleRescued
            ? '✨ Brass Pin locked and sails spinning smoothly in the valley breeze!'
            : '✨ Brass Pin locked! The sails caught the breeze and parted the brambles around Maple!'
          : 'Point all three golden ▲ teeth straight up to lock your Brass Pin.';
      }
      if (resetBtn) resetBtn.disabled = solved;
      if (doneBtn) doneBtn.style.display = solved ? 'inline-flex' : 'none';
      if (solved) {
        highlightGear(null);
        requestAnimationFrame(() => (doneBtn as HTMLButtonElement | null)?.focus());
      }
    };

    const turnGear = (idx: number) => {
      if (solved) return;
      cozyAudio.playGearClick();
      if (idx === 0) {
        gears[0] = (gears[0] + 1) % 4;
        gears[1] = (gears[1] + 1) % 4;
        visualDeg[0] += 90;
        visualDeg[1] += 90;
      } else if (idx === 1) {
        gears[1] = (gears[1] + 1) % 4;
        gears[2] = (gears[2] + 1) % 4;
        visualDeg[1] += 90;
        visualDeg[2] += 90;
      } else {
        gears[2] = (gears[2] + 1) % 4;
        visualDeg[2] += 90;
      }
      if (gears[0] === 0 && gears[1] === 0 && gears[2] === 0) {
        solved = true;
        this.cb.onSolveWindmillGears();
      }
      syncGearUI();
    };

    for (let i = 0; i < 3; i++) {
      const btn = card.querySelector(`#btn-turn-gear-${i}`);
      btn?.addEventListener('click', () => turnGear(i));
      btn?.addEventListener('focus', () => highlightGear(i));
      btn?.addEventListener('mouseenter', () => highlightGear(i));
    }
    card.querySelector('#btn-gear-reset')?.addEventListener('focus', () => highlightGear(null));
    card.querySelector('#btn-close-modal')?.addEventListener('focus', () => highlightGear(null));
    card.querySelector('#btn-gear-reset')?.addEventListener('click', () => {
      if (solved) return;
      cozyAudio.playClick();
      gears[0] = 2;
      gears[1] = 3;
      gears[2] = 1;
      visualDeg[0] = 180;
      visualDeg[1] = 270;
      visualDeg[2] = 90;
      syncGearUI();
    });

    bg.appendChild(card);
    this.modalLayerEl.appendChild(bg);
    if (!solved) {
      (card.querySelector('#btn-turn-gear-0') as HTMLButtonElement | null)?.focus();
      highlightGear(0);
    } else {
      (card.querySelector('#btn-gear-done') as HTMLButtonElement | null)?.focus();
    }
  }

  /**
   * Puzzle 4 (Puddles): Willow Creek Waterwheel Hydraulic Sluice Equilibrium!
   * Conserved 9L across 3 tanks [6, 1, 2] -> Goal [3, 3, 3] (golden waterline).
   * AHA twist: Pump I moves 2L (West -> Center), Pump II moves 1L (Center -> East), Pump III moves 1L (East -> West).
   */
  private renderWatermillSluiceModal(): void {
    const bg = this.createBackdrop();
    const card = document.createElement('div');
    card.className = 'modal-card';
    card.style.maxWidth = '640px';

    let solved = this.state.save.puzzles.sluiceBalanced;
    const puddlesRescued = Boolean(this.state.save.dogs.puddles?.rescued);
    const tanks: [number, number, number] = solved ? [3, 3, 3] : [6, 1, 2];

    card.innerHTML = `
      <div class="modal-header">
        <h2 class="pixel-title">💧 Sluice Pressure Console <span class="pause-pill" id="sluice-pill">${solved ? '✓ Balanced' : 'Target 3 · 3 · 3'}</span></h2>
        <button class="cozy-btn ghost" id="btn-close-modal">${inputManager.isGamepadMode() ? glyphHTML('cancel', inputManager.mode) : '✕'}</button>
      </div>
      <div class="modal-body">
        <div class="puzzle-stage">
          <div style="font-size:13.5px;color:var(--ink-secondary);text-align:center;" id="sluice-subtitle">
            ${solved ? '🪨 Creek water balanced! Stepping stones have risen to Puddles’s Island!' : 'Equalize all three creek basins to the golden 3L waterline.'}
          </div>
          <div class="sluice-row">
            ${['West Basin', 'Center Basin', 'East Basin']
              .map(
                (label, idx) => `
              <div class="sluice-tank-card ${tanks[idx] === 3 ? 'balanced' : ''}" id="sluice-card-${idx}">
                <strong style="font-size:13px;">${label}</strong>
                <span class="sluice-flow-badge" id="sluice-flow-${idx}"></span>
                <div class="sluice-tank">
                  <div class="sluice-water" id="sluice-water-${idx}" style="height:${(tanks[idx] / 6) * 100}%"></div>
                  <div class="sluice-target-line" title="Target 3L"></div>
                </div>
                <span class="tag-pill" id="sluice-val-${idx}">${tanks[idx]} / 6 L</span>
              </div>
            `
              )
              .join('')}
          </div>
          <div class="sluice-valve-grid">
            <button class="cozy-btn primary puzzle-ctrl-btn" id="btn-valve-0"><span>💧 West → Center</span><span class="sluice-valve-sub">Pour 2L</span></button>
            <button class="cozy-btn primary puzzle-ctrl-btn" id="btn-valve-1"><span>💧 Center → East</span><span class="sluice-valve-sub">Pour 1L</span></button>
            <button class="cozy-btn primary puzzle-ctrl-btn" id="btn-valve-2"><span>💧 East → West</span><span class="sluice-valve-sub">Pour 1L</span></button>
          </div>
          <div style="display:flex;gap:10px;align-items:center;justify-content:center;">
            <button class="cozy-btn puzzle-ctrl-btn" id="btn-sluice-reset" ${solved ? 'disabled' : ''}>↺ Reset Water</button>
            <button class="cozy-btn sage puzzle-ctrl-btn" id="btn-sluice-done" style="display:${solved ? 'inline-flex' : 'none'};">${puddlesRescued ? '🚪 Step Outside' : '🪨 Step Outside to Puddles'}</button>
          </div>
          <div class="puzzle-ctrl-hint">
            ${glyphHTML('move', inputManager.mode)} <span>Pick Valve</span>
            <span>·</span>
            ${glyphHTML('interact', inputManager.mode)} <span>Pour</span>
            <span>·</span>
            ${glyphHTML('cancel', inputManager.mode)} <span>Close</span>
          </div>
        </div>
      </div>
    `;

    card.querySelector('#btn-close-modal')?.addEventListener('click', () => this.closeModal());
    card.querySelector('#btn-sluice-done')?.addEventListener('click', () => {
      this.closeModal();
      this.cb.onExitBuilding();
    });

    const valveSpecs: { from: number; to: number; amt: number }[] = [
      { from: 0, to: 1, amt: 2 },
      { from: 1, to: 2, amt: 1 },
      { from: 2, to: 0, amt: 1 }
    ];

    const highlightValve = (valveIdx: number | null) => {
      const spec = valveIdx !== null && !solved ? valveSpecs[valveIdx] : null;
      for (let i = 0; i < 3; i++) {
        const cEl = card.querySelector(`#sluice-card-${i}`);
        const fEl = card.querySelector(`#sluice-flow-${i}`);
        const isSrc = spec !== null && spec.from === i;
        const isDst = spec !== null && spec.to === i;
        cEl?.classList.toggle('source-active', isSrc);
        cEl?.classList.toggle('target-active', isDst);
        if (fEl) {
          fEl.classList.remove('show-out', 'show-in');
          if (isSrc && spec) {
            fEl.textContent = `−${spec.amt}L ➔`;
            fEl.classList.add('show-out');
          } else if (isDst && spec) {
            fEl.textContent = `➔ +${spec.amt}L`;
            fEl.classList.add('show-in');
          } else {
            fEl.textContent = '';
          }
        }
      }
    };

    const syncSluiceUI = () => {
      for (let i = 0; i < 3; i++) {
        const wEl = card.querySelector(`#sluice-water-${i}`) as HTMLElement | null;
        const vEl = card.querySelector(`#sluice-val-${i}`);
        const cEl = card.querySelector(`#sluice-card-${i}`);
        if (wEl) wEl.style.height = `${(tanks[i] / 6) * 100}%`;
        if (vEl) vEl.textContent = `${tanks[i]} / 6 L`;
        if (cEl) cEl.classList.toggle('balanced', tanks[i] === 3);
      }
      const b0 = card.querySelector('#btn-valve-0') as HTMLButtonElement | null;
      const b1 = card.querySelector('#btn-valve-1') as HTMLButtonElement | null;
      const b2 = card.querySelector('#btn-valve-2') as HTMLButtonElement | null;
      if (b0) b0.disabled = solved || tanks[0] < 2 || tanks[1] > 4;
      if (b1) b1.disabled = solved || tanks[1] < 1 || tanks[2] > 5;
      if (b2) b2.disabled = solved || tanks[2] < 1 || tanks[0] > 5;

      const pill = card.querySelector('#sluice-pill');
      const sub = card.querySelector('#sluice-subtitle');
      const resetBtn = card.querySelector('#btn-sluice-reset') as HTMLButtonElement | null;
      const doneBtn = card.querySelector('#btn-sluice-done') as HTMLElement | null;
      if (pill) pill.textContent = solved ? '✓ Balanced' : `${tanks[0]} · ${tanks[1]} · ${tanks[2]}`;
      if (sub) {
        sub.textContent = solved
          ? '🪨 Creek water balanced! Stepping stones have risen to Puddles’s Island!'
          : 'Equalize all three creek basins to the golden 3L waterline.';
      }
      if (resetBtn) resetBtn.disabled = solved;
      if (doneBtn) doneBtn.style.display = solved ? 'inline-flex' : 'none';

      // Keep crisp visual focus + basin highlights locked on an enabled control!
      const activeEl = document.activeElement as HTMLElement | null;
      if (solved) {
        highlightValve(null);
        (doneBtn as HTMLButtonElement | null)?.focus();
      } else if (!activeEl || !card.contains(activeEl) || (activeEl instanceof HTMLButtonElement && activeEl.disabled)) {
        const buttons = [b0, b1, b2];
        const nextIdx = buttons.findIndex((b) => b && !b.disabled);
        if (nextIdx >= 0 && buttons[nextIdx]) {
          buttons[nextIdx]!.focus();
          highlightValve(nextIdx);
        } else {
          resetBtn?.focus();
          highlightValve(null);
        }
      } else {
        const focusedIdx = [b0, b1, b2].indexOf(activeEl as HTMLButtonElement);
        highlightValve(focusedIdx >= 0 ? focusedIdx : null);
      }
    };

    const runValve = (v: number) => {
      if (solved) return;
      if (v === 0 && tanks[0] >= 2 && tanks[1] <= 4) {
        tanks[0] -= 2;
        tanks[1] += 2;
      } else if (v === 1 && tanks[1] >= 1 && tanks[2] <= 5) {
        tanks[1] -= 1;
        tanks[2] += 1;
      } else if (v === 2 && tanks[2] >= 1 && tanks[0] <= 5) {
        tanks[2] -= 1;
        tanks[0] += 1;
      } else {
        return;
      }
      cozyAudio.playValveTurn();
      if (tanks[0] === 3 && tanks[1] === 3 && tanks[2] === 3) {
        solved = true;
        this.cb.onSolveWatermillSluice();
      }
      syncSluiceUI();
    };

    for (let i = 0; i < 3; i++) {
      const btn = card.querySelector(`#btn-valve-${i}`);
      btn?.addEventListener('click', () => runValve(i));
      btn?.addEventListener('focus', () => highlightValve(i));
      btn?.addEventListener('mouseenter', () => highlightValve(i));
    }
    card.querySelector('#btn-sluice-reset')?.addEventListener('focus', () => highlightValve(null));
    card.querySelector('#btn-close-modal')?.addEventListener('focus', () => highlightValve(null));
    card.querySelector('#btn-sluice-reset')?.addEventListener('click', () => {
      if (solved) return;
      cozyAudio.playClick();
      tanks[0] = 6;
      tanks[1] = 1;
      tanks[2] = 2;
      syncSluiceUI();
    });

    // Mount into DOM FIRST so initial .focus() and live basin highlights take effect immediately!
    bg.appendChild(card);
    this.modalLayerEl.appendChild(bg);
    syncSluiceUI();
  }

  /**
   * Diegetic Illustrated Clue Boards, Overlook Gazebo Brass Spyglass & Sanctuary Pack Scrapbook Wall
   */
  private renderClueBoardModal(topic: ClueBoardTopic): void {
    const bg = this.createBackdrop();
    const card = document.createElement('div');
    card.className = 'modal-card';
    card.style.maxWidth = '740px';

    const p = this.state.save.puzzles;
    const m = inputManager.mode;
    let title = '';
    let pill = '⏸ Paused';
    let innerHtml = '';

    if (topic === 'bakery_chalkboard') {
      title = '📋 Maren’s Hedge Maze Recipe';
      const solved = p.bakerySpiceProgress >= 3;
      const biscuitRescued = this.state.save.dogs.biscuit?.rescued;
      pill = solved ? '✓ Complete 3/3' : `Progress ${p.bakerySpiceProgress}/3`;
      innerHtml = `
        <div class="clue-board-panel">
          ${
            solved
              ? `<div style="background:#dff0d2;padding:10px 14px;text-align:center;font-size:17px;font-weight:700;color:#244024;">
                  ${biscuitRescued ? '✓ Recipe already complete — Biscuit is happily in your pack!' : '✓ All 3 spice pedestals are warm! Head to the north end of the Hedge Maze to befriend Biscuit!'}
                </div>`
              : `<div style="font-size:18px;line-height:1.45;color:var(--ink-secondary);text-align:center;">
                  Walk up to the three garden spice pedestals north of town and press ${glyphHTML('interact', m)} in exact baking order to coax shy <strong>Biscuit</strong> out:
                </div>`
          }
          <div class="clue-step-row">
            <div class="clue-step-tile ${p.bakerySpiceProgress >= 1 ? 'done' : ''}">
              <span style="font-size:34px;">🌾</span>
              <strong style="font-size:17px;">1. Golden Oats</strong>
              <span style="font-size:15px;color:var(--ink-secondary);">West Maze Alcove</span>
            </div>
            <span style="font-size:24px;color:var(--ink-muted);">→</span>
            <div class="clue-step-tile ${p.bakerySpiceProgress >= 2 ? 'done' : ''}">
              <span style="font-size:34px;">🍎</span>
              <strong style="font-size:17px;">2. Sweet Apple</strong>
              <span style="font-size:15px;color:var(--ink-secondary);">North-West Corner</span>
            </div>
            <span style="font-size:24px;color:var(--ink-muted);">→</span>
            <div class="clue-step-tile ${p.bakerySpiceProgress >= 3 ? 'done' : ''}">
              <span style="font-size:34px;">🍯</span>
              <strong style="font-size:17px;">3. Honey Clover</strong>
              <span style="font-size:15px;color:var(--ink-secondary);">East Maze Corner</span>
            </div>
          </div>
        </div>
      `;
    } else if (topic === 'singing_stones') {
      title = '📖 Jun’s Singing Stones Folio';
      const solved = p.runeProgress >= 4;
      const barnabyRescued = Boolean(this.state.save.dogs.barnaby?.rescued);
      pill = solved ? '✓ Awakened 4/4' : `Chimed ${p.runeProgress}/4`;
      innerHtml = `
        <div class="clue-board-panel">
          ${
            solved
              ? `<div style="background:#dff0d2;padding:10px 14px;text-align:center;font-size:17px;font-weight:700;color:#244024;">
                  ${barnabyRescued ? '✓ The Ancient Singing Stones are awakened — Barnaby is happily in your pack!' : '✓ All 4 Singing Stones are glowing! Head to Pine Ruins glade to befriend Barnaby!'}
                </div>`
              : `<div style="font-size:18px;line-height:1.45;color:var(--ink-secondary);text-align:center;">
                  Across ${this.state.save.bridgeRepaired ? '<strong>Suspicion Bridge</strong>' : 'the Covered Bridge'} in <strong>Pine Ruins</strong>, press ${glyphHTML('interact', m)} at the four Standing Stones from lowest tone to highest — matching the mossy pebble rings around each base:
                </div>`
          }
          <div class="clue-step-row">
            ${[
              { n: 1, icon: '🌙', name: 'Moon', pebbles: '1 pebble · Low C' },
              { n: 2, icon: '🌿', name: 'Leaf', pebbles: '2 pebbles · Mid E' },
              { n: 3, icon: '☀️', name: 'Sun', pebbles: '3 pebbles · High G' },
              { n: 4, icon: '⭐', name: 'Star', pebbles: '4 pebbles · Bright C' }
            ]
              .map(
                (s) => `
              <div class="clue-step-tile ${p.runeProgress >= s.n ? 'done' : ''}">
                <span style="font-size:32px;">${s.icon}</span>
                <strong style="font-size:17px;">${s.n}. ${s.name}</strong>
                <span style="font-size:14.5px;color:var(--ink-secondary);">${s.pebbles}</span>
              </div>
            `
              )
              .join('')}
          </div>
        </div>
      `;
    } else if (topic === 'ridge_sketch') {
      title = '🗺️ Bramble Ridge Survey Sketch';
      const pippinRescued = Boolean(this.state.save.dogs.pippin?.rescued);
      pill = p.ridgeTunnelDug ? '✓ Open' : 'Teamwork Clue';
      innerHtml = `
        <div class="clue-board-panel">
          ${
            p.ridgeTunnelDug
              ? `<div style="background:#dff0d2;padding:10px 14px;text-align:center;font-size:17px;font-weight:700;color:#244024;">
                  ${pippinRescued ? '✓ Root Burrow opened — Pippin is happily part of your pack!' : '✓ Root Burrow is wide open! Visit Bramble Ridge Hollow to befriend Pippin!'}
                </div>`
              : `<div style="font-size:18px;line-height:1.45;color:var(--ink-secondary);text-align:center;">
                  A heavy thorny root guards <strong>Pippin’s Burrow</strong> on Bramble Ridge — linked underground to the nearby <strong>Mossy Counterweight Slab</strong>!
                </div>`
          }
          <div class="clue-step-row">
            <div class="clue-step-tile ${p.ridgeTunnelDug ? 'done' : ''}" style="min-width:240px;">
              <span style="font-size:34px;">🐾</span>
              <strong style="font-size:17px;">Step 1 · Hold the Slab</strong>
              <span style="font-size:15px;color:var(--ink-secondary);">Stand on the Mossy Slab, OR park your pack on it with ${glyphHTML('packWait', m)} Stay</span>
            </div>
            <span style="font-size:24px;color:var(--ink-muted);">⟶</span>
            <div class="clue-step-tile ${p.ridgeTunnelDug ? 'done' : ''}" style="min-width:210px;flex:1;">
              <span style="font-size:34px;">🕳️</span>
              <strong style="font-size:17px;">Step 2 · Dig the Burrow</strong>
              <span style="font-size:15px;color:var(--ink-secondary);">While the golden vine glows, press ${glyphHTML('interact', m)} so Bramble clears the roots!</span>
            </div>
          </div>
        </div>
      `;
    } else if (topic === 'starlight_chart') {
      title = '✨ Starlight Constellation Chart';
      const solved = p.lakeLanternProgress >= 4;
      const mochiRescued = Boolean(this.state.save.dogs.mochi?.rescued);
      pill = solved ? '✓ Complete 4/4' : `Lit ${p.lakeLanternProgress}/4`;
      innerHtml = `
        <div class="clue-board-panel night">
          ${
            solved
              ? `<div style="background:#366357;padding:10px 14px;text-align:center;font-size:17px;font-weight:700;color:#fff7e2;">
                  ${mochiRescued ? '✓ Starlight Constellation woven — Mochi is happily in your pack!' : '✓ All 4 Star Lanterns are shining! Head to Starlight Lake Cove to befriend Mochi!'}
                </div>`
              : `<div style="font-size:17.5px;line-height:1.45;text-align:center;color:#e5dbc4;">
                  Press ${glyphHTML('interact', m)} at the four shore lanterns around <strong>Starlight Lake</strong> in celestial order to weave the golden constellation for <strong>Mochi</strong>:
                </div>`
          }
          <svg viewBox="0 0 480 215" style="width:100%;max-width:520px;margin:0 auto;display:block;background:#1a223b;">
            <ellipse cx="240" cy="112" rx="115" ry="64" fill="#253f61" opacity="0.82" />
            <text x="240" y="116" text-anchor="middle" font-size="12" fill="#89b8d9" opacity="0.85">Starlight Lake</text>
            <polyline points="104,64 222,38 380,96 164,172" fill="none" stroke="#ffd27d" stroke-width="2.5" stroke-dasharray="6 5" opacity="0.88" />
            <circle cx="104" cy="64" r="20" fill="${p.lakeLanternProgress >= 1 ? '#5aa37e' : '#323f68'}" />
            <text x="104" y="70" text-anchor="middle" font-size="18" fill="#fff7e2">☽</text>
            <text x="104" y="100" text-anchor="middle" font-size="13.5" fill="#f3e6cc">1. NW Crescent</text>

            <circle cx="222" cy="38" r="20" fill="${p.lakeLanternProgress >= 2 ? '#5aa37e' : '#323f68'}" />
            <text x="222" y="44" text-anchor="middle" font-size="18" fill="#fff7e2">✦</text>
            <text x="222" y="74" text-anchor="middle" font-size="13.5" fill="#f3e6cc">2. North Twin Star</text>

            <circle cx="380" cy="96" r="20" fill="${p.lakeLanternProgress >= 3 ? '#5aa37e' : '#323f68'}" />
            <text x="380" y="102" text-anchor="middle" font-size="18" fill="#fff7e2">🌿</text>
            <text x="380" y="132" text-anchor="middle" font-size="13.5" fill="#f3e6cc">3. East Willow Star</text>

            <circle cx="164" cy="172" r="20" fill="${p.lakeLanternProgress >= 4 ? '#5aa37e' : '#323f68'}" />
            <text x="164" y="178" text-anchor="middle" font-size="18" fill="#fff7e2">🌕</text>
            <text x="164" y="206" text-anchor="middle" font-size="13.5" fill="#f3e6cc">4. SW Full Moon</text>
          </svg>
        </div>
      `;
    } else if (topic === 'spyglass') {
      title = '🔭 Overlook Gazebo Spyglass';
      const rescued = this.state.getRescuedDogs().length;
      pill = `${rescued}/${DOG_DEFS.length} Pack`;
      const zones: ZoneId[] = ['sanctuary', 'village', 'orchard', 'creek', 'ridge', 'woods', 'lake'];
      const cards = zones
        .map((z) => {
          const dogsInZone = DOG_DEFS.filter((d) => d.strayZone === z);
          const relicsLeft = RELIC_DEFS.filter((r) => r.zone === z && !this.state.save.foundRelics.includes(r.id)).length;
          const dogLines = dogsInZone
            .map((d) => {
              const st = this.state.save.dogs[d.id];
              return st.rescued
                ? `<span>✓ ${st.name} rescued</span>`
                : `<span>🐾 ${d.defaultName}: ${this.state.getPuzzleProgressLabel(d.id)}</span>`;
            })
            .join('');
          return `
            <div class="spyglass-biome">
              <strong style="font-size:16px;">${ZONE_LABELS[z]}${z === 'woods' && this.state.save.bridgeRepaired ? ' · Suspicion Bridge' : ''}</strong>
              <div style="font-size:14.5px;color:var(--ink-secondary);display:flex;flex-direction:column;gap:4px;">
                ${dogLines || '<span>Peaceful meadow</span>'}
                <span>🏺 ${relicsLeft > 0 ? `${relicsLeft} relic${relicsLeft > 1 ? 's' : ''} hidden` : 'All relics found ✓'}</span>
              </div>
            </div>
          `;
        })
        .join('');
      innerHtml = `
        <div class="clue-board-panel">
          <div style="font-size:17px;color:var(--ink-secondary);text-align:center;">
            From the high stone gazebo, the whole sunlit valley stretches below you:
          </div>
          <div class="spyglass-grid">${cards}</div>
        </div>
      `;
    } else {
      // Sanctuary Pack Scrapbook Wall (Authentic Home Keepsake Wall — zero redundant Binder buttons!)
      title = '🖼️ Sanctuary Pack Scrapbook';
      const rescuedDogs = this.state.getRescuedDogs();
      const matchedCount = Object.values(this.state.save.villagers).filter((v) => Boolean(v.matchedDogId)).length;
      const visited = this.state.save.visitedBuildings ?? [];
      pill = `Day ${this.state.save.day}`;
      innerHtml = `
        <div class="clue-board-panel">
          <div class="badge-row" style="justify-content:center;">
            <span class="tag-pill" style="padding:6px 12px;">🐾 Pack: <strong>${rescuedDogs.length}/${DOG_DEFS.length}</strong></span>
            <span class="tag-pill" style="padding:6px 12px;">💛 Forever Homes: <strong>${matchedCount}/${VILLAGER_DEFS.length}</strong></span>
            <span class="tag-pill" style="padding:6px 12px;">🏺 Museum: <strong>${this.state.save.donatedRelics.length}/${RELIC_DEFS.length}</strong></span>
            <span class="tag-pill" style="padding:6px 12px;">🎾 Fetches: <strong>${this.state.save.fetchCount}</strong></span>
            <span class="tag-pill" style="padding:6px 12px;">🔥 Best Streak: <strong>${this.state.save.bestFetchStreak ?? 0}</strong></span>
            <span class="tag-pill" style="padding:6px 12px;">🧁 Batches Baked: <strong>${this.state.save.bakedCount ?? 0}</strong></span>
            <span class="tag-pill" style="padding:6px 12px;">🏕️ Bonfires: <strong>${this.state.save.bonfireHeldCount}</strong></span>
          </div>
          <div class="clue-step-row">
            ${rescuedDogs
              .map((d) => {
                const st = this.state.save.dogs[d.id];
                return `
                  <div class="clue-step-tile" style="min-width:118px;padding:10px;">
                    <img src="./assets/sprites/${d.spriteId}.webp" style="width:58px;height:58px;object-fit:contain;image-rendering:pixelated;" />
                    <strong style="font-size:15px;">${st.name}</strong>
                    <span style="display:inline-flex;gap:2px;">${pxHearts(st.hearts, 13)}</span>
                  </div>
                `;
              })
              .join('')}
          </div>
          <div style="font-size:15px;color:var(--ink-secondary);text-align:center;">
            Buildings visited (${visited.length}/${BUILDING_DEFS.length}): ${BUILDING_DEFS.map((b) => `<span style="opacity:${visited.includes(b.id) ? 1 : 0.3};" title="${b.name}">${b.icon}</span>`).join('  ')} · Tip: Press ${glyphHTML('treat', m)} to toss treats & ${glyphHTML('fetch', m)} to play Fetch!
          </div>
        </div>
      `;
    }

    card.innerHTML = `
      <div class="modal-header">
        <h2 class="pixel-title">${title} <span class="pause-pill">${pill}</span></h2>
        <button class="cozy-btn ghost" id="btn-close-modal">${inputManager.isGamepadMode() ? glyphHTML('cancel', m) : '✕'}</button>
      </div>
      <div class="modal-body">
        ${innerHtml}
        <div style="display:flex;justify-content:flex-end;gap:8px;">
          <button class="cozy-btn primary" id="btn-clue-ok">${inputManager.isGamepadMode() ? `${glyphHTML('cancel', m)} ` : ''}Close</button>
        </div>
      </div>
    `;
    card.querySelector('#btn-close-modal')?.addEventListener('click', () => this.closeModal());
    card.querySelector('#btn-clue-ok')?.addEventListener('click', () => this.closeModal());

    bg.appendChild(card);
    this.modalLayerEl.appendChild(bg);
  }
}
