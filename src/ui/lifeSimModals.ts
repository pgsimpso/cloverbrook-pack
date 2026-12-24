import {
  ALL_MYSTERY_ARTIFACTS,
  COASTAL_DOGS,
  CreekCatchDef,
  EXPEDITION_CONFIG,
  EXPEDITION_CONSUMABLES,
  FestivalDef,
  GEAR_ITEMS,
  GEAR_TIERS,
  getBirthdayVillager,
  getDisplayName,
  getFestivalForDate,
  getGiftTaste,
  MUSEUM_MILESTONES,
  MYSTERY_CONTAINERS,
  PROCESSING_STATIONS,
  RESTORATION_BUNDLES,
  SEASON_DATA_MAP,
  SECRET_NOTES,
  SKILL_DEFS,
  SKILL_XP_THRESHOLDS,
  SUNBEAM_ISLE_CONFIG,
  VILLAGER_SCHEDULES,
  YARD_GRID_CONFIG
} from '../data/dataRegistry';
import { ANVIL_CURIO_LORE, INGREDIENTS, TREAT_RECIPES, VILLAGER_DEFS } from '../data/gameData';
import {
  ConsumableId,
  DogTalent,
  GearId,
  IngredientId,
  MysteryContainerId,
  ProcessingStationId,
  SkillId,
  TreatId,
  YardDecorId,
  YardGroundStyle
} from '../data/types';
import { GameStateManager } from '../game/gameState';
import {
  CreekSkimmingEngine,
  ExpeditionPathKind,
  generateExpeditionGlade,
  getMorningHubReport,
  getMuseumTotalDonated,
  getNextEligibleHeartEvent,
  hasSkillPerk,
  isBundleComplete,
  isYardTileReserved,
  pickCreekCatch
} from '../game/lifeSimSystems';
import { cozyAudio } from '../audio/cozyAudio';
import { glyphHTML, inputManager } from '../engine/gamepadInput';

export interface LifeSimModalHost {
  state: GameStateManager;
  pushToast: (msg: string) => void;
  closeModal: () => void;
  rerender: () => void;
  onRewardEarned: (kind: 'warmth' | 'renown', amount: number, sx?: number, sy?: number) => void;
  createStationShell: (
    titleHtml: string,
    pillHtml: string,
    maxWidth?: string
  ) => { bg: HTMLDivElement; card: HTMLDivElement; body: HTMLDivElement };
  hasCreekMasterBuff?: () => boolean;
}

// Persistent ephemeral UI state for active interactive modals
let yardCursorCol = 5;
let yardCursorRow = 1;
let yardMoveSource: { col: number; row: number } | null = null;
let yardBrushStyle: YardGroundStyle | null = null;
let expMode: 'pine_hollows' | 'starlight_endless' = 'pine_hollows';
let expGlade = 1;
let expStreak = 0;
let expSafeReturned = false;
let expLog: string[] = [];

// Ephemeral state for active Heart Event beats
let heartBeatKey = '';
let heartBeatIdx = 0;
let heartChoiceMade: { reply: string; mood: 'neutral' | 'happy' | 'blush' | 'excited' } | null = null;

// Ephemeral state for active Festival micro-game
let festStateKey = '';
let festEggOpened: number[] = [];
let festEggTargets: number[] = [];
let festGrangePicks: string[] = [];
let festFetchHits = 0;
let festFetchRemaining = 0;
let festFetchActiveTarget = -1;
let festDoneScore: number | null = null;

// Track active Creek Skimming finish guard so main.ts can query before retry!
let creekSkimReadyForRetryAt = 0;
export function canRetryCreekSkimmingNow(): boolean {
  return performance.now() >= creekSkimReadyForRetryAt;
}

export function resetExpeditionUi(mode: 'pine_hollows' | 'starlight_endless', startGlade = 1): void {
  expMode = mode;
  expGlade = startGlade;
  expStreak = 0;
  expSafeReturned = false;
  expLog = [];
}

export function toggleYardGridFocusPane(modalRoot: HTMLElement): boolean {
  const inspector = modalRoot.querySelector('#yard-inspector') as HTMLElement | null;
  if (!inspector) return false;
  const active = document.activeElement as HTMLElement | null;
  if (active && inspector.contains(active)) {
    const tileBtn = modalRoot.querySelector(
      `[data-yard-col="${yardCursorCol}"][data-yard-row="${yardCursorRow}"]`
    ) as HTMLElement | null;
    tileBtn?.focus();
    return true;
  }
  const firstAction = inspector.querySelector('button:not([disabled])') as HTMLElement | null;
  if (firstAction) {
    firstAction.focus();
    return true;
  }
  return false;
}

export function stepBackFromYardInspector(modalRoot: HTMLElement): boolean {
  const inspector = modalRoot.querySelector('#yard-inspector') as HTMLElement | null;
  const active = document.activeElement as HTMLElement | null;
  if (inspector && active && inspector.contains(active)) {
    const tileBtn = modalRoot.querySelector(
      `[data-yard-col="${yardCursorCol}"][data-yard-row="${yardCursorRow}"]`
    ) as HTMLElement | null;
    if (tileBtn) {
      tileBtn.focus();
      return true;
    }
  }
  return false;
}

export function wireHoverTickOnCards(container: HTMLElement): void {
  const targets = container.querySelectorAll<HTMLElement>(
    '.polaroid-card, .sd-inv-slot, .yard-grid-tile, .cozy-btn:not(:disabled)'
  );
  targets.forEach((el) => {
    el.addEventListener('pointerenter', () => cozyAudio.playHoverTick());
  });
}

// ── PHASE 1: MORNING VALLEY RADIO ────────────────────────────────────────────

export function renderMorningBulletinModal(host: LifeSimModalHost): void {
  const save = host.state.save;
  const report = getMorningHubReport(save);
  const sMeta = SEASON_DATA_MAP[report.season];
  const bdayVil = report.birthdayId ? VILLAGER_DEFS.find((v) => v.id === report.birthdayId) : null;

  // Gather any neighbors who have an opt-in Heart Story invitation waiting!
  const invitations: string[] = [];
  for (const vDef of VILLAGER_DEFS) {
    const ev = getNextEligibleHeartEvent(save, vDef.id);
    if (ev) {
      invitations.push(`💛 <strong>${vDef.name}</strong> would love to share “${ev.title}” (${ev.hearts}♥) — chat with them whenever you’re ready!`);
    }
  }

  const { body } = host.createStationShell(
    `📻 Morning Valley Radio`,
    `Year ${report.year} · ${sMeta.label} Day ${report.day}/28`,
    '740px'
  );

  body.innerHTML = `
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:10px;">
      <div class="polaroid-card" style="gap:6px;">
        <div style="font-size:12px;font-weight:700;color:var(--ink-muted);">WEATHER FORECAST</div>
        <div style="font-size:18px;font-weight:700;">Today: ${report.weatherToday === 'rain' ? '🌧️ Gentle Rain' : report.weatherToday === 'snow' ? '❄️ Soft Snowfall' : '☀️ Sunny Meadow'}</div>
        <div style="font-size:15px;color:var(--ink-secondary);">Tomorrow: <strong>${report.weatherTomorrow === 'rain' ? '🌧️ Rain Expected' : report.weatherTomorrow === 'snow' ? '❄️ Snow Expected' : '☀️ Clear & Sunny'}</strong></div>
        <div style="font-size:12.5px;color:var(--ink-muted);">${report.weatherTomorrow === 'rain' ? 'Rain wakes up extra creek ripples & rain-loving strays!' : report.weatherTomorrow === 'snow' ? 'Crisp snowflakes drift across Cloverbrook’s winter garlands!' : 'Great drying weather for trails & meadow forage.'}</div>
      </div>
      <div class="polaroid-card" style="gap:6px;">
        <div style="font-size:12px;font-weight:700;color:var(--ink-muted);">DAILY TAIL-WAG LUCK</div>
        <div style="font-size:18px;font-weight:700;">${report.luckTier.icon} ${report.luckTier.label}</div>
        <div style="font-size:13.5px;color:var(--ink-secondary);">${report.luckTier.desc}</div>
        <div class="tag-pill" style="align-self:flex-start;">Luck ×${report.dailyLuck.toFixed(2)}</div>
      </div>
    </div>

    <div class="sd-station-note" style="flex-direction:column;align-items:flex-start;gap:4px;">
      <strong>🎙️ ${report.broadcast.title}</strong>
      <span>${report.broadcast.tip}</span>
    </div>

    ${
      invitations.length > 0
        ? `<div class="sd-station-note" style="flex-direction:column;align-items:flex-start;gap:4px;background:#fff4cc;border-color:#d8a33a;">
             <strong>💌 Clover Post Story Invitations</strong>
             ${invitations.map((line) => `<span>${line}</span>`).join('')}
           </div>`
        : ''
    }

    ${
      report.todayFestival
        ? `<div class="sd-station-note" style="background:#ffe7ba;border-color:#d98a2b;">
             <span>${report.todayFestival.icon} <strong>Festival Today: ${report.todayFestival.name}!</strong> Head to Cloverbrook Town Square to join the festivities!</span>
           </div>`
        : report.tomorrowFestival
          ? `<div class="sd-station-note"><span>📅 Tomorrow is <strong>${report.tomorrowFestival.icon} ${report.tomorrowFestival.name}</strong> in Cloverbrook Square!</span></div>`
          : ''
    }
    ${
      bdayVil
        ? `<div class="sd-station-note" style="background:#ffdbe6;"><span>🎂 <strong>Happy Birthday, ${bdayVil.name}!</strong> Any gift you bring them today earns <strong>8× friendship!</strong></span></div>`
        : ''
    }
    ${
      report.drowsyMorning
        ? `<div class="sd-station-note" style="background:#f9dec4;"><span>😴 Sleepy morning after staying past 2:00 AM — sip <strong>Sanctuary Hearth Clover Tea</strong> right next door for instant +45 ⚡ Energy!</span></div>`
        : ''
    }
    ${
      report.lastMorningChoreNote
        ? `<div class="sd-station-note" style="background:#dcf2ca;"><span>${report.lastMorningChoreNote}</span></div>`
        : ''
    }

    <div style="display:flex;justify-content:flex-end;">
      <button class="cozy-btn primary" id="btn-bulletin-ok">✓ Ready for the Trail</button>
    </div>
  `;
  body.querySelector('#btn-bulletin-ok')?.addEventListener('click', () => host.closeModal());
}

// ── PHASE 1 & 2: SANCTUARY HOLLOW YARD ARRANGER (CONTROLLER + DRAG POLISHED) ─

const GROUND_SHORT_LABELS: Record<YardGroundStyle, string> = {
  meadow: '🟩 Grass',
  stone_path: '🪨 Stone Path',
  cedar_deck: '🪵 Cedar Deck',
  clover_bed: '🍀 Clover Bed'
};

export function renderYardGridModal(host: LifeSimModalHost): void {
  const save = host.state.save;
  const readyMachines = Object.values(save.yardTiles).filter(
    (t) => t.objectKind === 'machine' && t.job && t.job.remainingMinutes <= 0
  );

  const { body } = host.createStationShell(
    `🏡 Arrange Sanctuary Yard`,
    `⚡ Energy ${Math.round(save.pep)}/${save.maxPep} · ✨ ${save.warmth}`,
    '880px'
  );

  const topBar = document.createElement('div');
  topBar.className = 'sd-station-note';
  topBar.style.cssText = 'justify-content:space-between;flex-wrap:wrap;gap:8px;';
  topBar.innerHTML = `<span>Select any yard tile to clear twigs, paint cobblestone/cedar paths, or place & move stations.</span>`;

  if (readyMachines.length > 0) {
    const colAll = document.createElement('button');
    colAll.className = 'cozy-btn primary';
    colAll.dataset.focusKey = 'yard-collect-all';
    colAll.textContent = `✨ Collect All Ready (${readyMachines.length})`;
    colAll.addEventListener('click', () => {
      let totalW = 0;
      for (const m of readyMachines) {
        const res = host.state.collectYardMachine(m.col, m.row);
        if (res.ok) totalW += res.warmth;
      }
      if (totalW > 0) {
        cozyAudio.playRescueFanfare();
        host.onRewardEarned('warmth', totalW);
        host.pushToast(`✨ Collected ${readyMachines.length} finished batches! (+${totalW} ✨)`);
      }
      host.rerender();
    });
    topBar.appendChild(colAll);
  }
  body.appendChild(topBar);

  // Brush-paint toolbar (great for mouse dragging!)
  const brushBar = document.createElement('div');
  brushBar.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;align-items:center;';
  brushBar.innerHTML = `<span style="font-size:12.5px;font-weight:700;color:var(--ink-secondary);">🖌️ Quick Path Brush:</span>`;
  const offBrush = document.createElement('button');
  offBrush.className = `cozy-btn ${yardBrushStyle === null ? 'sage' : ''}`;
  offBrush.style.cssText = 'padding:4px 9px;font-size:12px;';
  offBrush.textContent = '👆 Inspect';
  offBrush.addEventListener('click', () => {
    yardBrushStyle = null;
    host.rerender();
  });
  brushBar.appendChild(offBrush);
  for (const gs of YARD_GRID_CONFIG.groundStyles) {
    const b = document.createElement('button');
    b.className = `cozy-btn ${yardBrushStyle === gs.id ? 'primary' : ''}`;
    b.style.cssText = 'padding:4px 9px;font-size:12px;';
    b.textContent = `${GROUND_SHORT_LABELS[gs.id as YardGroundStyle]}${gs.costWarmth ? ` (${gs.costWarmth} ✨)` : ''}`;
    b.addEventListener('click', () => {
      yardBrushStyle = yardBrushStyle === gs.id ? null : (gs.id as YardGroundStyle);
      host.rerender();
    });
    brushBar.appendChild(b);
  }
  body.appendChild(brushBar);

  const layout = document.createElement('div');
  layout.style.cssText = 'display:grid;grid-template-columns:1.35fr 1fr;gap:12px;align-items:start;';

  // Tile Inspector panel (updated LIVE on focus/selection without destroying the 96-button grid!)
  const side = document.createElement('div');
  side.id = 'yard-inspector';
  side.className = 'polaroid-card';
  side.style.cssText = 'gap:8px;';

  const gridWrap = document.createElement('div');
  gridWrap.style.cssText = `display:grid;grid-template-columns:repeat(${YARD_GRID_CONFIG.cols},1fr);gap:3px;background:#593318;padding:6px;border-radius:6px;user-select:none;`;

  let pointerDragging = false;
  window.addEventListener('pointerup', () => {
    pointerDragging = false;
  }, { once: false });

  const updateInspector = () => {
    const curTile = save.yardTiles[`${yardCursorCol},${yardCursorRow}`];
    const reserved = isYardTileReserved(yardCursorCol, yardCursorRow);
    const invEntries = Object.entries(save.yardInventory).filter(([, q]) => q > 0);
    const objLabel = reserved
      ? '🏡 Sanctuary Landmark Spot'
      : curTile.debris
        ? `Debris: ${getDisplayName(curTile.debris)}`
        : curTile.objectId
          ? `${curTile.objectKind === 'machine' ? 'Station' : 'Decor'}: ${getDisplayName(curTile.objectId)}`
          : `Open Tile (${GROUND_SHORT_LABELS[curTile.ground]})`;

    side.innerHTML = `
      <strong style="font-size:15.5px;">Tile (${yardCursorCol + 1}, ${yardCursorRow + 1})</strong>
      <div style="font-size:13px;color:var(--ink-secondary);">${objLabel}</div>
      <div id="yard-tile-actions" style="display:flex;flex-direction:column;gap:6px;"></div>
    `;
    const actBox = side.querySelector('#yard-tile-actions') as HTMLDivElement;

    const addActBtn = (label: string, cls: string, key: string, fn: () => void) => {
      const b = document.createElement('button');
      b.className = `cozy-btn ${cls}`;
      b.dataset.focusKey = key;
      b.style.justifyContent = 'center';
      b.textContent = label;
      b.addEventListener('click', fn);
      actBox.appendChild(b);
    };

    if (reserved) {
      const msg = document.createElement('div');
      msg.style.cssText = 'font-size:12.5px;color:var(--ink-muted);';
      msg.textContent = 'Kept clear for your fixed Sanctuary landmarks, bench, and cottage path.';
      actBox.appendChild(msg);
      return;
    }

    if (curTile.debris) {
      const def = YARD_GRID_CONFIG.debrisTypes.find((d) => d.id === curTile.debris);
      addActBtn(
        `${def?.icon ?? '🌿'} Clear ${def?.name ?? getDisplayName(curTile.debris)} (-${def?.pepCost ?? 4} ⚡)`,
        'primary',
        'yard-act-clear',
        () => {
          const res = host.state.clearYardDebris(yardCursorCol, yardCursorRow);
          host.pushToast(res.msg);
          if (res.ok) {
            cozyAudio.playHeartChime();
            host.onRewardEarned('warmth', res.warmth);
          }
          host.rerender();
        }
      );
    } else if (curTile.objectKind !== 'none' && curTile.objectId) {
      if (curTile.objectKind === 'machine') {
        if (curTile.job && curTile.job.remainingMinutes <= 0) {
          addActBtn('✨ Collect Ready Batch!', 'primary', 'yard-act-collect', () => {
            const res = host.state.collectYardMachine(yardCursorCol, yardCursorRow);
            host.pushToast(res.msg);
            if (res.ok) {
              cozyAudio.playRescueFanfare();
              host.onRewardEarned('warmth', res.warmth);
            }
            host.rerender();
          });
        } else if (!curTile.job) {
          const st = PROCESSING_STATIONS.find((s) => s.id === curTile.objectId);
          for (const rec of st?.recipes ?? []) {
            const reqSummary = Object.entries(rec.input)
              .map(([ingId, qty]) => `${qty}× ${getDisplayName(ingId)}`)
              .join(' + ');
            addActBtn(`${st?.icon ?? '🍯'} ${getDisplayName(rec.outputTreat)} (${reqSummary})`, 'primary', `yard-rec-${rec.id}`, () => {
              const res = host.state.startYardMachine(yardCursorCol, yardCursorRow, rec.id);
              host.pushToast(res.msg);
              if (res.ok) cozyAudio.playHeartChime();
              host.rerender();
            });
          }
        } else {
          const info = document.createElement('div');
          info.className = 'tag-pill';
          info.textContent = `⏳ Ready in ${Math.ceil(curTile.job.remainingMinutes)}m (or overnight)`;
          actBox.appendChild(info);
        }
      }
      addActBtn(
        yardMoveSource ? '✕ Cancel Move' : '↔ Move Object (then pick tile)',
        '',
        'yard-act-move',
        () => {
          yardMoveSource = yardMoveSource ? null : { col: yardCursorCol, row: yardCursorRow };
          host.rerender();
        }
      );
      addActBtn('📦 Store in Yard Bag', 'ghost', 'yard-act-store', () => {
        yardMoveSource = null;
        const res = host.state.removeYardObject(yardCursorCol, yardCursorRow);
        host.pushToast(res.msg);
        host.rerender();
      });
    } else {
      const gRow = document.createElement('div');
      gRow.style.cssText = 'display:grid;grid-template-columns:1fr 1fr;gap:5px;';
      for (const gs of YARD_GRID_CONFIG.groundStyles) {
        const gb = document.createElement('button');
        gb.className = `cozy-btn ${curTile.ground === gs.id ? 'sage' : ''}`;
        gb.dataset.focusKey = `yard-ground-${gs.id}`;
        gb.style.cssText = 'font-size:12px;padding:5px 6px;justify-content:center;';
        gb.textContent = `${GROUND_SHORT_LABELS[gs.id as YardGroundStyle]}${gs.costWarmth ? ` (${gs.costWarmth} ✨)` : ''}`;
        gb.addEventListener('click', () => {
          const res = host.state.paintYardGround(yardCursorCol, yardCursorRow, gs.id as YardGroundStyle);
          host.pushToast(res.msg);
          if (res.ok) cozyAudio.playClick();
          host.rerender();
        });
        gRow.appendChild(gb);
      }
      actBox.appendChild(gRow);

      if (invEntries.length > 0) {
        for (const [itemId, qty] of invEntries) {
          addActBtn(`🏡 Place ${getDisplayName(itemId)} (×${qty})`, 'primary', `yard-place-${itemId}`, () => {
            const res = host.state.placeYardObject(yardCursorCol, yardCursorRow, itemId);
            host.pushToast(res.msg);
            if (res.ok) cozyAudio.playHeartChime();
            host.rerender();
          });
        }
      } else {
        const hint = document.createElement('div');
        hint.style.cssText = 'font-size:12.5px;color:var(--ink-muted);';
        hint.textContent = 'Craft Artisan Stations & Yard Decor at Toby’s Yard Workshop to place here!';
        actBox.appendChild(hint);
      }
    }
  };

  const applyTileSelectionClasses = () => {
    gridWrap.querySelectorAll<HTMLButtonElement>('button[data-yard-col]').forEach((b) => {
      const bc = Number(b.dataset.yardCol);
      const br = Number(b.dataset.yardRow);
      b.classList.toggle('yard-tile-selected', bc === yardCursorCol && br === yardCursorRow);
      b.classList.toggle('yard-tile-move-src', Boolean(yardMoveSource && yardMoveSource.col === bc && yardMoveSource.row === br));
    });
  };

  for (let r = 0; r < YARD_GRID_CONFIG.rows; r++) {
    for (let c = 0; c < YARD_GRID_CONFIG.cols; c++) {
      const t = save.yardTiles[`${c},${r}`];
      const reserved = isYardTileReserved(c, r);
      const bg = reserved
        ? '#7ca161'
        : t.ground === 'stone_path'
          ? '#cbbba0'
          : t.ground === 'cedar_deck'
            ? '#c98549'
            : t.ground === 'clover_bed'
              ? '#79c264'
              : '#92bf6b';
      let glyph = '';
      if (reserved) {
        glyph = '·';
      } else if (t.debris) {
        glyph = YARD_GRID_CONFIG.debrisTypes.find((d) => d.id === t.debris)?.icon ?? '🌿';
      } else if (t.objectKind === 'machine' && t.objectId) {
        const st = PROCESSING_STATIONS.find((s) => s.id === t.objectId);
        glyph = t.job && t.job.remainingMinutes <= 0 ? '✨' : st?.icon ?? '🍯';
      } else if (t.objectKind === 'decor' && t.objectId) {
        glyph =
          YARD_GRID_CONFIG.decorItems.find((d) => d.id === t.objectId)?.icon ??
          (t.objectId === 'isle_hammock' ? '🌴' : '🏡');
      }
      const btn = document.createElement('button');
      btn.className = 'cozy-btn yard-grid-tile';
      btn.dataset.yardCol = String(c);
      btn.dataset.yardRow = String(r);
      btn.dataset.focusKey = `yard-tile-${c}-${r}`;
      btn.style.cssText = `padding:0;height:34px;min-width:0;justify-content:center;font-size:15px;background:${bg};`;
      btn.textContent = glyph;
      btn.title = reserved ? `Sanctuary Landmark (${c + 1},${r + 1})` : `Tile (${c + 1},${r + 1})`;

      const paintIfBrush = () => {
        if (!yardBrushStyle || reserved || t.debris || t.ground === yardBrushStyle) return;
        const res = host.state.paintYardGround(c, r, yardBrushStyle);
        if (res.ok) {
          cozyAudio.playClick();
          host.rerender();
        }
      };

      btn.addEventListener('focus', () => {
        yardCursorCol = c;
        yardCursorRow = r;
        applyTileSelectionClasses();
        updateInspector();
      });
      btn.addEventListener('pointerdown', () => {
        if (yardBrushStyle) {
          pointerDragging = true;
          paintIfBrush();
        }
      });
      btn.addEventListener('pointerenter', () => {
        cozyAudio.playHoverTick();
        if (pointerDragging && yardBrushStyle) paintIfBrush();
      });
      btn.addEventListener('click', () => {
        if (yardBrushStyle) {
          paintIfBrush();
          return;
        }
        if (yardMoveSource && (yardMoveSource.col !== c || yardMoveSource.row !== r)) {
          const mv = host.state.moveYardObjectTile(yardMoveSource.col, yardMoveSource.row, c, r);
          yardMoveSource = null;
          host.pushToast(mv.msg);
          if (mv.ok) cozyAudio.playHeartChime();
          yardCursorCol = c;
          yardCursorRow = r;
          host.rerender();
          return;
        }
        yardCursorCol = c;
        yardCursorRow = r;
        applyTileSelectionClasses();
        updateInspector();
        cozyAudio.playClick();
        // On controller/keyboard confirm, jump straight into the Inspector's primary action!
        const firstAct = side.querySelector('button:not([disabled])') as HTMLElement | null;
        if (firstAct && inputManager.isGamepadMode()) {
          firstAct.focus();
        }
      });
      gridWrap.appendChild(btn);
    }
  }

  applyTileSelectionClasses();
  updateInspector();
  layout.appendChild(gridWrap);
  layout.appendChild(side);
  body.appendChild(layout);

  if (inputManager.isGamepadMode()) {
    const hint = document.createElement('div');
    hint.className = 'puzzle-ctrl-hint';
    hint.innerHTML = `${glyphHTML('interact', inputManager.mode)} Inspect Tile · ${glyphHTML('tabPrev', inputManager.mode)}/${glyphHTML('tabNext', inputManager.mode)} Grid ↔ Actions · ${glyphHTML('cancel', inputManager.mode)} Back / Close`;
    body.appendChild(hint);
  }
}

// ── PHASE 2: PROCESSING STATION MODAL (DIRECT WORLD INTERACTION) ─────────────

export function renderProcessingStationModal(host: LifeSimModalHost, col: number, row: number): void {
  const save = host.state.save;
  const tile = save.yardTiles[`${col},${row}`];
  const station = PROCESSING_STATIONS.find((s) => s.id === tile?.objectId);
  if (!tile || !station) {
    host.closeModal();
    return;
  }
  const { body } = host.createStationShell(
    `${station.icon} ${station.name}`,
    tile.job ? (tile.job.remainingMinutes <= 0 ? '✨ Ready!' : `⏳ ${Math.ceil(tile.job.remainingMinutes)}m left`) : 'Idle',
    '640px'
  );

  if (tile.job) {
    const pct = Math.round(((tile.job.totalMinutes - tile.job.remainingMinutes) / Math.max(1, tile.job.totalMinutes)) * 100);
    const done = tile.job.remainingMinutes <= 0;
    body.innerHTML = `
      <div class="polaroid-card" style="align-items:center;text-align:center;gap:10px;">
        <strong style="font-size:17px;">${done ? '✨ Batch Ready!' : '⏳ Artisan Crafting in Progress'}</strong>
        <div>${tile.job.outputQty}× ${getDisplayName(tile.job.outputTreat)}</div>
        <div class="trust-meter" style="width:100%;"><div class="trust-meter-fill" style="width:${pct}%"></div></div>
        ${
          done
            ? `<button class="cozy-btn primary" id="btn-collect-proc">✨ Collect Batch (+${tile.job.warmthBonus} ✨)</button>`
            : `<span style="font-size:13px;color:var(--ink-secondary);">${Math.ceil(tile.job.remainingMinutes)} in-game minutes remaining (finishes automatically overnight!).</span>`
        }
      </div>
    `;
    body.querySelector('#btn-collect-proc')?.addEventListener('click', () => {
      const res = host.state.collectYardMachine(col, row);
      host.pushToast(res.msg);
      if (res.ok) {
        cozyAudio.playRescueFanfare();
        host.onRewardEarned('warmth', res.warmth);
      }
      host.rerender();
    });
    return;
  }

  const speedMult = hasSkillPerk(save, 'master_patissier') ? 0.6 : 1.0;
  const extraW = hasSkillPerk(save, 'master_patissier') ? 10 : 0;

  const grid = document.createElement('div');
  grid.className = 'card-grid';
  for (const rec of station.recipes) {
    let canMake = true;
    const reqParts = Object.entries(rec.input).map(([k, q]) => {
      const ing = INGREDIENTS[k as IngredientId];
      const have = save.ingredients[k as IngredientId] ?? 0;
      const ok = have >= (q ?? 0);
      if (!ok) canMake = false;
      return `<span style="color:${ok ? '#2f6d2c' : '#9c362c'};font-weight:700;">${ing?.icon ?? ''} ${have}/${q} ${ing?.name ?? getDisplayName(k)}</span>`;
    });
    const durHours = Math.round((Math.max(45, Math.round(rec.durationMinutes * speedMult)) / 60) * 10) / 10;
    const card = document.createElement('div');
    card.className = 'polaroid-card';
    card.innerHTML = `
      <strong>${rec.outputQty}× ${getDisplayName(rec.outputTreat)}</strong>
      <div style="font-size:13px;">${reqParts.join(' · ')}</div>
      <div style="font-size:12.5px;color:var(--ink-muted);">⏱ ${durHours}h · +${rec.warmthBonus + extraW} ✨</div>
      <button class="cozy-btn ${canMake ? 'primary' : 'ghost'}" data-focus-key="proc-${rec.id}" style="margin-top:auto;justify-content:center;">${station.icon} Start Batch</button>
    `;
    card.querySelector('button')?.addEventListener('click', () => {
      const res = host.state.startYardMachine(col, row, rec.id);
      host.pushToast(res.msg);
      if (res.ok) cozyAudio.playHeartChime();
      host.rerender();
    });
    grid.appendChild(card);
  }
  body.appendChild(grid);
}

// ── SANCTUARY SHIPPING BIN MODAL ─────────────────────────────────────────────

export function renderShippingBinModal(host: LifeSimModalHost): void {
  const save = host.state.save;
  const { body } = host.createStationShell(
    `📦 Sanctuary Shipping Bin`,
    `✨ ${save.warmth} Warmth`,
    '780px'
  );
  body.innerHTML = `<div class="sd-station-note"><span>🧺 Drop surplus seasonal forage or baked treats into your Shipping Bin to earn instant ✨ Warmth bells for Toby’s Workshop & Valley Projects!</span></div>`;

  const grid = document.createElement('div');
  grid.className = 'card-grid';
  let anyItems = false;

  for (const ing of Object.values(INGREDIENTS)) {
    const qty = save.ingredients[ing.id as IngredientId] ?? 0;
    if (qty <= 0) continue;
    anyItems = true;
    const unitVal = ing.warmthValue ?? 6;
    const c = document.createElement('div');
    c.className = 'polaroid-card';
    c.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <strong>${ing.icon} ${ing.name} (×${qty})</strong>
        <span class="tag-pill">${unitVal} ✨ ea</span>
      </div>
      <div style="display:flex;gap:6px;margin-top:auto;">
        <button class="cozy-btn primary" data-focus-key="ship-ing-${ing.id}-1" style="flex:1;justify-content:center;">Ship ×1</button>
        ${qty > 1 ? `<button class="cozy-btn" data-focus-key="ship-ing-${ing.id}-all" style="flex:1;justify-content:center;">All (${qty * unitVal} ✨)</button>` : ''}
      </div>
    `;
    const btns = c.querySelectorAll('button');
    btns[0]?.addEventListener('click', () => {
      const res = host.state.shipItem('ingredient', ing.id, 1);
      if (res.ok) {
        cozyAudio.playHeartChime();
        host.onRewardEarned('warmth', res.warmth);
        host.pushToast(res.msg);
      }
      host.rerender();
    });
    btns[1]?.addEventListener('click', () => {
      const res = host.state.shipItem('ingredient', ing.id, qty);
      if (res.ok) {
        cozyAudio.playRescueFanfare();
        host.onRewardEarned('warmth', res.warmth);
        host.pushToast(res.msg);
      }
      host.rerender();
    });
    grid.appendChild(c);
  }

  for (const tr of TREAT_RECIPES) {
    const qty = save.treats[tr.id as TreatId] ?? 0;
    if (qty <= 0) continue;
    anyItems = true;
    const unitVal = Math.max(12, Math.round((tr.pepRestore ?? 24) * 0.55));
    const c = document.createElement('div');
    c.className = 'polaroid-card';
    c.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <strong>${tr.icon} ${tr.name} (×${qty})</strong>
        <span class="tag-pill">${unitVal} ✨ ea</span>
      </div>
      <div style="display:flex;gap:6px;margin-top:auto;">
        <button class="cozy-btn primary" data-focus-key="ship-tr-${tr.id}-1" style="flex:1;justify-content:center;">Ship ×1</button>
        ${qty > 1 ? `<button class="cozy-btn" data-focus-key="ship-tr-${tr.id}-all" style="flex:1;justify-content:center;">All (${qty * unitVal} ✨)</button>` : ''}
      </div>
    `;
    const btns = c.querySelectorAll('button');
    btns[0]?.addEventListener('click', () => {
      const res = host.state.shipItem('treat', tr.id, 1);
      if (res.ok) {
        cozyAudio.playHeartChime();
        host.onRewardEarned('warmth', res.warmth);
        host.pushToast(res.msg);
      }
      host.rerender();
    });
    btns[1]?.addEventListener('click', () => {
      const res = host.state.shipItem('treat', tr.id, qty);
      if (res.ok) {
        cozyAudio.playRescueFanfare();
        host.onRewardEarned('warmth', res.warmth);
        host.pushToast(res.msg);
      }
      host.rerender();
    });
    grid.appendChild(c);
  }

  if (!anyItems) {
    body.innerHTML += `<div class="polaroid-card" style="text-align:center;color:var(--ink-secondary);">Your satchel is empty right now — forage meadow berries, skim creek sprats, or craft artisan treats to ship for ✨ Warmth!</div>`;
  } else {
    body.appendChild(grid);
  }
}

// ── PHASE 2: DUAL-PATH CLOVERBROOK VALLEY PROJECTS ───────────────────────────

export function renderRestorationHallModal(host: LifeSimModalHost): void {
  const save = host.state.save;
  const { body } = host.createStationShell(
    `🌿 Cloverbrook Valley Projects`,
    `✨ ${save.warmth} Warmth · ★ ${save.renown} Renown`,
    '860px'
  );

  const note = document.createElement('div');
  note.className = 'sd-station-note';
  note.innerHTML = `<span>🌿 Restore Cloverbrook YOUR way: contribute supplies to <strong>Community Bundles</strong> OR unlock the exact same projects directly with <strong>Warmth Funding</strong>!</span>`;
  body.appendChild(note);

  const list = document.createElement('div');
  list.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fit,minmax(340px,1fr));gap:10px;';
  const disc = hasSkillPerk(save, 'civic_benefactor') ? 0.75 : 1.0;

  for (const b of RESTORATION_BUNDLES) {
    const done = isBundleComplete(save, b.id);
    const buyoutCost = Math.round(b.buyoutWarmth * disc);
    const contrib = save.bundleContributions[b.id] ?? {};
    const card = document.createElement('div');
    card.className = 'polaroid-card';
    card.style.gap = '8px';
    card.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
        <strong style="font-size:15.5px;">${b.icon} ${b.title}</strong>
        <span class="tag-pill" style="${done ? 'background:#cde8b2;' : ''}">${done ? '✓ Restored!' : `+${b.rewardRenown} ★`}</span>
      </div>
      <div style="font-size:13px;color:var(--ink-secondary);">${b.unlockLabel}</div>
      <div class="bundle-slots" style="display:flex;flex-direction:column;gap:5px;"></div>
    `;
    const slotWrap = card.querySelector('.bundle-slots') as HTMLDivElement;
    if (!done) {
      b.requirements.forEach((req, idx) => {
        const cur = contrib[String(idx)] ?? 0;
        const filled = cur >= req.qty;
        let canContribute = false;
        if (!filled) {
          if (req.kind === 'ingredient') canContribute = (save.ingredients[req.id as IngredientId] ?? 0) > 0;
          else if (req.kind === 'treat') canContribute = (save.treats[req.id as TreatId] ?? 0) > 0;
          else if (req.kind === 'museumCount') canContribute = getMuseumTotalDonated(save) >= req.qty;
        }
        const btn = document.createElement('button');
        // Affordable Contribute slots get `.primary` so controller auto-focus NEVER accidentally lands on the expensive buyout!
        btn.className = `cozy-btn ${filled ? 'sage' : canContribute ? 'primary' : ''}`;
        btn.dataset.focusKey = `bundle-${b.id}-${idx}`;
        btn.disabled = filled;
        btn.style.cssText = 'justify-content:space-between;font-size:13px;';
        btn.innerHTML = `<span>${req.label}</span><span>${filled ? '✓ Filled' : `${cur}/${req.qty} · Contribute`}</span>`;
        btn.addEventListener('click', (ev) => {
          const rect = (ev.currentTarget as HTMLElement).getBoundingClientRect();
          const res = host.state.contributeBundle(b.id, idx);
          host.pushToast(res.msg);
          for (const a of res.announcements) host.pushToast(a);
          if (res.ok) {
            cozyAudio.playRescueFanfare();
            if (res.completedBundle) host.onRewardEarned('renown', b.rewardRenown, rect.left + rect.width * 0.5, rect.top);
          }
          host.rerender();
        });
        slotWrap.appendChild(btn);
      });

      const grantBtn = document.createElement('button');
      grantBtn.className = `cozy-btn ${save.warmth >= buyoutCost ? '' : 'ghost'}`;
      grantBtn.dataset.focusKey = `bundle-grant-${b.id}`;
      grantBtn.style.cssText = 'margin-top:4px;justify-content:center;';
      grantBtn.textContent = `✨ Fund Directly with Warmth (${buyoutCost} ✨)`;
      grantBtn.addEventListener('click', (ev) => {
        const rect = (ev.currentTarget as HTMLElement).getBoundingClientRect();
        const res = host.state.buyoutBundle(b.id);
        host.pushToast(res.msg);
        for (const a of res.announcements) host.pushToast(a);
        if (res.ok) {
          cozyAudio.playRescueFanfare();
          host.onRewardEarned('renown', b.rewardRenown, rect.left + rect.width * 0.5, rect.top);
        }
        host.rerender();
      });
      slotWrap.appendChild(grantBtn);
    }
    list.appendChild(card);
  }
  body.appendChild(list);
}

// ── PHASE 2: HANDLER SKILL PROFESSION PICKER MODAL ───────────────────────────

export function renderSkillPerkModal(host: LifeSimModalHost): void {
  const nextChoice = host.state.save.pendingSkillChoices[0];
  if (!nextChoice) {
    host.closeModal();
    return;
  }
  const def = SKILL_DEFS.find((s) => s.id === nextChoice.skillId)!;
  const perks = nextChoice.milestone === 5 ? def.lv5Perks : def.lv10Perks;
  const { body } = host.createStationShell(
    `${def.icon} ${def.name} · Level ${nextChoice.milestone} Profession!`,
    'Choose Permanent Perk',
    '640px'
  );
  body.innerHTML = `<div class="sd-station-note"><span>⭐ You reached <strong>Level ${nextChoice.milestone}</strong> in ${def.name}! Pick your specialty perk:</span></div>`;
  const grid = document.createElement('div');
  grid.className = 'card-grid';
  for (const perk of perks) {
    const c = document.createElement('div');
    c.className = 'polaroid-card';
    c.innerHTML = `
      <strong style="font-size:16px;">★ ${perk.name}</strong>
      <div style="font-size:13.5px;color:var(--ink-secondary);">${perk.desc}</div>
      <button class="cozy-btn primary" style="margin-top:auto;justify-content:center;">Choose ${perk.name}</button>
    `;
    c.querySelector('button')?.addEventListener('click', () => {
      const res = host.state.pickSkillPerk(nextChoice.skillId, nextChoice.milestone, perk.id);
      cozyAudio.playRescueFanfare();
      host.pushToast(res.msg);
      if (host.state.save.pendingSkillChoices.length > 0) host.rerender();
      else host.closeModal();
    });
    grid.appendChild(c);
  }
  body.appendChild(grid);
}

// ── PHASE 2: TOBY'S WORKSHOP GEAR & BLUEPRINTS (EXCLUSIVELY AT WORKSHOP!) ────

export function appendWorkshopGearAndBlueprints(
  host: LifeSimModalHost,
  body: HTMLDivElement,
  section: 'gear' | 'machines' | 'all' = 'all'
): void {
  const save = host.state.save;
  const disc = hasSkillPerk(save, 'civic_benefactor') ? 0.75 : 1.0;

  if (section === 'gear' || section === 'all') {
    const gTitle = document.createElement('div');
    gTitle.className = 'sd-section-title';
    gTitle.innerHTML = `<span>🔧 Pack Gear Upgrades (Starter → Starlight)</span><span>${disc < 1 ? '25% Civic Discount!' : 'Toby’s Forge'}</span>`;
    body.appendChild(gTitle);

    const gGrid = document.createElement('div');
    gGrid.className = 'card-grid';
    for (const gear of GEAR_ITEMS) {
      const curTier = save.gearTiers[gear.id as GearId] ?? 0;
      const isMax = curTier >= GEAR_TIERS.length - 1;
      const nextTier = !isMax ? GEAR_TIERS[curTier + 1] : null;
      const costW = nextTier ? Math.round(nextTier.costWarmth * disc) : 0;
      const el = document.createElement('div');
      el.className = 'polaroid-card';
      el.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <strong>${gear.icon} ${gear.name}</strong>
          <span class="tag-pill">${GEAR_TIERS[curTier].name}</span>
        </div>
        <div style="font-size:12.5px;color:var(--ink-secondary);">${gear.tierEffects[curTier]}</div>
        ${nextTier ? `<div style="font-size:12px;color:var(--ink-muted);">Next (${nextTier.name}): ${gear.tierEffects[curTier + 1]}</div>` : ''}
        <button class="cozy-btn ${isMax ? 'sage' : save.warmth >= costW && save.renown >= (nextTier?.costRenown ?? 0) ? 'primary' : 'ghost'}" data-focus-key="gear-${gear.id}" style="margin-top:auto;justify-content:center;">
          ${isMax ? '★ Starlight Max' : `⬆ ${nextTier!.name} (${costW} ✨${nextTier!.costRenown ? ` · ${nextTier!.costRenown}★` : ''})`}
        </button>
      `;
      el.querySelector('button')?.addEventListener('click', () => {
        const res = host.state.upgradeGear(gear.id as GearId);
        host.pushToast(res.msg);
        if (res.ok) cozyAudio.playRescueFanfare();
        host.rerender();
      });
      gGrid.appendChild(el);
    }
    body.appendChild(gGrid);
  }

  if (section === 'machines' || section === 'all') {
    const mTitle = document.createElement('div');
    mTitle.className = 'sd-section-title';
    mTitle.innerHTML = `<span>🍯 Artisan Processing Machines & Yard Decor</span><span>Place via Sanctuary Yard Easel</span>`;
    body.appendChild(mTitle);

    const mGrid = document.createElement('div');
    mGrid.className = 'card-grid';
    for (const st of PROCESSING_STATIONS) {
      const mDisc = st.id === 'herbal_drying_rack' && save.claimedMuseumMilestones.includes(5) ? 0.8 : 1.0;
      const cost = Math.max(5, Math.round(st.costWarmth * disc * mDisc));
      const owned = save.yardInventory[st.id] ?? 0;
      const el = document.createElement('div');
      el.className = 'polaroid-card';
      el.innerHTML = `
        <strong>${st.icon} ${st.name} ${owned > 0 ? `(In Bag: ${owned})` : ''}</strong>
        <div style="font-size:12.5px;color:var(--ink-secondary);">${st.desc}</div>
        <button class="cozy-btn ${save.warmth >= cost ? 'primary' : 'ghost'}" data-focus-key="craft-${st.id}" style="margin-top:auto;justify-content:center;">🔨 Craft (${cost} ✨)</button>
      `;
      el.querySelector('button')?.addEventListener('click', () => {
        const res = host.state.craftYardBlueprint(st.id as ProcessingStationId);
        host.pushToast(res.msg);
        if (res.ok) cozyAudio.playHeartChime();
        host.rerender();
      });
      mGrid.appendChild(el);
    }
    for (const dec of YARD_GRID_CONFIG.decorItems) {
      const cost = Math.max(5, Math.round(dec.costWarmth * disc));
      const owned = save.yardInventory[dec.id] ?? 0;
      const el = document.createElement('div');
      el.className = 'polaroid-card';
      el.innerHTML = `
        <strong>${dec.icon} ${dec.name} ${owned > 0 ? `(In Bag: ${owned})` : ''}</strong>
        <div style="font-size:12.5px;color:var(--ink-secondary);">${dec.desc}</div>
        <button class="cozy-btn ${save.warmth >= cost ? 'primary' : 'ghost'}" data-focus-key="craft-${dec.id}" style="margin-top:auto;justify-content:center;">🪵 Craft (${cost} ✨)</button>
      `;
      el.querySelector('button')?.addEventListener('click', () => {
        const res = host.state.craftYardBlueprint(dec.id as YardDecorId);
        host.pushToast(res.msg);
        if (res.ok) cozyAudio.playHeartChime();
        host.rerender();
      });
      mGrid.appendChild(el);
    }
    body.appendChild(mGrid);

    const cTitle = document.createElement('div');
    cTitle.className = 'sd-section-title';
    cTitle.innerHTML = `<span>🎒 Trail Expedition Supplies</span><span>For Pine Hollows & Starlight Trail</span>`;
    body.appendChild(cTitle);

    const cRow = document.createElement('div');
    cRow.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:8px;';
    for (const con of EXPEDITION_CONSUMABLES) {
      const cost = Math.round(con.costWarmth * disc);
      const have = save.consumables[con.id as ConsumableId] ?? 0;
      const btn = document.createElement('button');
      btn.className = 'cozy-btn';
      btn.dataset.focusKey = `buy-con-${con.id}`;
      btn.style.cssText = 'flex-direction:column;align-items:flex-start;gap:3px;padding:8px 10px;white-space:normal;text-align:left;';
      btn.innerHTML = `<strong>${con.icon} ${con.name} (×${have})</strong><span style="font-size:12px;color:var(--ink-secondary);">${con.desc}</span><span class="tag-pill">Buy · ${cost} ✨</span>`;
      btn.addEventListener('click', () => {
        const res = host.state.buyConsumable(con.id as ConsumableId);
        host.pushToast(res.msg);
        if (res.ok) cozyAudio.playClick();
        host.rerender();
      });
      cRow.appendChild(btn);
    }
    body.appendChild(cRow);
  }
}

// ── PHASE 3: BRANCHING TRAIL EXPEDITIONS & ENDLESS STARLIGHT TRAIL ───────────

export function renderExpeditionModal(host: LifeSimModalHost): void {
  const save = host.state.save;
  const isEndless = expMode === 'starlight_endless';
  const glade = generateExpeditionGlade(expMode, expGlade, save.totalDaysPlayed * 19 + save.expedition.runsCompleted * 7);
  const packTalents = host.state.getWalkingPack().map((d) => d.talent);
  const streakPct = Math.min(60, expStreak * 12);
  const mistPct = isEndless ? Math.min(95, Math.round((expGlade - 1) * EXPEDITION_CONFIG.starlightEndless.mistGrowthPerGlade * 100)) : 0;

  const { body } = host.createStationShell(
    isEndless ? `🌌 Endless Starlight Trail` : `🧭 Pine Trail Expedition`,
    `Glade ${expGlade}${isEndless ? ` (Best ${save.expedition.bestEndlessGlade})` : `/${EXPEDITION_CONFIG.pineHollows.maxGlades}`} · ⚡ ${Math.round(save.pep)}/${save.maxPep}`,
    '800px'
  );

  if (expSafeReturned || (save.pep <= 0 && (save.consumables.lantern_charm ?? 0) <= 0 && (save.consumables.trail_bell ?? 0) <= 0)) {
    body.innerHTML = `
      <div class="polaroid-card" style="align-items:center;text-align:center;gap:10px;padding:18px;">
        <strong style="font-size:18px;">🌙 Returned Safely to Cloverbrook!</strong>
        <div style="font-size:14px;color:var(--ink-secondary);">
          Your pack guided you warmly back out of the woods with <strong>every single treasure, geode, and Bell</strong> safe in your satchel!
        </div>
        <div style="font-size:13px;color:var(--ink-muted);">
          Sit on a valley bench, toss a treat, or rest in Sanctuary Bed to restore ⚡ Energy before delving deeper.
        </div>
        <button class="cozy-btn primary" id="btn-exp-done">🏡 Head Back Out</button>
      </div>
    `;
    body.querySelector('#btn-exp-done')?.addEventListener('click', () => host.closeModal());
    if (expLog.length > 0) {
      const logBox = document.createElement('div');
      logBox.className = 'sd-station-note';
      logBox.style.cssText = 'flex-direction:column;align-items:flex-start;gap:4px;font-size:13px;';
      logBox.innerHTML = expLog.map((l) => `<div>• ${l}</div>`).join('');
      body.appendChild(logBox);
    }
    return;
  }

  // Checkpoint selector for Pine Hollows (uses `.sage`, NOT `.primary`, so auto-focus ALWAYS lands on trail choice!)
  if (!isEndless) {
    const cpRow = document.createElement('div');
    cpRow.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;align-items:center;';
    cpRow.innerHTML = `<span style="font-size:12.5px;font-weight:700;color:var(--ink-secondary);">🏮 Lantern Checkpoints:</span>`;
    for (const cp of save.expedition.unlockedCheckpoints) {
      const b = document.createElement('button');
      b.className = `cozy-btn ${expGlade === cp ? 'sage' : ''}`;
      b.dataset.focusKey = `exp-cp-${cp}`;
      b.style.padding = '4px 9px';
      b.textContent = `Glade ${cp}`;
      b.addEventListener('click', () => {
        expGlade = cp;
        expStreak = 0;
        cozyAudio.playClick();
        host.rerender();
      });
      cpRow.appendChild(b);
    }
    body.appendChild(cpRow);
  }

  const scoutMult = hasSkillPerk(save, 'expedition_scout') ? 0.65 : 1.0;
  const mistExtra = isEndless ? Math.min(8, Math.floor((expGlade - 1) * EXPEDITION_CONFIG.starlightEndless.mistGrowthPerGlade * 5)) : 0;

  const headerCard = document.createElement('div');
  headerCard.className = 'sd-station-note';
  headerCard.style.justifyContent = 'space-between';
  headerCard.innerHTML = `
    <span><strong>${glade.icon} Glade ${glade.gladeNum} · ${glade.themeName}</strong> — ${glade.obstacleDesc}</span>
    <span class="tag-pill" style="background:#ffe7a8;">🔥 Streak +${streakPct}%${isEndless ? ` · 🌫️ Mist ${mistPct}%` : ''}</span>
  `;
  body.appendChild(headerCard);

  const runStep = (pathKind: ExpeditionPathKind, consumable?: ConsumableId) => {
    const res = host.state.runExpeditionStep(expMode, expGlade, consumable, pathKind, expStreak);
    if (!res.ok) {
      host.pushToast(res.lootSummary[0] ?? 'Rest up to refill Energy first!');
      if (res.softReturnHome) expSafeReturned = true;
      host.rerender();
      return;
    }
    cozyAudio.playHeartChime();
    host.onRewardEarned('warmth', res.warmthGained);
    expLog = [`Glade ${expGlade}: +${res.warmthGained} ✨ · ${res.lootSummary.join(' ')}`, ...expLog].slice(0, 5);
    if (res.softReturnHome) {
      expSafeReturned = true;
      host.pushToast('😴 Sleepy paws! Your pack brought you safely back with every treasure intact.');
      host.rerender();
      return;
    }
    expStreak += 1;
    if (!isEndless && expGlade >= EXPEDITION_CONFIG.pineHollows.maxGlades) {
      host.pushToast('🎉 Cleared all 35 glades of Whispering Pine Hollows!');
    } else {
      expGlade += 1;
    }
    host.rerender();
  };

  // 3 Tactical Branching Paths!
  const paths: { kind: ExpeditionPathKind; title: string; icon: string; talent: DogTalent; perk: string; pepDelta: number }[] = [
    { kind: 'burrow', title: 'Mossy Burrow', icon: '🕳️', talent: 'digger', perk: 'Higher Geode & Bottle odds', pepDelta: 0 },
    { kind: 'creek', title: 'Creek Crossing', icon: '💧', talent: 'splasher', perk: 'Gentle Energy cost & River Bottles', pepDelta: -2 },
    { kind: 'shrine', title: 'Starlight Shrine', icon: '✨', talent: glade.requiredTalent, perk: 'Bonus ✨ Warmth & Streak surge', pepDelta: 2 }
  ];

  const pathGrid = document.createElement('div');
  pathGrid.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:8px;';
  paths.forEach((p, idx) => {
    const hasMatch = packTalents.includes(p.talent) || packTalents.includes(glade.requiredTalent);
    const estPep = Math.max(
      2,
      Math.round(Math.max(3, glade.pepCost + mistExtra + p.pepDelta) * scoutMult * (hasMatch ? 0.7 : 1))
    );
    const card = document.createElement('div');
    card.className = 'polaroid-card';
    card.style.gap = '6px';
    card.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <strong>${p.icon} ${p.title}</strong>
        <span class="tag-pill" style="${hasMatch ? 'background:#cde8b2;' : ''}">${hasMatch ? `✓ ${getDisplayName(p.talent)}` : getDisplayName(p.talent)}</span>
      </div>
      <div style="font-size:12.5px;color:var(--ink-secondary);">${p.perk}</div>
      <button class="cozy-btn ${idx === 0 ? 'primary' : ''}" data-focus-key="exp-path-${p.kind}" style="margin-top:auto;justify-content:center;">
        🐾 Take Path (-${estPep} ⚡)
      </button>
    `;
    card.querySelector('button')?.addEventListener('click', () => runStep(p.kind));
    pathGrid.appendChild(card);
  });
  body.appendChild(pathGrid);

  // Full-Name Trail Consumables with clear tooltips!
  const conRow = document.createElement('div');
  conRow.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;align-items:center;';
  const shortConNames: Record<string, string> = {
    scent_bomb: 'Scent Bomb',
    trail_bell: 'Shortcut Bell',
    lantern_charm: 'Lantern Charm'
  };
  for (const con of EXPEDITION_CONSUMABLES) {
    const qty = save.consumables[con.id as ConsumableId] ?? 0;
    const cb = document.createElement('button');
    cb.className = 'cozy-btn';
    cb.dataset.focusKey = `exp-con-${con.id}`;
    cb.dataset.ttTitle = `${con.icon} ${con.name}`;
    cb.dataset.ttBody = con.desc;
    cb.disabled = qty <= 0;
    cb.textContent = `${con.icon} ${shortConNames[con.id] ?? con.name} (×${qty})`;
    cb.addEventListener('click', () => runStep('shrine', con.id as ConsumableId));
    conRow.appendChild(cb);
  }
  body.appendChild(conRow);

  if (expLog.length > 0) {
    const logBox = document.createElement('div');
    logBox.className = 'sd-station-note';
    logBox.style.cssText = 'flex-direction:column;align-items:flex-start;gap:4px;font-size:13px;';
    logBox.innerHTML = expLog.map((l) => `<div>• ${l}</div>`).join('');
    body.appendChild(logBox);
  }
}

// ── PHASE 3: SKILL-BASED CREEK SKIMMING MINIGAME (READY GATE + GRACE GUARD!) ─

const PATTERN_LABELS: Record<CreekCatchDef['pattern'], string> = {
  smooth: 'Calm Ripple',
  darting: 'Lively Ripple',
  floater: 'Drifting Ripple',
  sinker: 'Deep Ripple'
};

export function renderCreekSkimmingModal(host: LifeSimModalHost, zone: 'creek' | 'lake'): void {
  const save = host.state.save;
  const hasSplasher = Boolean(host.state.hasTalentInPack('splasher'));
  const hasJerkyBuff = Boolean(host.hasCreekMasterBuff?.());
  const bonusH =
    (hasSplasher ? 0.08 : 0) +
    (hasSkillPerk(save, 'creek_angler') ? 0.06 : 0) +
    (hasJerkyBuff ? 0.06 : 0);
  const catchDef: CreekCatchDef = pickCreekCatch(
    save,
    zone,
    save.totalDaysPlayed * 53 + save.skimmingCatchesTotal * 17 + save.warmth
  );
  const engine = new CreekSkimmingEngine(catchDef, bonusH);

  const { body } = host.createStationShell(
    `🎣 ${zone === 'lake' ? 'Starlight Lake' : 'Willow Creek'}`,
    `${catchDef.icon} ${PATTERN_LABELS[catchDef.pattern]}${hasSplasher ? ' · 💦 Splasher!' : ''}`,
    '560px'
  );

  body.innerHTML = `
    <div style="display:flex;flex-direction:column;align-items:center;gap:10px;">
      <div style="font-size:13.5px;color:var(--ink-secondary);text-align:center;">
        Keep the wooden net bar over the <strong>${catchDef.icon}</strong> ripple until the meter fills!
        ${catchDef.legendary ? '<br/><strong style="color:var(--accent-terracotta);">✨ LEGENDARY SEASONAL FIND ON THE LINE! ✨</strong>' : ''}
      </div>
      <canvas id="skim-canvas" width="220" height="290" style="border:3px solid var(--wood-outline);border-radius:6px;background:#3a799c;touch-action:none;"></canvas>
      <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;justify-content:center;">
        <button class="cozy-btn primary" id="btn-skim-hold">${glyphHTML('interact', inputManager.mode)} Cast & Lift Net</button>
        <button class="cozy-btn primary" id="btn-skim-retry" style="display:none;">🎣 Cast Again</button>
      </div>
    </div>
  `;

  const canvas = body.querySelector('#skim-canvas') as HTMLCanvasElement;
  const ctx = canvas.getContext('2d')!;
  const holdBtn = body.querySelector('#btn-skim-hold') as HTMLButtonElement;
  const retryBtn = body.querySelector('#btn-skim-retry') as HTMLButtonElement;

  let started = false;
  let holding = false;
  let finished = false;
  let openGraceUntil = performance.now() + 200;
  creekSkimReadyForRetryAt = 0;
  let lastT = performance.now();
  let raf = 0;

  const setHold = (v: boolean) => {
    if (v && !started && performance.now() >= openGraceUntil) started = true;
    holding = v;
  };
  holdBtn.addEventListener('pointerdown', () => setHold(true));
  holdBtn.addEventListener('pointerup', () => setHold(false));
  holdBtn.addEventListener('pointerleave', () => setHold(false));
  canvas.addEventListener('pointerdown', () => setHold(true));
  canvas.addEventListener('pointerup', () => setHold(false));

  let pulseUntil = 0;
  holdBtn.addEventListener('click', () => {
    if (!started) started = true;
    pulseUntil = performance.now() + 230;
  });

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.code === 'Space' || e.key === 'Enter' || e.key.toLowerCase() === 'e') {
      if (!started && performance.now() >= openGraceUntil) started = true;
      holding = true;
    }
  };
  const onKeyUp = (e: KeyboardEvent) => {
    if (e.code === 'Space' || e.key === 'Enter' || e.key.toLowerCase() === 'e') {
      holding = false;
    }
  };
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  retryBtn.addEventListener('click', () => {
    if (performance.now() < creekSkimReadyForRetryAt) return;
    host.rerender();
  });

  const draw = (now: number) => {
    if (!canvas.isConnected) {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      cancelAnimationFrame(raf);
      return;
    }
    const dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;

    // Poll live gamepad A / RT hold (including analog RT value > 0.45!)
    let gpHold = false;
    let pads: (Gamepad | null)[] = [];
    try {
      pads = navigator.getGamepads ? Array.from(navigator.getGamepads() ?? []) : [];
    } catch {
      pads = [];
    }
    for (const gp of pads) {
      if (
        gp &&
        gp.connected &&
        (gp.buttons[0]?.pressed || gp.buttons[7]?.pressed || (gp.buttons[7]?.value ?? 0) > 0.45)
      ) {
        gpHold = true;
      }
    }
    if (gpHold && !started && now >= openGraceUntil) started = true;

    if (started && !finished) {
      const state = engine.step(dt, holding || gpHold || now < pulseUntil);
      if (state === 'caught') {
        finished = true;
        creekSkimReadyForRetryAt = now + 550;
        const res = host.state.finishCreekCatch(catchDef);
        cozyAudio.playRescueFanfare();
        host.onRewardEarned('warmth', res.warmth);
        if (res.renown > 0) host.onRewardEarned('renown', res.renown);
        host.pushToast(`Noice! ${res.msg}`);
        holdBtn.style.display = 'none';
        retryBtn.style.display = 'inline-flex';
        retryBtn.focus();
      } else if (state === 'escaped') {
        finished = true;
        creekSkimReadyForRetryAt = now + 550;
        cozyAudio.playClick();
        host.pushToast('🌊 It splashed away gently — cast again anytime!');
        holdBtn.style.display = 'none';
        retryBtn.style.display = 'inline-flex';
        retryBtn.focus();
      }
    }

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
    grad.addColorStop(0, '#58a8cc');
    grad.addColorStop(1, '#265978');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const tx = 36, ty = 18, tw = 88, th = 254;
    ctx.fillStyle = 'rgba(20, 48, 68, 0.45)';
    ctx.fillRect(tx, ty, tw, th);

    const barPxH = engine.barHeight * th;
    const barPxY = ty + th - (engine.barY + engine.barHeight) * th;
    const inside = engine.fishY >= engine.barY - 0.03 && engine.fishY <= engine.barY + engine.barHeight + 0.03;
    ctx.fillStyle = inside ? '#9de06c' : '#e6b865';
    ctx.fillRect(tx + 4, barPxY, tw - 8, barPxH);
    ctx.strokeStyle = '#3b1c0e';
    ctx.lineWidth = 3;
    ctx.strokeRect(tx + 4, barPxY, tw - 8, barPxH);

    const fishPxY = ty + th - engine.fishY * th;
    ctx.font = '26px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(catchDef.icon, tx + tw * 0.5, fishPxY);

    const mx = 154, mw = 28;
    ctx.fillStyle = '#3b1c0e';
    ctx.fillRect(mx - 3, ty - 3, mw + 6, th + 6);
    ctx.fillStyle = '#6e4526';
    ctx.fillRect(mx, ty, mw, th);
    const fillH = Math.max(0, Math.min(1, engine.progress)) * th;
    ctx.fillStyle = engine.progress > 0.7 ? '#7ce359' : engine.progress > 0.35 ? '#f5c747' : '#e87856';
    ctx.fillRect(mx, ty + th - fillH, mw, fillH);

    if (!started) {
      ctx.fillStyle = 'rgba(32, 18, 10, 0.72)';
      ctx.fillRect(10, 114, canvas.width - 20, 62);
      ctx.fillStyle = '#fff6dc';
      ctx.font = 'bold 15px "Pixelify Sans", monospace';
      ctx.fillText('🎣 Ready to Cast!', canvas.width * 0.5, 136);
      ctx.font = '12px "Pixelify Sans", monospace';
      ctx.fillText('Hold Space / A / Click', canvas.width * 0.5, 158);
    } else if (finished) {
      ctx.fillStyle = 'rgba(32, 18, 10, 0.78)';
      ctx.fillRect(10, 116, canvas.width - 20, 58);
      ctx.fillStyle = '#fff6dc';
      ctx.font = 'bold 16px "Pixelify Sans", monospace';
      ctx.fillText(engine.progress >= 1 ? `✓ CAUGHT! Noice!` : 'Splashed away!', canvas.width * 0.5, 145);
    }

    raf = requestAnimationFrame(draw);
  };
  raf = requestAnimationFrame(draw);
}

// ── PHASE 3: JUN'S MYSTERY APPRAISAL & MUSEUM MILESTONES ─────────────────────

function launchAnvilCrackReveal(
  host: LifeSimModalHost,
  backdropEl: HTMLElement,
  containerId: MysteryContainerId,
  result: {
    ok: boolean;
    msg: string;
    entry?: { kind: string; id: string; name: string; icon: string; caption: string };
    isNewArtifact: boolean;
    isNote: boolean;
  }
): void {
  const def = MYSTERY_CONTAINERS[containerId];
  const overlay = document.createElement('div');
  overlay.className = 'anvil-reveal-overlay';

  const card = document.createElement('div');
  card.className = 'cozy-panel anvil-reveal-card';
  card.innerHTML = `
    <div style="font-family:'Silkscreen',monospace;font-size:15px;font-weight:700;color:var(--ink-primary);">
      ⚒️ Jun’s Appraisal Anvil
    </div>
    <div class="anvil-stage">
      <div class="anvil-hammer" id="anvil-hammer">🔨</div>
      <div class="anvil-target" id="anvil-target">${def.icon}</div>
      <div class="anvil-base">🪨</div>
    </div>
    <div class="anvil-crack-ticks" id="anvil-ticks">
      <span class="anvil-tick-pip" data-pip="1"></span>
      <span class="anvil-tick-pip" data-pip="2"></span>
      <span class="anvil-tick-pip" data-pip="3"></span>
    </div>
    <div id="anvil-result-box" style="display:flex;flex-direction:column;align-items:center;gap:6px;min-height:54px;">
      <div style="font-size:14.5px;font-weight:700;color:var(--ink-secondary);" id="anvil-status-text">
        Tapping open ${def.name}...
      </div>
    </div>
    <div id="anvil-actions" style="display:flex;justify-content:center;gap:8px;">
      <button class="cozy-btn ghost" id="btn-anvil-skip" style="font-size:13px;">Click or Space to Skip</button>
    </div>
  `;
  overlay.appendChild(card);
  backdropEl.appendChild(overlay);

  const hammerEl = card.querySelector('#anvil-hammer') as HTMLDivElement;
  const targetEl = card.querySelector('#anvil-target') as HTMLDivElement;
  const resultBox = card.querySelector('#anvil-result-box') as HTMLDivElement;
  const actionsEl = card.querySelector('#anvil-actions') as HTMLDivElement;
  const skipBtn = card.querySelector('#btn-anvil-skip') as HTMLButtonElement;
  skipBtn.focus();

  let revealed = false;
  const timers: number[] = [];
  const clearTimers = () => {
    for (const t of timers) window.clearTimeout(t);
    timers.length = 0;
  };

  const cleanup = () => {
    clearTimers();
    window.removeEventListener('keydown', onKeyDown, true);
  };

  const finishAndClose = () => {
    cleanup();
    overlay.remove();
    host.rerender();
  };

  const doHammerTap = (tapNum: number) => {
    if (revealed || !overlay.isConnected) return;
    cozyAudio.playDig();
    hammerEl.classList.add('strike');
    targetEl.classList.remove('shake');
    void targetEl.offsetWidth;
    targetEl.classList.add('shake');
    const pip = card.querySelector(`[data-pip="${tapNum}"]`);
    pip?.classList.add('lit');
    const statusEl = card.querySelector('#anvil-status-text');
    if (statusEl) {
      statusEl.textContent =
        tapNum === 1 ? 'Clink! Testing the seam...' : tapNum === 2 ? 'Crack! Something glints inside...' : 'Clang! Splitting open!';
    }
    timers.push(
      window.setTimeout(() => {
        hammerEl.classList.remove('strike');
      }, 140)
    );
  };

  const revealNow = () => {
    if (revealed) return;
    revealed = true;
    clearTimers();
    if (!overlay.isConnected) return;

    hammerEl.style.display = 'none';
    targetEl.classList.remove('shake');
    targetEl.classList.add('split');
    targetEl.textContent = result.entry?.icon ?? def.icon;
    card.querySelectorAll('.anvil-tick-pip').forEach((p) => p.classList.add('lit'));

    const isNewFind = result.isNewArtifact || result.isNote;
    if (isNewFind) {
      cozyAudio.playTreasureSparkle();
    } else {
      cozyAudio.playHeartChime();
    }

    const badgeHtml = result.isNewArtifact
      ? '<span class="anvil-prize-badge rare">✨ NOICE! NEW MUSEUM CURIO!</span>'
      : result.isNote
        ? '<span class="anvil-prize-badge rare">📜 NOICE! NEW SECRET TRAIL NOTE!</span>'
        : '<span class="anvil-prize-badge">✨ APPRAISED!</span>';
    const curioLore = result.entry ? ANVIL_CURIO_LORE[result.entry.id] : undefined;

    resultBox.innerHTML = `
      ${badgeHtml}
      <strong style="font-size:16.5px;color:var(--ink-primary);">${result.entry?.name ?? 'Treasure'}</strong>
      <div style="font-size:13.5px;color:var(--ink-secondary);line-height:1.35;">${result.msg}</div>
      ${
        curioLore
          ? `<div style="font-size:12.5px;color:var(--ink-muted);line-height:1.3;">🏷️ <strong>${curioLore.curioName}:</strong> ${curioLore.flavorText}</div>`
          : ''
      }
    `;

    actionsEl.innerHTML = `<button class="cozy-btn primary" id="btn-anvil-collect">✓ Collect</button>`;
    const collectBtn = actionsEl.querySelector('#btn-anvil-collect') as HTMLButtonElement;
    collectBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      cozyAudio.playClick();
      finishAndClose();
    });
    collectBtn.focus();
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (!overlay.isConnected) {
      cleanup();
      return;
    }
    if (e.code === 'Space' || e.key === ' ' || e.key === 'Enter' || e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (!revealed) {
        revealNow();
      } else {
        cozyAudio.playClick();
        finishAndClose();
      }
    }
  };
  window.addEventListener('keydown', onKeyDown, true);

  overlay.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!revealed) {
      revealNow();
    } else if (e.target === overlay || e.target === card) {
      cozyAudio.playClick();
      finishAndClose();
    }
  });

  // 1.5s Anvil Crack choreography: 3 hammer taps -> split -> reveal
  doHammerTap(1);
  timers.push(window.setTimeout(() => doHammerTap(2), 420));
  timers.push(window.setTimeout(() => doHammerTap(3), 840));
  timers.push(
    window.setTimeout(() => {
      if (!revealed && overlay.isConnected) {
        targetEl.classList.add('split');
      }
    }, 1220)
  );
  timers.push(window.setTimeout(() => revealNow(), 1500));
}

export function renderMysteryAppraisalModal(host: LifeSimModalHost): void {
  const save = host.state.save;
  const freeCost = hasSkillPerk(save, 'curator_friend');
  const totalDonated = getMuseumTotalDonated(save);
  const { bg, body } = host.createStationShell(
    `🪨 Crack Geodes & Museum Registry`,
    `🏛️ ${totalDonated} Total Donated · ✨ ${save.warmth}`,
    '780px'
  );

  const row = document.createElement('div');
  row.className = 'card-grid';
  for (const cid of ['mossy_geode', 'corked_bottle'] as MysteryContainerId[]) {
    const def = MYSTERY_CONTAINERS[cid];
    const have = save.mysteryContainers[cid] ?? 0;
    const cost = freeCost ? 0 : def.appraisalCost;
    const c = document.createElement('div');
    c.className = 'polaroid-card';
    c.innerHTML = `
      <strong style="font-size:16px;">${def.icon} ${def.name} (×${have})</strong>
      <div style="font-size:13px;color:var(--ink-secondary);">Crack open for rare museum curios, Secret Trail Notes, or Golden Sea-Glass!</div>
      <button class="cozy-btn ${have > 0 ? 'primary' : 'ghost'}" data-focus-key="crack-${cid}" ${have <= 0 ? 'disabled' : ''} style="margin-top:auto;justify-content:center;">
        ${freeCost ? '✨ Crack Open (Free!)' : `🔨 Crack Open (${cost} ✨)`}
      </button>
    `;
    c.addEventListener('pointerenter', () => cozyAudio.playHoverTick());
    c.querySelector('button')?.addEventListener('click', () => {
      const res = host.state.crackMysteryContainer(cid);
      if (!res.ok) {
        host.pushToast(res.msg);
        host.rerender();
        return;
      }
      launchAnvilCrackReveal(host, bg, cid, res);
    });
    row.appendChild(c);
  }
  body.appendChild(row);

  const pendingArts = save.appraisedArtifacts.filter((id) => !save.donatedArtifacts.includes(id));
  if (pendingArts.length > 0) {
    const donBtn = document.createElement('button');
    donBtn.className = 'cozy-btn sage';
    donBtn.dataset.focusKey = 'donate-appraised-btn';
    donBtn.style.justifyContent = 'center';
    donBtn.textContent = `🏺 Donate ${pendingArts.length} Newly Appraised Curio${pendingArts.length > 1 ? 's' : ''} to Jun’s Museum!`;
    donBtn.addEventListener('click', () => {
      const res = host.state.donatePendingRelics();
      if (res.count > 0) {
        cozyAudio.playRescueFanfare();
        host.onRewardEarned('renown', res.renownGained);
        host.pushToast(`🏺 Donated ${res.count} keepsake(s)! (+${res.renownGained} ★)`);
        for (const a of res.announcements) host.pushToast(a);
      }
      host.rerender();
    });
    body.appendChild(donBtn);
  }

  const secTitle = document.createElement('div');
  secTitle.className = 'sd-section-title';
  secTitle.innerHTML = `<span>Appraised Mineral & River Curios (${save.donatedArtifacts.length}/${ALL_MYSTERY_ARTIFACTS.length})</span><span>Milestones: ${save.claimedMuseumMilestones.length}/${MUSEUM_MILESTONES.length}</span>`;
  body.appendChild(secTitle);

  const grid = document.createElement('div');
  grid.className = 'sd-slot-grid';
  for (const a of ALL_MYSTERY_ARTIFACTS) {
    const donated = save.donatedArtifacts.includes(a.id);
    const found = save.appraisedArtifacts.includes(a.id);
    const slot = document.createElement('div');
    slot.className = `sd-inv-slot ${found ? '' : 'locked'}`;
    slot.tabIndex = 0;
    const curioLore = ANVIL_CURIO_LORE[a.id];
    slot.dataset.ttTitle = found ? a.name : 'Undiscovered Curio';
    slot.dataset.ttBadge = donated ? 'Donated ★' : found ? 'Ready to Donate' : 'Crack Geodes/Bottles';
    slot.dataset.ttBody = found
      ? `${a.caption}${curioLore ? ` · ${curioLore.curioName}: ${curioLore.flavorText}` : ''}`
      : 'Unearth Mossy Geodes or skim Corked River Bottles.';
    slot.innerHTML = `<span class="sd-slot-emoji">${found ? a.icon : '?'}</span>${donated ? '<span class="sd-slot-count" style="color:#ffd866;">★</span>' : ''}`;
    slot.addEventListener('pointerenter', () => cozyAudio.playHoverTick());
    grid.appendChild(slot);
  }
  body.appendChild(grid);

  const mRow = document.createElement('div');
  mRow.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;';
  for (const m of MUSEUM_MILESTONES) {
    const got = save.claimedMuseumMilestones.includes(m.count);
    const pill = document.createElement('span');
    pill.className = 'tag-pill';
    if (got) pill.style.background = '#cde8b2';
    pill.textContent = `${got ? '✓' : '○'} ${m.count} Finds: ${m.title}`;
    mRow.appendChild(pill);
  }
  body.appendChild(mRow);
}

// ── PHASE 3: SUNBEAM ISLE EXPANSION ZONE HUB ─────────────────────────────────

const TIDEPOOL_DISPLAY_ORDER = [2, 0, 3, 1]; // Shuffled non-sequential order so Secret Note #12 matters!

export function renderSunbeamIsleModal(host: LifeSimModalHost): void {
  const save = host.state.save;
  const seaGlass = save.ingredients.sea_glass ?? 0;
  const { body } = host.createStationShell(
    `🏝️ Sunbeam Isle · Cloverbrook Bay`,
    `💎 ${seaGlass} Golden Sea-Glass · 🐾 ${save.sunbeamIsle.coastalDogsBefriended.length}/${COASTAL_DOGS.length} Coastal Friends`,
    '820px'
  );

  const forageBar = document.createElement('div');
  forageBar.className = 'sd-station-note';
  forageBar.style.justifyContent = 'space-between';
  const visited = save.sunbeamIsle.visitedToday;
  forageBar.innerHTML = `<span>🌴 Year-round sunlit coastal meadow — gather daily Sea-Glass & Sunbeam Berries!</span>`;
  const gatherBtn = document.createElement('button');
  gatherBtn.className = `cozy-btn ${visited ? 'sage' : 'primary'}`;
  gatherBtn.dataset.focusKey = 'sunbeam-gather';
  gatherBtn.disabled = visited;
  gatherBtn.textContent = visited ? '✓ Gathered Today' : '💎 Gather Island Tide (+2 Sea-Glass)';
  gatherBtn.addEventListener('click', () => {
    save.sunbeamIsle.visitedToday = true;
    host.state.addIngredient('sea_glass', 2);
    host.state.addIngredient('summer_sunberry', 1);
    cozyAudio.playHeartChime();
    host.pushToast('🏝️ Gathered 2× Golden Sea-Glass & 1× Sunbeam Berry!');
    host.rerender();
  });
  forageBar.appendChild(gatherBtn);
  body.appendChild(forageBar);

  // Shuffled Tidepool Puzzle Trail -> Befriend Pebble!
  const tTitle = document.createElement('div');
  tTitle.className = 'sd-section-title';
  tTitle.innerHTML = `<span>🐚 Tidepool Puzzle Trail (${save.sunbeamIsle.tidepoolProgress}/4)</span><span>${save.sunbeamIsle.coastalDogsBefriended.includes('pebble') ? '✓ Pebble Befriended!' : 'Clue: Secret Note #12'}</span>`;
  body.appendChild(tTitle);

  const tRow = document.createElement('div');
  tRow.style.cssText = 'display:grid;grid-template-columns:repeat(4,1fr);gap:8px;';
  for (const idx of TIDEPOOL_DISPLAY_ORDER) {
    const label = SUNBEAM_ISLE_CONFIG.tidepoolSequence[idx];
    const lit = idx < save.sunbeamIsle.tidepoolProgress;
    const b = document.createElement('button');
    b.className = `cozy-btn ${lit ? 'sage' : ''}`;
    b.dataset.focusKey = `pool-${idx}`;
    b.disabled = lit || save.sunbeamIsle.tidepoolProgress >= 4;
    b.style.justifyContent = 'center';
    b.textContent = lit ? `✓ ${label}` : label;
    b.addEventListener('click', () => {
      const res = host.state.activateSunbeamPool(idx);
      host.pushToast(res.msg);
      if (res.ok) cozyAudio.playHeartChime();
      else cozyAudio.playClick();
      host.rerender();
    });
    tRow.appendChild(b);
  }
  body.appendChild(tRow);

  // Golden Sea-Glass Vendor
  const sTitle = document.createElement('div');
  sTitle.className = 'sd-section-title';
  sTitle.innerHTML = `<span>⛵ Sunbeam Pier Trader</span><span>Spend Golden Sea-Glass</span>`;
  body.appendChild(sTitle);

  const shopGrid = document.createElement('div');
  shopGrid.className = 'card-grid';
  for (const item of SUNBEAM_ISLE_CONFIG.seaGlassShop) {
    const owned = save.sunbeamIsle.purchasedShopIds.includes(item.id);
    const c = document.createElement('div');
    c.className = 'polaroid-card';
    c.innerHTML = `
      <strong>${item.icon} ${item.name}</strong>
      <div style="font-size:12.5px;color:var(--ink-secondary);">${item.desc}</div>
      <button class="cozy-btn ${owned ? 'sage' : seaGlass >= item.costSeaGlass ? 'primary' : 'ghost'}" data-focus-key="isle-shop-${item.id}" ${owned ? 'disabled' : ''} style="margin-top:auto;justify-content:center;">
        ${owned ? '✓ Unlocked' : `💎 Trade ${item.costSeaGlass} Sea-Glass`}
      </button>
    `;
    c.querySelector('button')?.addEventListener('click', () => {
      const res = host.state.buySunbeamItem(item.id);
      host.pushToast(res.msg);
      if (res.ok) cozyAudio.playRescueFanfare();
      host.rerender();
    });
    shopGrid.appendChild(c);
  }
  body.appendChild(shopGrid);
}

// ── PHASE 4: INTERACTIVE MULTI-BEAT HEART STORY MODAL ────────────────────────

export function renderHeartEventModal(
  host: LifeSimModalHost,
  villagerId: string,
  milestone: number,
  replayOnly = false
): void {
  const vDef = VILLAGER_DEFS.find((v) => v.id === villagerId);
  const cfg = VILLAGER_SCHEDULES[villagerId];
  const ev = cfg?.heartEvents.find((e) => e.hearts === milestone);
  if (!vDef || !ev) {
    host.closeModal();
    return;
  }

  const key = `${villagerId}_${milestone}_${replayOnly ? 'R' : 'N'}`;
  if (heartBeatKey !== key) {
    heartBeatKey = key;
    heartBeatIdx = 0;
    heartChoiceMade = null;
  }

  const leadDog = host.state.getWalkingPack()[0];
  const leadName = (leadDog && host.state.save.dogs[leadDog.id]?.name) || 'Bramble';
  const sub = (s: string) => s.replace(/\{packLeadName\}/g, leadName);

  const totalLines = ev.lines.length;
  const onChoiceBeat = Boolean(ev.choice) && heartBeatIdx >= totalLines && !heartChoiceMade;
  const onFinaleBeat = heartBeatIdx >= totalLines && (!ev.choice || Boolean(heartChoiceMade));

  const mood: 'neutral' | 'happy' | 'blush' | 'excited' = heartChoiceMade
    ? heartChoiceMade.mood
    : heartBeatIdx === 0
      ? 'neutral'
      : heartBeatIdx >= totalLines - 1
        ? milestone >= 8
          ? 'blush'
          : 'happy'
        : 'happy';

  const { body } = host.createStationShell(
    `💛 ${vDef.name} · ${ev.hearts}-Heart Story: “${ev.title}”`,
    replayOnly ? '📖 Memory Replay' : `Beat ${Math.min(heartBeatIdx + 1, totalLines + 1)}/${totalLines + 1}`,
    '700px'
  );

  const currentLine = heartChoiceMade
    ? sub(heartChoiceMade.reply)
    : sub(ev.lines[Math.min(heartBeatIdx, totalLines - 1)]);

  const perkMult =
    (hasSkillPerk(host.state.save, 'pack_harmony_pro') ? 1.3 : 1.0) *
    (hasSkillPerk(host.state.save, 'sanctuary_bond') ? 1.3 : 1.0);
  const previewW = Math.round((ev.rewardWarmth ?? (milestone === 2 ? 15 : 0)) * perkMult);

  body.innerHTML = `
    <div style="display:flex;gap:16px;align-items:center;">
      <div class="portrait-box" style="width:128px;height:128px;flex-shrink:0;">
        <img src="./assets/portraits/portrait_${vDef.id}_${mood}.png" alt="${vDef.name}" style="width:100%;height:100%;object-fit:contain;image-rendering:pixelated;" />
      </div>
      <div style="display:flex;flex-direction:column;gap:8px;font-size:15.5px;flex:1;">
        <div style="font-size:12px;font-weight:700;color:var(--ink-muted);text-transform:uppercase;">${vDef.name} · ${vDef.role}</div>
        <p style="margin:0;line-height:1.45;">${currentLine}</p>
        ${
          onFinaleBeat && !replayOnly
            ? `<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:4px;">
                 ${previewW > 0 ? `<span class="tag-pill" style="background:#ffe7a8;">✨ +${previewW} Warmth</span>` : ''}
                 ${ev.rewardRenown ? `<span class="tag-pill" style="background:#ffe7a8;">★ +${ev.rewardRenown} Renown</span>` : ''}
                 ${ev.rewardTreat ? `<span class="tag-pill" style="background:#cde8b2;">🎁 +1 ${getDisplayName(ev.rewardTreat)}</span>` : ''}
                 ${milestone === 2 ? `<span class="tag-pill" style="background:#ffdbe6;">❤️ Reveals a Loved Gift!</span>` : ''}
                 <span class="tag-pill">🏡 +35 Community XP</span>
               </div>`
            : ''
        }
      </div>
    </div>
    <div id="heart-ev-controls" style="display:flex;flex-wrap:wrap;justify-content:flex-end;gap:8px;margin-top:4px;"></div>
  `;

  const ctrl = body.querySelector('#heart-ev-controls') as HTMLDivElement;

  if (onChoiceBeat && ev.choice) {
    const promptEl = document.createElement('div');
    promptEl.style.cssText = 'width:100%;font-size:13px;font-weight:700;color:var(--ink-secondary);margin-bottom:2px;';
    promptEl.textContent = ev.choice.prompt;
    ctrl.appendChild(promptEl);
    ev.choice.options.forEach((opt, idx) => {
      const b = document.createElement('button');
      b.className = `cozy-btn ${idx === 0 ? 'primary' : ''}`;
      b.style.cssText = 'flex:1;min-width:220px;justify-content:center;white-space:normal;';
      b.textContent = sub(opt.label);
      b.addEventListener('click', () => {
        heartChoiceMade = { reply: opt.reply, mood: opt.mood };
        cozyAudio.playHeartChime();
        host.rerender();
      });
      ctrl.appendChild(b);
    });
  } else if (!onFinaleBeat) {
    const nextBtn = document.createElement('button');
    nextBtn.className = 'cozy-btn primary';
    nextBtn.innerHTML = `${glyphHTML('interact', inputManager.mode)} Next ▸`;
    nextBtn.addEventListener('click', () => {
      heartBeatIdx += 1;
      cozyAudio.playClick();
      host.rerender();
    });
    ctrl.appendChild(nextBtn);
  } else {
    const doneBtn = document.createElement('button');
    doneBtn.className = 'cozy-btn primary';
    doneBtn.id = 'btn-finish-heart-ev';
    doneBtn.innerHTML = replayOnly
      ? `${glyphHTML('interact', inputManager.mode)} Close Memory`
      : `${glyphHTML('interact', inputManager.mode)} 💛 Complete Story & Claim`;
    doneBtn.addEventListener('click', (e) => {
      if (!replayOnly) {
        const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
        const res = host.state.finishHeartEventDetailed(villagerId, milestone, Boolean(heartChoiceMade));
        cozyAudio.playRescueFanfare();
        if (res.warmth > 0) host.onRewardEarned('warmth', res.warmth, rect.left + rect.width * 0.5, rect.top);
        if (res.renown > 0) host.onRewardEarned('renown', res.renown, rect.left + rect.width * 0.5, rect.top + 14);
        if (res.msg) host.pushToast(res.msg);
      }
      heartBeatKey = '';
      host.closeModal();
    });
    ctrl.appendChild(doneBtn);
  }
}

// ── PHASE 4: INTERACTIVE SEASONAL FESTIVAL PAVILION (5 REAL MICRO-GAMES!) ────

export function renderFestivalModal(host: LifeSimModalHost, festival: FestivalDef): void {
  const save = host.state.save;
  const attendedKey = `Y${save.year}_${festival.id}`;
  const attended = save.attendedFestivals.includes(attendedKey);
  const fKey = `${save.year}_${festival.id}`;
  if (festStateKey !== fKey) {
    festStateKey = fKey;
    festEggOpened = [];
    festEggTargets = [1, 3, 5, 6]; // deterministic cozy pattern rotated by year
    festGrangePicks = [];
    festFetchHits = 0;
    festFetchRemaining = 0;
    festFetchActiveTarget = -1;
    festDoneScore = null;
  }

  const { body } = host.createStationShell(
    `${festival.icon} ${festival.name}`,
    `${SEASON_DATA_MAP[festival.season].label} Day ${festival.day} · Cloverbrook Square`,
    '800px'
  );

  body.innerHTML = `
    <div class="sd-station-note">
      <span>${festival.icon} <strong>${festival.desc}</strong></span>
    </div>
  `;

  const gameBox = document.createElement('div');
  gameBox.className = 'polaroid-card';
  gameBox.style.gap = '10px';

  const completeWithScore = (score: number, evTarget?: HTMLElement | null) => {
    const res = host.state.finishFestivalEvent(festival, score);
    festDoneScore = score;
    cozyAudio.playRescueFanfare();
    const rect = evTarget?.getBoundingClientRect();
    if (res.warmth > 0) host.onRewardEarned('warmth', res.warmth, rect ? rect.left + rect.width * 0.5 : undefined, rect?.top);
    if (res.renown > 0) host.onRewardEarned('renown', res.renown, rect ? rect.left + rect.width * 0.5 : undefined, rect ? rect.top + 14 : undefined);
    host.pushToast(res.msg);
    host.rerender();
  };

  const titleEl = document.createElement('strong');
  titleEl.style.fontSize = '16px';
  titleEl.textContent = `🏆 Festival Activity · ${
    attended
      ? `Completed (Best: ${save.festivalHighScore[festival.id] ?? 0} pts)`
      : `First-Place Prize: +${festival.prizeWarmth} ✨ & +${festival.prizeRenown} ★`
  }`;
  gameBox.appendChild(titleEl);

  if (festDoneScore !== null) {
    const resEl = document.createElement('div');
    resEl.style.cssText = 'display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;';
    resEl.innerHTML = `<span style="font-size:14.5px;color:#2e6b29;font-weight:700;">🎉 Finished with ${festDoneScore} pts! The whole village cheered for your pack!</span>`;
    const again = document.createElement('button');
    again.className = 'cozy-btn';
    again.textContent = '🔁 Play Encore Round';
    again.addEventListener('click', () => {
      festEggOpened = [];
      festGrangePicks = [];
      festFetchHits = 0;
      festFetchRemaining = 0;
      festFetchActiveTarget = -1;
      festDoneScore = null;
      host.rerender();
    });
    resEl.appendChild(again);
    gameBox.appendChild(resEl);
  } else if (festival.minigameKind === 'egg_sniff') {
    const foundCnt = festEggOpened.filter((i) => festEggTargets.includes(i)).length;
    const triesLeft = Math.max(0, 6 - festEggOpened.length);
    const sub = document.createElement('div');
    sub.style.cssText = 'font-size:13.5px;color:var(--ink-secondary);';
    sub.textContent = `Sniff the 8 festive clover bushes to uncover 4 hidden treasures! Found: ${foundCnt}/4 · Sniffs left: ${triesLeft}`;
    gameBox.appendChild(sub);

    const grid = document.createElement('div');
    grid.style.cssText = 'display:grid;grid-template-columns:repeat(4,1fr);gap:8px;';
    for (let i = 0; i < 8; i++) {
      const opened = festEggOpened.includes(i);
      const isHit = festEggTargets.includes(i);
      const b = document.createElement('button');
      b.className = `cozy-btn ${opened ? (isHit ? 'sage' : 'ghost') : 'primary'}`;
      b.dataset.focusKey = `fest-egg-${i}`;
      b.disabled = opened;
      b.style.cssText = 'justify-content:center;padding:10px;';
      b.textContent = opened ? (isHit ? `${festival.icon} Found!` : '🍃 Leaves') : '🌿 Sniff Bush';
      b.addEventListener('click', (e) => {
        festEggOpened.push(i);
        const nowFound = festEggOpened.filter((idx) => festEggTargets.includes(idx)).length;
        if (isHit) cozyAudio.playHeartChime();
        else cozyAudio.playClick();
        if (nowFound >= 4 || festEggOpened.length >= 6) {
          completeWithScore(45 + nowFound * 15, e.currentTarget as HTMLElement);
        } else {
          host.rerender();
        }
      });
      grid.appendChild(b);
    }
    gameBox.appendChild(grid);
  } else if (festival.minigameKind === 'grange_display') {
    const owned: { id: string; label: string; score: number }[] = [];
    for (const tr of TREAT_RECIPES) {
      if ((save.treats[tr.id as TreatId] ?? 0) > 0) {
        owned.push({ id: `t:${tr.id}`, label: `${tr.icon} ${tr.name}`, score: tr.pepRestore && tr.pepRestore >= 50 ? 28 : 18 });
      }
    }
    for (const ing of Object.values(INGREDIENTS)) {
      if ((save.ingredients[ing.id as IngredientId] ?? 0) > 0) {
        owned.push({ id: `i:${ing.id}`, label: `${ing.icon} ${ing.name}`, score: (ing.warmthValue ?? 8) + 8 });
      }
    }
    const sub = document.createElement('div');
    sub.style.cssText = 'font-size:13.5px;color:var(--ink-secondary);';
    sub.textContent = `Pick up to 4 different items from your satchel for Maren’s Grange Table (${festGrangePicks.length}/4 placed — kept safely after judging!):`;
    gameBox.appendChild(sub);

    const pickRow = document.createElement('div');
    pickRow.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;';
    for (const item of owned.slice(0, 12)) {
      const picked = festGrangePicks.includes(item.id);
      const b = document.createElement('button');
      b.className = `cozy-btn ${picked ? 'sage' : ''}`;
      b.style.cssText = 'font-size:12.5px;padding:5px 9px;';
      b.textContent = `${picked ? '✓ ' : ''}${item.label}`;
      b.addEventListener('click', () => {
        if (picked) festGrangePicks = festGrangePicks.filter((x) => x !== item.id);
        else if (festGrangePicks.length < 4) festGrangePicks.push(item.id);
        cozyAudio.playClick();
        host.rerender();
      });
      pickRow.appendChild(b);
    }
    gameBox.appendChild(pickRow);

    const judgeBtn = document.createElement('button');
    judgeBtn.className = 'cozy-btn primary';
    judgeBtn.style.alignSelf = 'flex-start';
    judgeBtn.textContent = `🏅 Submit Grange Display (${festGrangePicks.length}/4 items)`;
    judgeBtn.addEventListener('click', (e) => {
      const itemPts = festGrangePicks.reduce((acc, pid) => acc + (owned.find((o) => o.id === pid)?.score ?? 14), 0);
      completeWithScore(30 + itemPts + host.state.getWalkingPack().length * 5, e.currentTarget as HTMLElement);
    });
    gameBox.appendChild(judgeBtn);
  } else if (festival.minigameKind === 'treat_tasting' || festival.minigameKind === 'gift_exchange') {
    const isSwap = festival.minigameKind === 'gift_exchange';
    const barks = (festival as FestivalDef & { exchangeBarks?: string[] }).exchangeBarks ?? [
      '“Thank you for not poisoning the cookies this year.” — “You are welcome!”',
      'Someone unwrapped a keepsake fox-in-a-beanie cookie tin!',
      'Freshly braided Nutella star bread steams beside the town square bonfire.'
    ];
    if (isSwap && barks.length > 0) {
      const chatter = document.createElement('div');
      chatter.className = 'sd-station-note';
      chatter.style.cssText = 'flex-direction:column;align-items:flex-start;gap:4px;font-size:13px;background:#fff6dc;';
      chatter.innerHTML = barks.map((line) => `<div>💬 ${line}</div>`).join('');
      gameBox.appendChild(chatter);
    }
    const sub = document.createElement('div');
    sub.style.cssText = 'font-size:13.5px;color:var(--ink-secondary);';
    sub.textContent = isSwap
      ? 'Choose a festive treat or forage gift to wrap for Cloverbrook’s Starlight Gift Exchange!'
      : 'Pick a baked treat to share on the communal Cloverbrook tasting blanket!';
    gameBox.appendChild(sub);

    const optRow = document.createElement('div');
    optRow.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;';
    const treatsOwned = TREAT_RECIPES.filter((r) => (save.treats[r.id as TreatId] ?? 0) > 0);
    if (treatsOwned.length === 0) {
      const freeBtn = document.createElement('button');
      freeBtn.className = 'cozy-btn primary';
      freeBtn.textContent = `${festival.icon} Join with Clover Tea & Pack Cheer!`;
      freeBtn.addEventListener('click', (e) => {
        if (isSwap) host.pushToast(`🎁 Noice! ${barks[0]}`);
        completeWithScore(72, e.currentTarget as HTMLElement);
      });
      optRow.appendChild(freeBtn);
    } else {
      for (const tr of treatsOwned) {
        const b = document.createElement('button');
        b.className = 'cozy-btn primary';
        b.style.fontSize = '13px';
        b.textContent = `${tr.icon} Share ${tr.name} (×${save.treats[tr.id as TreatId]})`;
        b.addEventListener('click', (e) => {
          const lovedCount = Object.keys(VILLAGER_SCHEDULES).filter((vid) => getGiftTaste(vid, tr.id) === 'loved').length;
          if (isSwap) host.pushToast(`🎁 Noice! ${barks[lovedCount % barks.length]}`);
          completeWithScore(65 + lovedCount * 15 + Math.round((tr.pepRestore ?? 24) * 0.3), e.currentTarget as HTMLElement);
        });
        optRow.appendChild(b);
      }
    }
    gameBox.appendChild(optRow);
  } else {
    // fetch_showcase: Interactive 6-Ring Target Catch Rally!
    if (festFetchRemaining <= 0) {
      const startBtn = document.createElement('button');
      startBtn.className = 'cozy-btn primary';
      startBtn.style.alignSelf = 'flex-start';
      startBtn.textContent = `🎾 Start 6-Throw Paw Relay Showcase!`;
      startBtn.addEventListener('click', () => {
        festFetchHits = 0;
        festFetchRemaining = 6;
        festFetchActiveTarget = Math.floor(Math.random() * 6);
        cozyAudio.playClick();
        host.rerender();
      });
      gameBox.appendChild(startBtn);
    } else {
      const sub = document.createElement('div');
      sub.style.cssText = 'font-size:13.5px;color:var(--ink-secondary);';
      sub.textContent = `Toss the ball through the glowing ⭐ ring! Throws left: ${festFetchRemaining} · Ring Catches: ${festFetchHits}`;
      gameBox.appendChild(sub);

      const ringGrid = document.createElement('div');
      ringGrid.style.cssText = 'display:grid;grid-template-columns:repeat(3,1fr);gap:8px;';
      for (let i = 0; i < 6; i++) {
        const isStar = i === festFetchActiveTarget;
        const b = document.createElement('button');
        b.className = `cozy-btn ${isStar ? 'primary' : ''}`;
        b.dataset.focusKey = `fest-ring-${i}`;
        b.style.cssText = 'justify-content:center;padding:12px;';
        b.textContent = isStar ? '⭐ Catch Ring!' : '🌊 Ripple';
        b.addEventListener('click', (e) => {
          if (isStar) {
            festFetchHits += 1;
            cozyAudio.playHeartChime();
          } else {
            cozyAudio.playClick();
          }
          festFetchRemaining -= 1;
          if (festFetchRemaining <= 0) {
            completeWithScore(40 + festFetchHits * 12, e.currentTarget as HTMLElement);
          } else {
            festFetchActiveTarget = (festFetchActiveTarget + 1 + Math.floor(Math.random() * 4)) % 6;
            host.rerender();
          }
        });
        ringGrid.appendChild(b);
      }
      gameBox.appendChild(ringGrid);
    }
  }
  body.appendChild(gameBox);

  // Limited-Time Festival Shop
  const shopTitle = document.createElement('div');
  shopTitle.className = 'sd-section-title';
  shopTitle.innerHTML = `<span>🎪 Limited-Time Festival Stall</span><span>✨ ${save.warmth} Warmth</span>`;
  body.appendChild(shopTitle);

  const sRow = document.createElement('div');
  sRow.className = 'card-grid';
  festival.shopItems.forEach((item, idx) => {
    const card = document.createElement('div');
    card.className = 'polaroid-card';
    card.innerHTML = `
      <strong>${item.name}</strong>
      <button class="cozy-btn ${save.warmth >= item.costWarmth ? 'primary' : 'ghost'}" data-focus-key="fest-buy-${idx}" style="margin-top:auto;justify-content:center;">Buy · ${item.costWarmth} ✨</button>
    `;
    card.querySelector('button')?.addEventListener('click', () => {
      const res = host.state.buyFestivalItem(festival.id, idx);
      host.pushToast(res.msg);
      if (res.ok) cozyAudio.playHeartChime();
      host.rerender();
    });
    sRow.appendChild(card);
  });
  body.appendChild(sRow);
}

// ── POCKET BINDER ADDITIONS: SKILLS & SECRET NOTES SECTIONS ──────────────────

export function appendSkillsAndNotesToJournal(host: LifeSimModalHost, body: HTMLDivElement): void {
  const save = host.state.save;

  const skTitle = document.createElement('div');
  skTitle.className = 'sd-section-title';
  skTitle.innerHTML = `<span>⭐ Handler Skills (Lv 1–10)</span><span>${save.pendingSkillChoices.length > 0 ? '🎉 Perk Choice Ready!' : 'Perks at Lv 5 & Lv 10'}</span>`;
  body.appendChild(skTitle);

  if (save.pendingSkillChoices.length > 0) {
    const pickBtn = document.createElement('button');
    pickBtn.className = 'cozy-btn primary';
    pickBtn.textContent = `⭐ Choose ${save.pendingSkillChoices.length} Pending Skill Profession Perk!`;
    pickBtn.addEventListener('click', () => {
      const hostAny = host as unknown as { openSkillPerk?: () => void };
      if (hostAny.openSkillPerk) hostAny.openSkillPerk();
    });
    body.appendChild(pickBtn);
  }

  const skGrid = document.createElement('div');
  skGrid.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:8px;';
  for (const def of SKILL_DEFS) {
    const st = save.skills[def.id as SkillId];
    const nextXp = SKILL_XP_THRESHOLDS[Math.min(9, st.level)] ?? 1740;
    const prevXp = SKILL_XP_THRESHOLDS[Math.max(0, st.level - 1)] ?? 0;
    const pct = st.level >= 10 ? 100 : Math.min(100, Math.round(((st.xp - prevXp) / Math.max(1, nextXp - prevXp)) * 100));
    const el = document.createElement('div');
    el.className = 'polaroid-card';
    el.tabIndex = 0; // Controller-focusable so couch players can scroll smoothly down Journal!
    el.style.gap = '4px';
    el.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <strong>${def.icon} ${def.name}</strong>
        <span class="tag-pill">Lv ${st.level}/10</span>
      </div>
      <div class="trust-meter" style="height:8px;"><div class="trust-meter-fill" style="width:${pct}%"></div></div>
      <div style="font-size:12px;color:var(--ink-secondary);">${st.perkLv5 ? `★ ${getDisplayName(st.perkLv5)}` : 'Lv 5 perk locked'}${st.perkLv10 ? ` · ★★ ${getDisplayName(st.perkLv10)}` : ''}</div>
    `;
    skGrid.appendChild(el);
  }
  body.appendChild(skGrid);

  const nTitle = document.createElement('div');
  nTitle.className = 'sd-section-title';
  nTitle.innerHTML = `<span>📜 Secret Trail Notes (${save.foundSecretNotes.length}/${SECRET_NOTES.length})</span><span>Found in Geodes, Bottles & Expeditions</span>`;
  body.appendChild(nTitle);

  if (save.foundSecretNotes.length === 0) {
    const empty = document.createElement('div');
    empty.tabIndex = 0;
    empty.style.cssText = 'font-size:13px;color:var(--ink-muted);';
    empty.textContent = 'Crack Mossy Geodes or Corked River Bottles at Jun’s Bookshop to discover hidden valley notes!';
    body.appendChild(empty);
  } else {
    const nGrid = document.createElement('div');
    nGrid.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:8px;';
    for (const noteId of save.foundSecretNotes) {
      const n = SECRET_NOTES.find((x) => x.id === noteId);
      if (!n) continue;
      const card = document.createElement('div');
      card.className = 'polaroid-card';
      card.tabIndex = 0;
      card.style.gap = '4px';
      card.innerHTML = `
        <strong>📜 Note #${n.num} · ${n.title}</strong>
        <div style="font-size:12.5px;color:var(--ink-secondary);">${n.body}</div>
      `;
      if (n.stashRewardWarmth && !save.claimedNoteStashes.includes(n.id)) {
        const b = document.createElement('button');
        b.className = 'cozy-btn primary';
        b.style.marginTop = '4px';
        b.textContent = `🌰 Claim Secret Stash (+${n.stashRewardWarmth} ✨)`;
        b.addEventListener('click', () => {
          const res = host.state.claimNoteStash(n.id);
          host.pushToast(res.msg);
          if (res.ok) cozyAudio.playHeartChime();
          host.rerender();
        });
        card.appendChild(b);
      }
      nGrid.appendChild(card);
    }
    body.appendChild(nGrid);
  }

  const lTitle = document.createElement('div');
  lTitle.className = 'sd-section-title';
  lTitle.innerHTML = `<span>🌊 Seasonal Creek Legends (${save.caughtLegendaries.length}/4)</span><span>Skim at Willow Creek & Starlight Lake</span>`;
  body.appendChild(lTitle);
  const lRow = document.createElement('div');
  lRow.tabIndex = 0;
  lRow.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;';
  const legends = [
    ['legend_spring_koi', '🌸 Blossom Koi (Spring)'],
    ['legend_summer_glass', '🏺 Sunburst Amphora (Summer)'],
    ['legend_fall_lantern', '🍁 Amber Millstone (Fall)'],
    ['legend_winter_star', '❄️ Frostlight Starfish (Winter)']
  ];
  for (const [id, label] of legends) {
    const got = save.caughtLegendaries.includes(id);
    const pill = document.createElement('span');
    pill.className = 'tag-pill';
    if (got) pill.style.background = '#cde8b2';
    pill.textContent = `${got ? '✓' : '?'} ${got ? label : 'Mystery Seasonal Legend'}`;
    lRow.appendChild(pill);
  }
  body.appendChild(lRow);
}

export function getFestivalBannerForHud(save: GameStateManager['save']): string | null {
  const f = getFestivalForDate(save.season, save.day);
  if (f) return `${f.icon} ${f.name} Today!`;
  const bday = getBirthdayVillager(save.season, save.day);
  if (bday) {
    const vd = VILLAGER_DEFS.find((v) => v.id === bday);
    if (vd) return `🎂 ${vd.name}’s Birthday (8× Gift!)`;
  }
  return null;
}

// Full-Satchel Gift Picker + Opt-In Heart Story Invitation + Companion Milestones!
export function buildVillagerGiftRow(
  host: LifeSimModalHost,
  villagerId: string,
  callbacks?: {
    onOpenHeartEvent?: (milestone: number) => void;
    onGiftReaction?: (mood: 'neutral' | 'happy' | 'blush' | 'excited', quote: string) => void;
  }
): HTMLDivElement {
  const save = host.state.save;
  const v = save.villagers[villagerId];
  const wrap = document.createElement('div');
  wrap.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;margin-top:6px;align-items:center;';

  // 1. Prominent Opt-In Heart Story Invitation Button (ZERO unasked-for walking pop-ups!)
  const eligibleEv = getNextEligibleHeartEvent(save, villagerId);
  if (eligibleEv && callbacks?.onOpenHeartEvent) {
    const storyBtn = document.createElement('button');
    storyBtn.className = 'cozy-btn primary';
    storyBtn.style.cssText = 'font-size:13px;padding:6px 11px;background:linear-gradient(180deg,#ffe074,#e8a62d);color:#3a1d09;';
    storyBtn.textContent = `💛 Share ${eligibleEv.hearts}-Heart Story: “${eligibleEv.title}”`;
    storyBtn.addEventListener('click', () => {
      callbacks.onOpenHeartEvent!(eligibleEv.hearts);
    });
    wrap.appendChild(storyBtn);
  }

  // 2. Full-Satchel Gift Selector (ALL owned treats & ingredients, prioritized by discovered Loved/Liked tastes!)
  if (!v.giftedToday) {
    const giftable: { id: string; label: string; qty: number; rank: number; badge: string }[] = [];
    const tasteRank = (id: string) => {
      const disc = v.discoveredTastes[id];
      if (disc === 'loved') return { rank: 0, badge: '❤️ ' };
      if (disc === 'liked') return { rank: 1, badge: '💛 ' };
      if (disc === 'disliked' || disc === 'hated') return { rank: 3, badge: '💦 ' };
      return { rank: 2, badge: '' };
    };
    for (const rec of TREAT_RECIPES) {
      const qty = save.treats[rec.id as TreatId] ?? 0;
      if (qty > 0) {
        const t = tasteRank(rec.id);
        giftable.push({ id: rec.id, label: `${rec.icon} ${rec.name}`, qty, rank: t.rank, badge: t.badge });
      }
    }
    for (const ing of Object.values(INGREDIENTS)) {
      const qty = save.ingredients[ing.id as IngredientId] ?? 0;
      if (qty > 0) {
        const t = tasteRank(ing.id);
        giftable.push({ id: ing.id, label: `${ing.icon} ${ing.name}`, qty, rank: t.rank, badge: t.badge });
      }
    }
    giftable.sort((a, b) => a.rank - b.rank);

    if (giftable.length > 0) {
      const sel = document.createElement('select');
      sel.className = 'cozy-select';
      sel.style.cssText = 'max-width:240px;font-size:13px;padding:5px 8px;';
      for (const g of giftable) {
        const opt = document.createElement('option');
        opt.value = g.id;
        opt.textContent = `${g.badge}${g.label} (×${g.qty})`;
        sel.appendChild(opt);
      }
      const giveBtn = document.createElement('button');
      giveBtn.className = 'cozy-btn sage';
      giveBtn.style.cssText = 'font-size:12.5px;padding:6px 10px;';
      giveBtn.textContent = '🎁 Offer Gift';
      giveBtn.addEventListener('click', () => {
        const chosenId = sel.value;
        const res = host.state.giftVillager(villagerId, chosenId);
        host.pushToast(res.msg);
        if (res.ok) {
          if (res.taste === 'loved' || res.taste === 'liked') {
            cozyAudio.playHeartChime();
          } else {
            cozyAudio.playClick();
          }
          const mood: 'neutral' | 'happy' | 'blush' | 'excited' =
            res.taste === 'loved'
              ? 'excited'
              : res.taste === 'liked'
                ? 'happy'
                : 'neutral';
          const reactQuote =
            res.taste === 'loved'
              ? `“Oh!! ${getDisplayName(chosenId)} is my absolute favorite! Thank you so much!”`
              : res.taste === 'liked'
                ? `“How thoughtful—I really enjoy ${getDisplayName(chosenId)}!”`
                : res.taste === 'neutral'
                  ? `“Aw, thanks for bringing me ${getDisplayName(chosenId)}!”`
                  : `“Oh, um… thanks for thinking of me! Maybe a different treat next time.”`;
          callbacks?.onGiftReaction?.(mood, reactQuote);
        }
        host.rerender();
      });
      wrap.append(sel, giveBtn);
    }
  } else {
    const donePill = document.createElement('span');
    donePill.className = 'tag-pill';
    donePill.textContent = '✓ Gifted today';
    wrap.appendChild(donePill);
  }

  // 3. Close Companion / Sanctuary Roommate milestone items!
  if (!v.dating && v.hearts >= 6) {
    const charmBtn = document.createElement('button');
    charmBtn.className = 'cozy-btn sage';
    charmBtn.style.cssText = 'font-size:12.5px;padding:5px 9px;';
    charmBtn.textContent = '🍀 Clover Charm (50 ✨)';
    charmBtn.addEventListener('click', () => {
      const res = host.state.giveCloverCharm(villagerId);
      host.pushToast(res.msg);
      if (res.ok) {
        cozyAudio.playRescueFanfare();
        callbacks?.onGiftReaction?.('blush', '“A Clover Keepsake Charm?! I’ll wear this every single day!”');
      }
      host.rerender();
    });
    wrap.appendChild(charmBtn);
  } else if (v.dating && !v.roommate && v.hearts >= 8) {
    const keyBtn = document.createElement('button');
    keyBtn.className = 'cozy-btn primary';
    keyBtn.style.cssText = 'font-size:12.5px;padding:5px 9px;';
    keyBtn.textContent = '🔑 Sanctuary Hearth Key (100 ✨)';
    keyBtn.addEventListener('click', () => {
      const res = host.state.giveHearthKey(villagerId);
      host.pushToast(res.msg);
      if (res.ok) {
        cozyAudio.playRescueFanfare();
        callbacks?.onGiftReaction?.('blush', '“I’d be honored to share Sanctuary Home with you and the pack! See you by the hearth!”');
      }
      host.rerender();
    });
    wrap.appendChild(keyBtn);
  }
  return wrap;
}
