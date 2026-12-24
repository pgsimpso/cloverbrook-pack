export type InputMode = 'kbm' | 'xbox' | 'playstation' | 'switch' | 'generic';

export type GameAction =
  | 'interact'
  | 'cancel'
  | 'pet'
  | 'treat'
  | 'almanac'
  | 'whistle'
  | 'sniff'
  | 'fetch'
  | 'crouch'
  | 'packWait'
  | 'map'
  | 'board'
  | 'satchel'
  | 'social'
  | 'postcard'
  | 'move'
  | 'brush'
  | 'tabPrev'
  | 'tabNext';

export interface GamepadFrameState {
  moveX: number;
  moveZ: number;
  rightX: number;
  rightY: number;
  crouchHeld: boolean;
  justPressed: Set<GameAction>;
  navDir: { x: number; y: number };
}

interface GlyphSpec {
  label: string;
  cls: string;
}

const DEADZONE = 0.17;

export function detectControllerKind(id: string): Exclude<InputMode, 'kbm'> {
  const s = id.toLowerCase();
  if (
    s.includes('dualsense') ||
    s.includes('dualshock') ||
    s.includes('playstation') ||
    s.includes('sony') ||
    s.includes('054c') ||
    s.includes('wireless controller')
  ) {
    return 'playstation';
  }
  if (
    s.includes('nintendo') ||
    s.includes('switch') ||
    s.includes('joy-con') ||
    s.includes('pro controller') ||
    s.includes('057e')
  ) {
    return 'switch';
  }
  if (
    s.includes('xbox') ||
    s.includes('xinput') ||
    s.includes('microsoft') ||
    s.includes('045e') ||
    s.includes('8bitdo')
  ) {
    return 'xbox';
  }
  return 'generic';
}

export function getControllerDisplayName(mode: InputMode): string {
  switch (mode) {
    case 'xbox':
      return 'Xbox Controller';
    case 'playstation':
      return 'PlayStation Controller';
    case 'switch':
      return 'Nintendo Controller';
    case 'generic':
      return 'Gamepad';
    default:
      return 'Keyboard & Mouse';
  }
}

const GLYPH_MAP: Record<InputMode, Record<GameAction, GlyphSpec>> = {
  kbm: {
    interact: { label: 'E', cls: 'glyph-kbm' },
    cancel: { label: 'Esc', cls: 'glyph-kbm' },
    pet: { label: 'R', cls: 'glyph-kbm' },
    treat: { label: 'T', cls: 'glyph-kbm' },
    almanac: { label: 'J', cls: 'glyph-kbm' },
    whistle: { label: 'Q', cls: 'glyph-kbm' },
    sniff: { label: 'F', cls: 'glyph-kbm' },
    fetch: { label: 'G', cls: 'glyph-kbm' },
    crouch: { label: 'Shift', cls: 'glyph-kbm' },
    packWait: { label: 'X', cls: 'glyph-kbm' },
    map: { label: 'M', cls: 'glyph-kbm' },
    board: { label: 'B', cls: 'glyph-kbm' },
    satchel: { label: 'I', cls: 'glyph-kbm' },
    social: { label: 'N', cls: 'glyph-kbm' },
    postcard: { label: 'P', cls: 'glyph-kbm' },
    move: { label: 'WASD', cls: 'glyph-kbm' },
    brush: { label: 'Drag', cls: 'glyph-kbm' },
    tabPrev: { label: '[', cls: 'glyph-kbm' },
    tabNext: { label: ']', cls: 'glyph-kbm' }
  },
  xbox: {
    interact: { label: 'A', cls: 'glyph-face glyph-xb-a' },
    cancel: { label: 'B', cls: 'glyph-face glyph-xb-b' },
    pet: { label: 'X', cls: 'glyph-face glyph-xb-x' },
    treat: { label: 'L3', cls: 'glyph-stick' },
    almanac: { label: 'Y', cls: 'glyph-face glyph-xb-y' },
    whistle: { label: 'LB', cls: 'glyph-bumper' },
    sniff: { label: 'RB', cls: 'glyph-bumper' },
    fetch: { label: 'R3', cls: 'glyph-stick' },
    crouch: { label: 'LT', cls: 'glyph-bumper' },
    packWait: { label: 'RT', cls: 'glyph-bumper' },
    map: { label: 'View', cls: 'glyph-bumper' },
    board: { label: 'Menu', cls: 'glyph-bumper' },
    satchel: { label: '◀', cls: 'glyph-dpad' },
    social: { label: '▶', cls: 'glyph-dpad' },
    postcard: { label: '▼', cls: 'glyph-dpad' },
    move: { label: 'LS', cls: 'glyph-stick' },
    brush: { label: 'RS', cls: 'glyph-stick' },
    tabPrev: { label: 'LB', cls: 'glyph-bumper' },
    tabNext: { label: 'RB', cls: 'glyph-bumper' }
  },
  playstation: {
    interact: { label: '✕', cls: 'glyph-face glyph-ps-cross' },
    cancel: { label: '◯', cls: 'glyph-face glyph-ps-circle' },
    pet: { label: '□', cls: 'glyph-face glyph-ps-square' },
    treat: { label: 'L3', cls: 'glyph-stick' },
    almanac: { label: '△', cls: 'glyph-face glyph-ps-tri' },
    whistle: { label: 'L1', cls: 'glyph-bumper' },
    sniff: { label: 'R1', cls: 'glyph-bumper' },
    fetch: { label: 'R3', cls: 'glyph-stick' },
    crouch: { label: 'L2', cls: 'glyph-bumper' },
    packWait: { label: 'R2', cls: 'glyph-bumper' },
    map: { label: 'Share', cls: 'glyph-bumper' },
    board: { label: 'Opt', cls: 'glyph-bumper' },
    satchel: { label: '◀', cls: 'glyph-dpad' },
    social: { label: '▶', cls: 'glyph-dpad' },
    postcard: { label: '▼', cls: 'glyph-dpad' },
    move: { label: 'L-Stick', cls: 'glyph-stick' },
    brush: { label: 'R-Stick', cls: 'glyph-stick' },
    tabPrev: { label: 'L1', cls: 'glyph-bumper' },
    tabNext: { label: 'R1', cls: 'glyph-bumper' }
  },
  switch: {
    interact: { label: 'B', cls: 'glyph-face glyph-sw' },
    cancel: { label: 'A', cls: 'glyph-face glyph-sw' },
    pet: { label: 'Y', cls: 'glyph-face glyph-sw' },
    treat: { label: 'L-Click', cls: 'glyph-stick' },
    almanac: { label: 'X', cls: 'glyph-face glyph-sw' },
    whistle: { label: 'L', cls: 'glyph-bumper' },
    sniff: { label: 'R', cls: 'glyph-bumper' },
    fetch: { label: 'R-Click', cls: 'glyph-stick' },
    crouch: { label: 'ZL', cls: 'glyph-bumper' },
    packWait: { label: 'ZR', cls: 'glyph-bumper' },
    map: { label: '−', cls: 'glyph-bumper' },
    board: { label: '+', cls: 'glyph-bumper' },
    satchel: { label: '◀', cls: 'glyph-dpad' },
    social: { label: '▶', cls: 'glyph-dpad' },
    postcard: { label: '▼', cls: 'glyph-dpad' },
    move: { label: 'L-Stick', cls: 'glyph-stick' },
    brush: { label: 'R-Stick', cls: 'glyph-stick' },
    tabPrev: { label: 'L', cls: 'glyph-bumper' },
    tabNext: { label: 'R', cls: 'glyph-bumper' }
  },
  generic: {
    interact: { label: 'A', cls: 'glyph-face glyph-gen' },
    cancel: { label: 'B', cls: 'glyph-face glyph-gen' },
    pet: { label: 'X', cls: 'glyph-face glyph-gen' },
    treat: { label: 'L3', cls: 'glyph-stick' },
    almanac: { label: 'Y', cls: 'glyph-face glyph-gen' },
    whistle: { label: 'LB', cls: 'glyph-bumper' },
    sniff: { label: 'RB', cls: 'glyph-bumper' },
    fetch: { label: 'R3', cls: 'glyph-stick' },
    crouch: { label: 'LT', cls: 'glyph-bumper' },
    packWait: { label: 'RT', cls: 'glyph-bumper' },
    map: { label: 'Select', cls: 'glyph-bumper' },
    board: { label: 'Start', cls: 'glyph-bumper' },
    satchel: { label: '◀', cls: 'glyph-dpad' },
    social: { label: '▶', cls: 'glyph-dpad' },
    postcard: { label: '▼', cls: 'glyph-dpad' },
    move: { label: 'LS', cls: 'glyph-stick' },
    brush: { label: 'RS', cls: 'glyph-stick' },
    tabPrev: { label: 'LB', cls: 'glyph-bumper' },
    tabNext: { label: 'RB', cls: 'glyph-bumper' }
  }
};

export function glyphHTML(action: GameAction, mode: InputMode): string {
  const g = GLYPH_MAP[mode][action];
  return `<span class="input-glyph ${g.cls}">${g.label}</span>`;
}

export function glyphText(action: GameAction, mode: InputMode): string {
  return GLYPH_MAP[mode][action].label;
}

function applyRadialDeadzone(x: number, y: number): { x: number; y: number } {
  const mag = Math.hypot(x, y);
  if (mag < DEADZONE) return { x: 0, y: 0 };
  const scaled = Math.min(1, (mag - DEADZONE) / (1 - DEADZONE));
  return { x: (x / mag) * scaled, y: (y / mag) * scaled };
}

class InputManager {
  public mode: InputMode = 'kbm';
  public leftStick = { x: 0, y: 0 };
  public rightStick = { x: 0, y: 0 };
  private modeListeners = new Set<(mode: InputMode, connectedName?: string) => void>();
  private prevButtons: boolean[] = [];
  private navRepeatTimer = 0;
  private prevNavX = 0;
  private prevNavY = 0;
  private lastMouseX = 0;
  private lastMouseY = 0;
  private lockedDebugMode: InputMode | null = null;

  constructor() {
    const param = new URLSearchParams(window.location.search).get('input');
    if (param === 'xbox' || param === 'playstation' || param === 'switch' || param === 'generic' || param === 'kbm') {
      this.mode = param;
      this.lockedDebugMode = param;
    }

    window.addEventListener('gamepadconnected', (e) => {
      const kind = detectControllerKind(e.gamepad.id);
      this.setMode(kind, getControllerDisplayName(kind));
    });

    window.addEventListener('gamepaddisconnected', () => {
      const pads = this.getActiveGamepads();
      if (pads.length === 0 && !this.lockedDebugMode) {
        this.setMode('kbm');
      }
    });

    window.addEventListener('keydown', () => {
      if (!this.lockedDebugMode && this.mode !== 'kbm') {
        this.setMode('kbm');
      }
    });

    window.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && !this.lockedDebugMode && this.mode !== 'kbm') {
        this.setMode('kbm');
      }
    });

    window.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      const dist = Math.hypot(e.clientX - this.lastMouseX, e.clientY - this.lastMouseY);
      if (dist > 28) {
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
        if (!this.lockedDebugMode && this.mode !== 'kbm') {
          this.setMode('kbm');
        }
      }
    });
  }

  public isGamepadMode(): boolean {
    return this.mode !== 'kbm';
  }

  public subscribe(fn: (mode: InputMode, connectedName?: string) => void): () => void {
    this.modeListeners.add(fn);
    return () => this.modeListeners.delete(fn);
  }

  public setMode(next: InputMode, connectedName?: string): void {
    document.body.classList.toggle('input-gamepad', next !== 'kbm');
    if (this.mode === next && !connectedName) return;
    this.mode = next;
    for (const fn of this.modeListeners) fn(next, connectedName);
  }

  /** Used for live visual testing or manual user preview of controller glyph sets */
  public setForcedMode(next: InputMode | null): void {
    this.lockedDebugMode = next;
    if (next) this.setMode(next);
    else this.setMode('kbm');
  }

  private getActiveGamepads(): Gamepad[] {
    if (!navigator.getGamepads) return [];
    let list: (Gamepad | null)[] = [];
    try {
      list = Array.from(navigator.getGamepads() ?? []);
    } catch {
      return [];
    }
    const active: Gamepad[] = [];
    for (const gp of list) {
      if (gp && gp.connected) active.push(gp);
    }
    return active;
  }

  public poll(dt: number): GamepadFrameState {
    const justPressed = new Set<GameAction>();
    const navDir = { x: 0, y: 0 };
    const pads = this.getActiveGamepads();
    const gp = pads[0];

    if (!gp) {
      this.leftStick.x = 0;
      this.leftStick.y = 0;
      this.rightStick.x = 0;
      this.rightStick.y = 0;
      return { moveX: 0, moveZ: 0, rightX: 0, rightY: 0, crouchHeld: false, justPressed, navDir };
    }

    const left = applyRadialDeadzone(gp.axes[0] ?? 0, gp.axes[1] ?? 0);
    const right = applyRadialDeadzone(gp.axes[2] ?? 0, gp.axes[3] ?? 0);
    this.leftStick.x = left.x;
    this.leftStick.y = left.y;
    this.rightStick.x = right.x;
    this.rightStick.y = right.y;

    const btn = (i: number) => Boolean(gp.buttons[i]?.pressed || (gp.buttons[i]?.value ?? 0) > 0.5);
    const was = (i: number) => Boolean(this.prevButtons[i]);
    const pressedNow = (i: number) => btn(i) && !was(i);

    let anyActivity = Math.hypot(left.x, left.y) > 0.25 || Math.hypot(right.x, right.y) > 0.25;
    for (let i = 0; i < gp.buttons.length; i++) {
      if (btn(i)) anyActivity = true;
    }

    if (anyActivity && !this.lockedDebugMode) {
      const detected = detectControllerKind(gp.id);
      if (this.mode !== detected) this.setMode(detected);
    }

    // Standard Gamepad API button bindings (works uniformly on Xbox, DualSense, Switch Pro)
    if (pressedNow(0)) justPressed.add('interact'); // A / Cross / B
    if (pressedNow(1)) justPressed.add('cancel');   // B / Circle / A
    if (pressedNow(2)) justPressed.add('pet');      // X / Square / Y
    if (pressedNow(3)) justPressed.add('almanac');  // Y / Triangle / X
    if (pressedNow(4)) {
      justPressed.add('whistle');
      justPressed.add('tabPrev');
    }
    if (pressedNow(5)) {
      justPressed.add('sniff');
      justPressed.add('tabNext');
    }
    if (pressedNow(7)) justPressed.add('packWait'); // RT / R2 / ZR
    if (pressedNow(8)) justPressed.add('map');      // View / Share / Minus
    if (pressedNow(9)) justPressed.add('board');    // Menu / Options / Plus
    if (pressedNow(10)) justPressed.add('treat');   // L3 / Left-Stick Click -> Toss Pack Treat!
    if (pressedNow(11)) justPressed.add('fetch');   // R3 / Right-Stick Click -> Throw Fetch Ball!

    // D-Pad quick pocket tabs (in exploration) & crisp UI navigation (in modals)
    if (pressedNow(12)) justPressed.add('map');      // D-Pad Up -> Pocket Map
    if (pressedNow(13)) justPressed.add('postcard'); // D-Pad Down -> Postcard Mode
    if (pressedNow(14)) justPressed.add('satchel');  // D-Pad Left -> Pocket Satchel
    if (pressedNow(15)) justPressed.add('social');   // D-Pad Right -> Social Neighbors

    // UI directional navigation with dominant-axis lock (Up/Down strictly vertical, Left/Right strictly horizontal)
    const dpadX = (btn(15) ? 1 : 0) - (btn(14) ? 1 : 0);
    const dpadY = (btn(13) ? 1 : 0) - (btn(12) ? 1 : 0);
    let rawNavX = 0;
    let rawNavY = 0;
    if (dpadX !== 0 || dpadY !== 0) {
      if (dpadX !== 0) rawNavX = dpadX;
      else rawNavY = dpadY;
    } else if (Math.abs(left.x) > 0.55 || Math.abs(left.y) > 0.55) {
      if (Math.abs(left.x) >= Math.abs(left.y)) rawNavX = Math.sign(left.x);
      else rawNavY = Math.sign(left.y);
    }

    if (rawNavX !== 0 || rawNavY !== 0) {
      const dirChanged = rawNavX !== this.prevNavX || rawNavY !== this.prevNavY;
      this.prevNavX = rawNavX;
      this.prevNavY = rawNavY;
      if (dirChanged) {
        navDir.x = rawNavX;
        navDir.y = rawNavY;
        this.navRepeatTimer = 0.30; // Crisp initial delay before fast repeat!
      } else {
        this.navRepeatTimer -= dt;
        if (this.navRepeatTimer <= 0) {
          navDir.x = rawNavX;
          navDir.y = rawNavY;
          this.navRepeatTimer = 0.11;
        }
      }
    } else {
      this.prevNavX = 0;
      this.prevNavY = 0;
      this.navRepeatTimer = 0;
    }

    // Hold LT/L2/ZL to crouch gently (L3 is now dedicated to tossing a Pack Treat!)
    const crouchHeld = btn(6);

    // Record button snapshot for edge detection next frame
    this.prevButtons = gp.buttons.map((b) => Boolean(b.pressed || b.value > 0.5));

    return {
      moveX: left.x,
      moveZ: left.y,
      rightX: right.x,
      rightY: right.y,
      crouchHeld,
      justPressed,
      navDir
    };
  }
}

export const inputManager = new InputManager();

/**
 * Strict true-axis 2D spatial focus navigator for active modals.
 * - Left/Right (dx != 0) ONLY moves horizontally along the current row (never vertically!).
 * - Up/Down (dy != 0) ONLY moves vertically between rows (never sideways along a single row!).
 */
export function navigateModalFocus(container: HTMLElement, dx: number, dy: number): boolean {
  const selector =
    'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]:not([aria-disabled="true"])';
  const bodyEl = container.querySelector<HTMLElement>('.modal-body');
  const bodyFocusables = bodyEl
    ? Array.from(bodyEl.querySelectorAll<HTMLElement>(selector)).filter((el) => el.offsetParent !== null)
    : [];
  // Keep D-pad/Arrow navigation cleanly inside .modal-body when content exists (LB/RB switch tabs, B closes!)
  const focusables =
    bodyFocusables.length > 0
      ? bodyFocusables
      : Array.from(container.querySelectorAll<HTMLElement>(selector)).filter(
          (el) => el.offsetParent !== null && !el.classList.contains('binder-tab')
        );

  if (focusables.length === 0) return false;

  const active = document.activeElement as HTMLElement | null;
  if (!active || !focusables.includes(active)) {
    const preferred =
      focusables.find((el) => el.classList.contains('primary') && el.id !== 'btn-close-modal' && el.id !== 'btn-reset-save') ??
      focusables.find((el) => el.id !== 'btn-close-modal' && el.id !== 'btn-reset-save') ??
      focusables[0];
    preferred.focus();
    preferred.scrollIntoView({ block: 'nearest' });
    return true;
  }

  const curRect = active.getBoundingClientRect();
  const cx = curRect.left + curRect.width * 0.5;
  const cy = curRect.top + curRect.height * 0.5;

  let bestEl: HTMLElement | null = null;
  let bestScore = Infinity;

  for (const el of focusables) {
    if (el === active) continue;
    const r = el.getBoundingClientRect();
    const tx = r.left + r.width * 0.5;
    const ty = r.top + r.height * 0.5;
    const vx = tx - cx;
    const vy = ty - cy;

    if (dx !== 0) {
      // Strictly horizontal: target must be to the left/right and roughly on the same row
      const primary = vx * dx;
      const perp = Math.abs(vy);
      if (primary <= 6 || perp > Math.max(58, primary * 0.85)) continue;
      const score = primary + perp * 2.8;
      if (score < bestScore) {
        bestScore = score;
        bestEl = el;
      }
    } else if (dy !== 0) {
      // Strictly vertical: target must be genuinely above/below (never same-row buttons!)
      const primary = vy * dy;
      const perp = Math.abs(vx);
      if (primary <= 14) continue;
      const score = primary + perp * 1.65;
      if (score < bestScore) {
        bestScore = score;
        bestEl = el;
      }
    }
  }

  // Horizontal same-row wraparound only when moving Left/Right within a row of 2+ items
  if (!bestEl && dx !== 0) {
    const sameRow = focusables
      .filter((el) => {
        const r = el.getBoundingClientRect();
        return Math.abs(r.top + r.height * 0.5 - cy) <= 46;
      })
      .sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);
    if (sameRow.length > 1) {
      const idx = sameRow.indexOf(active);
      if (idx >= 0) {
        bestEl = sameRow[(idx + (dx > 0 ? 1 : -1) + sameRow.length) % sameRow.length];
      }
    }
  }

  if (!bestEl) return false;

  bestEl.focus();
  bestEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  return true;
}

export function cycleFocusedSelect(container: HTMLElement, dir: number): boolean {
  const active = document.activeElement;
  if (active instanceof HTMLSelectElement && container.contains(active) && active.options.length > 0) {
    active.selectedIndex = (active.selectedIndex + dir + active.options.length) % active.options.length;
    active.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }
  return false;
}
