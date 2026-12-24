import {
  ALL_MYSTERY_ARTIFACTS,
  CALENDAR_CONFIG,
  COASTAL_DOGS,
  CREEK_CATCHES,
  CreekCatchDef,
  EXPEDITION_CONFIG,
  EXPEDITION_CONSUMABLES,
  FESTIVALS,
  FestivalDef,
  GEAR_ITEMS,
  GEAR_TIERS,
  getBirthdayVillager,
  getDisplayName,
  getFestivalForDate,
  getGiftTaste,
  getLuckTier,
  HeartEventDef,
  JSON_INGREDIENTS,
  JSON_TREATS,
  MORNING_BROADCASTS,
  MUSEUM_MILESTONES,
  MYSTERY_CONTAINERS,
  MysteryLootEntry,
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
import {
  ConsumableId,
  DogTalent,
  GearId,
  GiftTasteTier,
  IngredientId,
  MysteryContainerId,
  ProcessingStationId,
  SaveState,
  SeasonType,
  SkillId,
  TimePhase,
  TreatId,
  WeatherType,
  WorldUnlockFlag,
  YardDecorId,
  YardGroundStyle,
  YardTileState
} from '../data/types';

// ── PHASE 1: CLOCK, PEP, SEASONS & YARD GRID ─────────────────────────────────

export function formatLifeClock(timeMinutes: number): string {
  const total = Math.max(0, Math.floor(timeMinutes));
  const h24 = Math.floor(total / 60) % 24;
  const min = Math.floor((total % 60) / 5) * 5;
  const suffix = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(min).padStart(2, '0')} ${suffix}`;
}

export function getTimePhaseFromMinutes(timeMinutes: number): TimePhase {
  if (timeMinutes < 720) return 'morning';    // 6:00 AM – 11:55 AM
  if (timeMinutes < 990) return 'afternoon';  // 12:00 PM – 4:25 PM
  if (timeMinutes < 1140) return 'golden';    // 4:30 PM – 6:55 PM
  return 'twilight';                          // 7:00 PM – 2:00 AM
}

export function isPastCurfew(timeMinutes: number): boolean {
  return timeMinutes >= CALENDAR_CONFIG.curfewMinutes;
}

export function seededRand01(seed: number): number {
  const s = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
}

export function rollWeatherForSeason(season: SeasonType, seed: number): WeatherType {
  const data = SEASON_DATA_MAP[season];
  const r = seededRand01(seed);
  return r < data.weatherChances.rain ? 'rain' : 'sunny';
}

export function rollDailyLuck(seed: number): number {
  const r = seededRand01(seed * 3.17 + 19.4);
  return Number((0.80 + r * 0.54).toFixed(2));
}

export function getMorningHubReport(save: SaveState) {
  const luckTier = getLuckTier(save.dailyLuck);
  const broadcast = MORNING_BROADCASTS[(save.totalDaysPlayed - 1) % MORNING_BROADCASTS.length];
  const todayFestival = getFestivalForDate(save.season, save.day);
  const tomorrowDay = save.day >= CALENDAR_CONFIG.daysPerSeason ? 1 : save.day + 1;
  const seasonOrder: SeasonType[] = ['spring', 'summer', 'fall', 'winter'];
  const tomorrowSeason =
    save.day >= CALENDAR_CONFIG.daysPerSeason
      ? seasonOrder[(seasonOrder.indexOf(save.season) + 1) % 4]
      : save.season;
  const tomorrowFestival = getFestivalForDate(tomorrowSeason, tomorrowDay);
  const birthdayId = getBirthdayVillager(save.season, save.day);
  return {
    day: save.day,
    year: save.year,
    season: save.season,
    weatherToday: save.weather,
    weatherTomorrow: save.tomorrowWeather,
    dailyLuck: save.dailyLuck,
    luckTier,
    broadcast,
    todayFestival,
    tomorrowFestival,
    birthdayId,
    drowsyMorning: save.drowsyMorning,
    lastMorningChoreNote: save.lastMorningChoreNote
  };
}

export function worldToYardTile(x: number, z: number): { col: number; row: number } | null {
  const col = Math.floor((x - YARD_GRID_CONFIG.originX) / YARD_GRID_CONFIG.tileSize);
  const row = Math.floor((z - YARD_GRID_CONFIG.originZ) / YARD_GRID_CONFIG.tileSize);
  if (col < 0 || col >= YARD_GRID_CONFIG.cols || row < 0 || row >= YARD_GRID_CONFIG.rows) return null;
  return { col, row };
}

export function yardTileToWorld(col: number, row: number): { x: number; z: number } {
  return {
    x: YARD_GRID_CONFIG.originX + (col + 0.5) * YARD_GRID_CONFIG.tileSize,
    z: YARD_GRID_CONFIG.originZ + (row + 0.5) * YARD_GRID_CONFIG.tileSize
  };
}

export function getYardTile(save: SaveState, col: number, row: number): YardTileState | null {
  return save.yardTiles[`${col},${row}`] ?? null;
}

/** Reserved tiles overlapping fixed Sanctuary landmarks (bench, starter quilt, biscuit bar, splash tub, toy crate, spawn). */
const RESERVED_YARD_TILES = new Set(['2,3', '2,4', '3,6', '8,6', '8,2', '4,0', '5,0', '5,3', '8,1', '0,0']);

export function isYardTileReserved(col: number, row: number): boolean {
  return RESERVED_YARD_TILES.has(`${col},${row}`);
}

export function hasSkillPerk(save: SaveState, perkId: string): boolean {
  for (const sk of Object.values(save.skills)) {
    if (sk.perkLv5 === perkId || sk.perkLv10 === perkId) return true;
  }
  return false;
}

export function computeMaxPep(save: SaveState): number {
  return 100 + (hasSkillPerk(save, 'energetic_stride') ? 20 : 0) + (save.gearTiers.satchel ?? 0) * 5;
}

export function spendPep(save: SaveState, amount: number): { spent: number; sleepy: boolean } {
  const actual = Math.max(0, amount);
  save.pep = Math.max(0, save.pep - actual);
  return { spent: actual, sleepy: save.pep <= 0 };
}

export function restorePep(save: SaveState, amount: number, clearDrowsy = false): number {
  save.maxPep = computeMaxPep(save);
  const before = save.pep;
  save.pep = Math.min(save.maxPep, save.pep + Math.max(0, amount));
  if (clearDrowsy || save.pep >= save.maxPep * 0.85) save.drowsyMorning = false;
  return save.pep - before;
}

export function clearYardDebrisOnTile(
  save: SaveState,
  col: number,
  row: number,
  packTalents: DogTalent[]
): { ok: boolean; msg: string; warmth: number; foundGeode: boolean } {
  const tile = getYardTile(save, col, row);
  if (!tile || !tile.debris) return { ok: false, msg: 'Tile is already clear!', warmth: 0, foundGeode: false };
  const def = YARD_GRID_CONFIG.debrisTypes.find((d) => d.id === tile.debris);
  if (!def) return { ok: false, msg: 'Unknown debris', warmth: 0, foundGeode: false };

  const helperBonus = packTalents.includes(def.preferredTalent as DogTalent);
  const pepCost = Math.max(1, helperBonus ? Math.ceil(def.pepCost * 0.5) : def.pepCost);
  spendPep(save, pepCost);

  tile.debris = null;
  const warmth = def.rewardWarmth + (helperBonus ? 2 : 0);
  save.warmth += warmth;
  let extra = '';
  if (def.rewardIngredient) {
    save.ingredients[def.rewardIngredient] = (save.ingredients[def.rewardIngredient] ?? 0) + 1;
    extra = ` & +1 ${getDisplayName(def.rewardIngredient)}`;
  }

  let foundGeode = false;
  const geodeChance = (def.geodeChance ?? 0.08) * save.dailyLuck * (hasSkillPerk(save, 'treasure_nose') ? 1.35 : 1);
  if (seededRand01(save.totalDaysPlayed * 31 + col * 17 + row * 13) < geodeChance) {
    save.mysteryContainers.mossy_geode = (save.mysteryContainers.mossy_geode ?? 0) + 1;
    foundGeode = true;
    extra += ' + 🪨 Mossy Geode!';
  }

  awardSkillXp(save, 'foraging', 10);
  return {
    ok: true,
    msg: `${def.icon} Cleared ${def.name}! (+${warmth} ✨${extra})`,
    warmth,
    foundGeode
  };
}

export function setYardTileGround(
  save: SaveState,
  col: number,
  row: number,
  style: YardGroundStyle
): { ok: boolean; msg: string } {
  const tile = getYardTile(save, col, row);
  if (!tile) return { ok: false, msg: 'Outside Sanctuary yard grid.' };
  if (tile.debris) return { ok: false, msg: 'Clear the debris on this tile first!' };
  if (tile.ground === style) return { ok: false, msg: 'Tile already uses that surface.' };
  const def = YARD_GRID_CONFIG.groundStyles.find((g) => g.id === style);
  if (!def) return { ok: false, msg: 'Unknown surface.' };
  const cost = hasSkillPerk(save, 'civic_benefactor') ? Math.ceil(def.costWarmth * 0.75) : def.costWarmth;
  if (save.warmth < cost) return { ok: false, msg: `Needs ${cost} ✨ Warmth.` };
  save.warmth -= cost;
  tile.ground = style;
  return { ok: true, msg: `${def.icon} Placed ${def.name}!` };
}

export function craftYardItemToInventory(
  save: SaveState,
  itemId: ProcessingStationId | YardDecorId
): { ok: boolean; msg: string } {
  const station = PROCESSING_STATIONS.find((s) => s.id === itemId);
  const decor = YARD_GRID_CONFIG.decorItems.find((d) => d.id === itemId);
  const baseCost = station?.costWarmth ?? decor?.costWarmth;
  const label = station?.name ?? decor?.name;
  if (baseCost === undefined || !label) return { ok: false, msg: 'Unknown yard blueprint.' };
  const discount = hasSkillPerk(save, 'civic_benefactor') ? 0.75 : 1.0;
  const milestoneDisc = itemId === 'herbal_drying_rack' && save.claimedMuseumMilestones.includes(5) ? 0.8 : 1.0;
  const cost = Math.max(5, Math.round(baseCost * discount * milestoneDisc));
  if (save.warmth < cost) return { ok: false, msg: `Needs ${cost} ✨ Warmth.` };
  save.warmth -= cost;
  save.yardInventory[itemId] = (save.yardInventory[itemId] ?? 0) + 1;
  awardSkillXp(save, 'foraging', 12);
  return { ok: true, msg: `🪵 Crafted ${label}! Place it anywhere in your Sanctuary Yard Grid.` };
}

export function placeYardObjectOnTile(
  save: SaveState,
  col: number,
  row: number,
  itemId: string
): { ok: boolean; msg: string } {
  const tile = getYardTile(save, col, row);
  if (!tile) return { ok: false, msg: 'Outside Sanctuary yard grid.' };
  if (isYardTileReserved(col, row)) return { ok: false, msg: 'That spot is reserved for a Sanctuary landmark!' };
  if (tile.debris) return { ok: false, msg: 'Clear debris on this tile first!' };
  if (tile.objectKind !== 'none') return { ok: false, msg: 'Tile already holds an object—remove or move it first.' };
  const have = save.yardInventory[itemId] ?? 0;
  if (have <= 0) return { ok: false, msg: 'Craft one at Toby’s Yard Workshop first!' };

  const isMachine = PROCESSING_STATIONS.some((s) => s.id === itemId);
  tile.objectKind = isMachine ? 'machine' : 'decor';
  tile.objectId = itemId;
  tile.job = null;
  save.yardInventory[itemId] = have - 1;
  return { ok: true, msg: `🏡 Placed ${getDisplayName(itemId)} at (${col + 1}, ${row + 1})!` };
}

export function removeYardObjectFromTile(save: SaveState, col: number, row: number): { ok: boolean; msg: string } {
  const tile = getYardTile(save, col, row);
  if (!tile || tile.objectKind === 'none' || !tile.objectId) {
    return { ok: false, msg: 'Nothing placed on this tile.' };
  }
  const id = tile.objectId;
  save.yardInventory[id] = (save.yardInventory[id] ?? 0) + 1;
  tile.objectKind = 'none';
  tile.objectId = null;
  tile.job = null;
  return { ok: true, msg: `📦 Stored ${getDisplayName(id)} back into your Yard Inventory.` };
}

export function moveYardObject(
  save: SaveState,
  fromCol: number,
  fromRow: number,
  toCol: number,
  toRow: number
): { ok: boolean; msg: string } {
  const src = getYardTile(save, fromCol, fromRow);
  const dst = getYardTile(save, toCol, toRow);
  if (!src || src.objectKind === 'none' || !src.objectId) return { ok: false, msg: 'No object at source tile.' };
  if (isYardTileReserved(toCol, toRow)) return { ok: false, msg: 'Destination is reserved for a Sanctuary landmark!' };
  if (!dst || dst.debris || dst.objectKind !== 'none') return { ok: false, msg: 'Destination tile must be clear.' };
  dst.objectKind = src.objectKind;
  dst.objectId = src.objectId;
  dst.job = src.job;
  src.objectKind = 'none';
  src.objectId = null;
  src.job = null;
  return { ok: true, msg: `✨ Moved ${getDisplayName(dst.objectId)} cleanly!` };
}

export function interactYardDecor(
  save: SaveState,
  decorId: string
): { ok: boolean; msg: string; warmth: number; pep: number } {
  const key = `yard_decor_${decorId}`;
  if (decorId === 'agility_hoop') {
    if (save.dailyClaimed[key]) {
      return { ok: false, msg: '⭕ Your pack already hopped through the Agility Hoop today!', warmth: 0, pep: 0 };
    }
    save.dailyClaimed[key] = true;
    const w = hasSkillPerk(save, 'sanctuary_bond') ? 11 : 8;
    save.warmth += w;
    awardSkillXp(save, 'play', 20);
    return { ok: true, msg: `⭕ Pack Agility Hop! (+${w} ✨ & Play XP!)`, warmth: w, pep: 0 };
  }
  if (decorId === 'stone_birdbath') {
    if (save.dailyClaimed[key]) {
      return { ok: false, msg: '⛲ The Mossy Birdbath ripples peacefully (already refreshed today).', warmth: 0, pep: 0 };
    }
    save.dailyClaimed[key] = true;
    const gained = restorePep(save, 15);
    return { ok: true, msg: `⛲ Cool splash at the Mossy Birdbath! (+${gained} ⚡ Energy)`, warmth: 0, pep: gained };
  }
  if (decorId === 'isle_hammock') {
    if (save.dailyClaimed[key]) {
      return { ok: false, msg: '🌴 Already took a breezy Coastal Hammock nap today!', warmth: 0, pep: 0 };
    }
    save.dailyClaimed[key] = true;
    const gained = restorePep(save, 40, true);
    return { ok: true, msg: `🌴 Sunbeam nap in the Palm Hammock! (+${gained} ⚡ Energy & refreshed!)`, warmth: 0, pep: gained };
  }
  if (decorId === 'flower_planter') {
    if (save.dailyClaimed[key]) {
      return { ok: false, msg: '🌺 Butterflies flutter around your planter — fresh Honey Clover blooms tomorrow!', warmth: 0, pep: 0 };
    }
    save.dailyClaimed[key] = true;
    save.ingredients.honey_clover = (save.ingredients.honey_clover ?? 0) + 1;
    awardSkillXp(save, 'foraging', 8);
    return { ok: true, msg: '🌺 Snipped +1 fresh Honey Clover from your Butterfly Planter!', warmth: 0, pep: 0 };
  }
  return { ok: false, msg: `🏠 ${getDisplayName(decorId)} keeps your Sanctuary dogs extra cozy every morning!`, warmth: 0, pep: 0 };
}

export function shipItemForWarmth(
  save: SaveState,
  kind: 'ingredient' | 'treat',
  id: string,
  qty = 1
): { ok: boolean; warmth: number; msg: string } {
  const n = Math.max(1, Math.floor(qty));
  if (kind === 'ingredient') {
    const ingId = id as IngredientId;
    const have = save.ingredients[ingId] ?? 0;
    if (have < n) return { ok: false, warmth: 0, msg: 'Not enough in your satchel.' };
    const def = JSON_INGREDIENTS.find((i) => i.id === ingId);
    const unitVal = def?.warmthValue ?? 6;
    const total = unitVal * n;
    save.ingredients[ingId] = have - n;
    save.warmth += total;
    awardSkillXp(save, 'foraging', 4 * n);
    return { ok: true, warmth: total, msg: `📦 Shipped ${n}× ${getDisplayName(id)} for +${total} ✨ Warmth!` };
  } else {
    const trId = id as TreatId;
    const have = save.treats[trId] ?? 0;
    if (have < n) return { ok: false, warmth: 0, msg: 'Not enough treats in your satchel.' };
    const def = JSON_TREATS.find((t) => t.id === trId);
    const unitVal = Math.max(12, Math.round((def?.pepRestore ?? 24) * 0.55));
    const total = unitVal * n;
    save.treats[trId] = have - n;
    save.warmth += total;
    awardSkillXp(save, 'community', 5 * n);
    return { ok: true, warmth: total, msg: `📦 Shipped ${n}× ${getDisplayName(id)} for +${total} ✨ Warmth!` };
  }
}

export function startStationProcessing(
  save: SaveState,
  col: number,
  row: number,
  recipeId: string
): { ok: boolean; msg: string } {
  const tile = getYardTile(save, col, row);
  if (!tile || tile.objectKind !== 'machine' || !tile.objectId) {
    return { ok: false, msg: 'Select a placed artisan processing station first.' };
  }
  if (tile.job) return { ok: false, msg: 'This station is already crafting a batch!' };
  const station = PROCESSING_STATIONS.find((s) => s.id === tile.objectId);
  const recipe = station?.recipes.find((r) => r.id === recipeId);
  if (!station || !recipe) return { ok: false, msg: 'Recipe unavailable for this station.' };

  for (const [ing, qty] of Object.entries(recipe.input)) {
    if ((save.ingredients[ing as IngredientId] ?? 0) < (qty ?? 0)) {
      return { ok: false, msg: `Need more ${getDisplayName(ing)}!` };
    }
  }
  for (const [ing, qty] of Object.entries(recipe.input)) {
    save.ingredients[ing as IngredientId] -= qty ?? 0;
  }

  const speedMult = hasSkillPerk(save, 'master_patissier') ? 0.6 : 1.0;
  const dur = Math.max(45, Math.round(recipe.durationMinutes * speedMult));
  tile.job = {
    recipeId: recipe.id,
    outputTreat: recipe.outputTreat,
    outputQty: recipe.outputQty,
    warmthBonus: recipe.warmthBonus + (hasSkillPerk(save, 'master_patissier') ? 10 : 0),
    remainingMinutes: dur,
    totalMinutes: dur
  };
  return { ok: true, msg: `${station.icon} Started ${station.name}! Ready in ${Math.round(dur / 60 * 10) / 10}h (or overnight).` };
}

export function tickProcessingMachines(save: SaveState, minutesDelta: number): number {
  let newlyReady = 0;
  for (const tile of Object.values(save.yardTiles)) {
    if (tile.job && tile.job.remainingMinutes > 0) {
      tile.job.remainingMinutes = Math.max(0, tile.job.remainingMinutes - minutesDelta);
      if (tile.job.remainingMinutes === 0) newlyReady++;
    }
  }
  return newlyReady;
}

export function collectStationOutput(
  save: SaveState,
  col: number,
  row: number
): { ok: boolean; msg: string; warmth: number } {
  const tile = getYardTile(save, col, row);
  if (!tile || !tile.job) return { ok: false, msg: 'No batch in this station.', warmth: 0 };
  if (tile.job.remainingMinutes > 0) {
    return { ok: false, msg: `Still crafting (${Math.ceil(tile.job.remainingMinutes)}m left)!`, warmth: 0 };
  }
  const job = tile.job;
  tile.job = null;
  save.treats[job.outputTreat] = (save.treats[job.outputTreat] ?? 0) + job.outputQty;
  save.bakedCount += 1;
  save.warmth += job.warmthBonus;
  awardSkillXp(save, 'foraging', 22);
  return {
    ok: true,
    msg: `✨ Collected ${job.outputQty}× ${getDisplayName(job.outputTreat)}! (+${job.warmthBonus} ✨)`,
    warmth: job.warmthBonus
  };
}

export function runDailyYardAutomation(save: SaveState): string[] {
  const notes: string[] = [];
  // 1. Finish overnight artisan machine timers (8 hours overnight = 480m)
  const ready = tickProcessingMachines(save, 480);
  if (ready > 0) notes.push(`🍯 ${ready} Sanctuary artisan batch${ready > 1 ? 'es are' : ' is'} ready to collect!`);

  // 2. Sanctuary Yard resting dogs automate cozy chores!
  const yardDogs = Object.values(save.dogs).filter((d) => d.rescued && !d.inWalkingPack && !d.matchedVillagerId);
  const doghouseCount = Object.values(save.yardTiles).filter((t) => t.objectId === 'cozy_doghouse').length;
  const auraMult = hasSkillPerk(save, 'beloved_sanctuary') ? 2 : 1;

  if (yardDogs.length > 0) {
    const bonusWarmth = (yardDogs.length * 6 + doghouseCount * 5) * auraMult;
    save.warmth += bonusWarmth;
    // Tidy up to 1 yard debris automatically if any exist
    const debrisTile = Object.values(save.yardTiles).find((t) => t.debris !== null);
    if (debrisTile) {
      debrisTile.debris = null;
      notes.push(`🐾 Sanctuary pack tidied morning yard twigs and found +${bonusWarmth} ✨!`);
    } else {
      notes.push(`🐾 Sanctuary pack gathered +${bonusWarmth} ✨ morning acorns!`);
    }
    if (save.placedYardProps.includes('treat_table')) {
      for (const yd of yardDogs) yd.hearts = Math.min(5, yd.hearts + 1);
    }
  }

  // 3. Placed Butterfly Planters grow daily Honey Clover!
  const planters = Object.values(save.yardTiles).filter((t) => t.objectId === 'flower_planter').length;
  if (planters > 0) {
    save.ingredients.honey_clover = (save.ingredients.honey_clover ?? 0) + planters;
    notes.push(`🌺 Butterfly Planters bloomed +${planters} Honey Clover!`);
  }

  // 4. Spawn 1 gentle seasonal twig/weed on a random empty non-reserved meadow edge tile (capped at 8!)
  const debrisCount = Object.values(save.yardTiles).filter((t) => t.debris !== null).length;
  if (debrisCount < 8) {
    const emptyMeadow = Object.values(save.yardTiles).filter(
      (t) =>
        t.ground === 'meadow' &&
        t.objectKind === 'none' &&
        t.debris === null &&
        !isYardTileReserved(t.col, t.row) &&
        (t.col <= 1 || t.col >= 10)
    );
    if (emptyMeadow.length > 0) {
      const pick = emptyMeadow[Math.floor(seededRand01(save.totalDaysPlayed * 13.7) * emptyMeadow.length)];
      const kinds: YardTileState['debris'][] = ['twigs', 'weeds', 'pebbles', 'brambles'];
      pick.debris = kinds[save.totalDaysPlayed % kinds.length];
    }
  }

  // 5. Sanctuary Companion morning chore!
  save.lastMorningChoreNote = null;
  if (save.companionVillagerId) {
    const cid = save.companionVillagerId;
    const roll = seededRand01(save.totalDaysPlayed * 41.3 + 7);
    if (roll < 0.72) {
      if (cid === 'maren') {
        save.treats.warm_bakery_pretzel = (save.treats.warm_bakery_pretzel ?? 0) + 1;
        save.lastMorningChoreNote = '🥐 Maren baked a fresh morning Bakery Pretzel for your pack!';
      } else if (cid === 'sal') {
        save.ingredients.creek_minnows = (save.ingredients.creek_minnows ?? 0) + 3;
        save.lastMorningChoreNote = '🎣 Old Sal brought 3× fresh Creek Sprats and refreshed the Splash Tub!';
      } else if (cid === 'jun') {
        save.warmth += 18;
        save.lastMorningChoreNote = '📚 Jun brushed every resting dog in the yard and sketched a morning page (+18 ✨)!';
      } else {
        save.warmth += 18;
        for (const t of Object.values(save.yardTiles)) {
          if (t.debris === 'twigs') {
            t.debris = null;
            break;
          }
        }
        save.lastMorningChoreNote = '🪵 Toby cleared stray twigs and tidied your Sanctuary paths (+18 ✨)!';
      }
      notes.push(save.lastMorningChoreNote);
    }
  }

  return notes;
}

// ── PHASE 2: GEAR, SKILL TREES & DUAL-PATH RESTORATION ───────────────────────

export function awardSkillXp(
  save: SaveState,
  skillId: SkillId,
  amount: number
): { leveledUp: boolean; newLevel: number; milestonePrompt: 5 | 10 | null } {
  const sk = save.skills[skillId];
  if (!sk) return { leveledUp: false, newLevel: 1, milestonePrompt: null };
  sk.xp += Math.max(0, Math.round(amount));
  const prevLevel = sk.level;
  let nextLevel = 1;
  for (let i = 0; i < SKILL_XP_THRESHOLDS.length; i++) {
    if (sk.xp >= SKILL_XP_THRESHOLDS[i]) nextLevel = i + 1;
  }
  sk.level = Math.min(10, nextLevel);

  let milestonePrompt: 5 | 10 | null = null;
  if (prevLevel < 5 && sk.level >= 5 && !sk.perkLv5) {
    if (!save.pendingSkillChoices.some((c) => c.skillId === skillId && c.milestone === 5)) {
      save.pendingSkillChoices.push({ skillId, milestone: 5 });
    }
    milestonePrompt = 5;
  }
  if (prevLevel < 10 && sk.level >= 10 && !sk.perkLv10) {
    if (!save.pendingSkillChoices.some((c) => c.skillId === skillId && c.milestone === 10)) {
      save.pendingSkillChoices.push({ skillId, milestone: 10 });
    }
    milestonePrompt = 10;
  }
  return { leveledUp: sk.level > prevLevel, newLevel: sk.level, milestonePrompt };
}

export function chooseSkillProfession(
  save: SaveState,
  skillId: SkillId,
  milestone: 5 | 10,
  perkId: string
): { ok: boolean; msg: string } {
  const sk = save.skills[skillId];
  const def = SKILL_DEFS.find((s) => s.id === skillId);
  if (!sk || !def) return { ok: false, msg: 'Unknown skill.' };
  if (sk.level < milestone) return { ok: false, msg: `Reach Level ${milestone} first!` };
  const pool = milestone === 5 ? def.lv5Perks : def.lv10Perks;
  const perk = pool.find((p) => p.id === perkId);
  if (!perk) return { ok: false, msg: 'Invalid profession perk.' };

  if (milestone === 5) sk.perkLv5 = perk.id;
  else sk.perkLv10 = perk.id;
  save.pendingSkillChoices = save.pendingSkillChoices.filter(
    (c) => !(c.skillId === skillId && c.milestone === milestone)
  );
  save.maxPep = computeMaxPep(save);
  if (perk.id === 'energetic_stride') save.pep = Math.min(save.maxPep, save.pep + 20);
  return { ok: true, msg: `⭐ Chosen ${perk.name}: ${perk.desc}` };
}

export function upgradeGearItem(save: SaveState, gearId: GearId): { ok: boolean; msg: string; newTier: number } {
  const cur = save.gearTiers[gearId] ?? 0;
  if (cur >= GEAR_TIERS.length - 1) return { ok: false, msg: 'Already at Starlight max tier!', newTier: cur };
  const next = GEAR_TIERS[cur + 1];
  const gearDef = GEAR_ITEMS.find((g) => g.id === gearId);
  const disc = hasSkillPerk(save, 'civic_benefactor') ? 0.75 : 1.0;
  const costWarmth = Math.round(next.costWarmth * disc);
  if (save.warmth < costWarmth) return { ok: false, msg: `Needs ${costWarmth} ✨ Warmth.`, newTier: cur };
  if (save.renown < next.costRenown) return { ok: false, msg: `Needs ${next.costRenown} ★ Renown.`, newTier: cur };
  save.warmth -= costWarmth;
  save.gearTiers[gearId] = cur + 1;
  save.maxPep = computeMaxPep(save);
  awardSkillXp(save, 'community', 25);
  return {
    ok: true,
    msg: `${gearDef?.icon ?? '✨'} Upgraded ${gearDef?.name ?? gearId} to ${next.name}!`,
    newTier: cur + 1
  };
}

/**
 * Shared world-unlock handler called by BOTH Community Bundles and Civic Warmth Grants
 * so both progression paths set 100% IDENTICAL world flags and unlocks!
 */
export function applyWorldUnlockFlag(save: SaveState, flag: WorldUnlockFlag): string[] {
  const notes: string[] = [];
  save.worldFlags[flag] = true;
  if (flag === 'bridgeRepaired') {
    save.bridgeRepaired = true;
    notes.push('🌉 Covered Bridge across Willow Creek repaired — Pine Ruins is open!');
  } else if (flag === 'lanternConservatory') {
    notes.push('🏮 Cloverbrook Lantern Garlands & Year-Round Conservatory unlocked!');
  } else if (flag === 'expandedSignposts') {
    const allIds = ['sp_sanctuary', 'sp_village', 'sp_ridge', 'sp_orchard', 'sp_creek', 'sp_woods', 'sp_lake'];
    for (const id of allIds) {
      if (!save.discoveredSignposts.includes(id)) save.discoveredSignposts.push(id);
    }
    notes.push('🪧 All 7 Valley Signposts & Endless Starlight Trail unlocked!');
  } else if (flag === 'sunbeamFerry') {
    notes.push('⛵ Starlight Boathouse Ferry repaired — sail to Sunbeam Isle anytime!');
  }
  return notes;
}

export function getMuseumTotalDonated(save: SaveState): number {
  return save.donatedRelics.length + save.donatedArtifacts.length;
}

export function isBundleComplete(save: SaveState, bundleId: string): boolean {
  const b = RESTORATION_BUNDLES.find((x) => x.id === bundleId);
  if (!b) return false;
  return save.completedBundles.includes(bundleId) || Boolean(save.worldFlags[b.unlockFlag]);
}

export function contributeBundleRequirement(
  save: SaveState,
  bundleId: string,
  reqIdx: number
): { ok: boolean; completedBundle: boolean; msg: string; announcements: string[] } {
  const bundle = RESTORATION_BUNDLES.find((b) => b.id === bundleId);
  if (!bundle) return { ok: false, completedBundle: false, msg: 'Unknown bundle.', announcements: [] };
  if (isBundleComplete(save, bundleId)) {
    return { ok: false, completedBundle: false, msg: 'Already restored!', announcements: [] };
  }
  const req = bundle.requirements[reqIdx];
  if (!req) return { ok: false, completedBundle: false, msg: 'Invalid slot.', announcements: [] };

  if (!save.bundleContributions[bundleId]) save.bundleContributions[bundleId] = {};
  const contrib = save.bundleContributions[bundleId];
  const cur = contrib[String(reqIdx)] ?? 0;
  if (cur >= req.qty) return { ok: false, completedBundle: false, msg: 'Slot already filled!', announcements: [] };

  if (req.kind === 'ingredient') {
    const have = save.ingredients[req.id as IngredientId] ?? 0;
    const need = req.qty - cur;
    if (have <= 0) return { ok: false, completedBundle: false, msg: `Need ${req.label}.`, announcements: [] };
    const take = Math.min(have, need);
    save.ingredients[req.id as IngredientId] -= take;
    contrib[String(reqIdx)] = cur + take;
  } else if (req.kind === 'treat') {
    const have = save.treats[req.id as TreatId] ?? 0;
    const need = req.qty - cur;
    if (have <= 0) return { ok: false, completedBundle: false, msg: `Need ${req.label}.`, announcements: [] };
    const take = Math.min(have, need);
    save.treats[req.id as TreatId] -= take;
    contrib[String(reqIdx)] = cur + take;
  } else if (req.kind === 'museumCount') {
    const total = getMuseumTotalDonated(save);
    if (total < req.qty) {
      return { ok: false, completedBundle: false, msg: `Donate ${req.qty} total keepsakes at Jun’s Bookshop (${total}/${req.qty}).`, announcements: [] };
    }
    contrib[String(reqIdx)] = req.qty;
  }

  awardSkillXp(save, 'community', 18);
  const allFilled = bundle.requirements.every((r, idx) => (contrib[String(idx)] ?? 0) >= r.qty);
  if (allFilled) {
    if (!save.completedBundles.includes(bundleId)) save.completedBundles.push(bundleId);
    save.renown += bundle.rewardRenown;
    const announcements = applyWorldUnlockFlag(save, bundle.unlockFlag);
    awardSkillXp(save, 'community', 45);
    return {
      ok: true,
      completedBundle: true,
      msg: `${bundle.icon} Completed ${bundle.title}! (+${bundle.rewardRenown} ★)`,
      announcements
    };
  }
  return { ok: true, completedBundle: false, msg: `✨ Contributed toward ${bundle.title}!`, announcements: [] };
}

export function fundBundleWithWarmthGrant(
  save: SaveState,
  bundleId: string
): { ok: boolean; msg: string; announcements: string[] } {
  const bundle = RESTORATION_BUNDLES.find((b) => b.id === bundleId);
  if (!bundle) return { ok: false, msg: 'Unknown civic grant.', announcements: [] };
  if (isBundleComplete(save, bundleId)) return { ok: false, msg: 'Already restored!', announcements: [] };
  const disc = hasSkillPerk(save, 'civic_benefactor') ? 0.75 : 1.0;
  const cost = Math.round(bundle.buyoutWarmth * disc);
  if (save.warmth < cost) return { ok: false, msg: `Needs ${cost} ✨ Warmth.`, announcements: [] };

  save.warmth -= cost;
  if (!save.completedBundles.includes(bundleId)) save.completedBundles.push(bundleId);
  save.renown += bundle.rewardRenown;
  const announcements = applyWorldUnlockFlag(save, bundle.unlockFlag);
  awardSkillXp(save, 'community', 45);
  return {
    ok: true,
    msg: `📜 Funded ${bundle.title} via Civic Warmth Grant! (+${bundle.rewardRenown} ★)`,
    announcements
  };
}

// ── PHASE 3: EXPEDITIONS, CREEK SKIMMING, MUSEUM & SUNBEAM ISLE ──────────────

export interface ExpeditionGladeSpec {
  gladeNum: number;
  themeName: string;
  icon: string;
  requiredTalent: DogTalent;
  obstacleDesc: string;
  pepCost: number;
  baseWarmth: number;
}

export function generateExpeditionGlade(
  mode: 'pine_hollows' | 'starlight_endless',
  gladeNum: number,
  seed: number
): ExpeditionGladeSpec {
  if (mode === 'pine_hollows') {
    const cfg = EXPEDITION_CONFIG.pineHollows;
    const theme = cfg.themes.find((t) => gladeNum >= t.minGlade && gladeNum <= t.maxGlade) ?? cfg.themes[0];
    const talents = theme.talentPool as DogTalent[];
    const reqTalent = talents[Math.floor(seededRand01(seed + gladeNum * 7.3) * talents.length)];
    const descs: Record<DogTalent, string> = {
      digger: 'Loose mossy roots hide a sparkling trail cache.',
      tracker: 'Faint clover paw-prints fork into the ferns.',
      splasher: 'A cool brook ripples over smooth stepping stones.',
      herder: 'A huddle of curious woodland ducks blocks the footbridge.',
      heartwarmer: 'A shy woodland critter peeks out from a hollow log.'
    };
    return {
      gladeNum,
      themeName: theme.name,
      icon: theme.icon,
      requiredTalent: reqTalent,
      obstacleDesc: descs[reqTalent],
      pepCost: cfg.basePepCost + Math.floor(gladeNum / 10),
      baseWarmth: 12 + Math.floor(gladeNum * 0.9)
    };
  }
  const allTalents: DogTalent[] = ['digger', 'tracker', 'splasher', 'herder', 'heartwarmer'];
  const reqTalent = allTalents[Math.floor(seededRand01(seed + gladeNum * 11.1) * allTalents.length)];
  return {
    gladeNum,
    themeName: 'Starlight Mist Glade',
    icon: '🌌',
    requiredTalent: reqTalent,
    obstacleDesc: `Shifting starlight mist swirls around a ${reqTalent} trail rune (Glade ${gladeNum}).`,
    pepCost: EXPEDITION_CONFIG.starlightEndless.basePepCost + Math.floor(gladeNum / 6),
    baseWarmth: 20 + gladeNum * 2
  };
}

export function buyExpeditionConsumable(save: SaveState, id: ConsumableId): { ok: boolean; msg: string } {
  const def = EXPEDITION_CONSUMABLES.find((c) => c.id === id);
  if (!def) return { ok: false, msg: 'Unknown item.' };
  const cost = hasSkillPerk(save, 'civic_benefactor') ? Math.round(def.costWarmth * 0.75) : def.costWarmth;
  if (save.warmth < cost) return { ok: false, msg: `Needs ${cost} ✨ Warmth.` };
  save.warmth -= cost;
  save.consumables[id] = (save.consumables[id] ?? 0) + 1;
  return { ok: true, msg: `${def.icon} Packed 1× ${def.name}!` };
}

export type ExpeditionPathKind = 'burrow' | 'creek' | 'shrine';

export function exploreExpeditionGlade(
  save: SaveState,
  mode: 'pine_hollows' | 'starlight_endless',
  gladeNum: number,
  packTalents: DogTalent[],
  useConsumable?: ConsumableId,
  pathKind: ExpeditionPathKind = 'burrow',
  streakCount = 0
): {
  ok: boolean;
  advanced: boolean;
  softReturnHome: boolean;
  warmthGained: number;
  lootSummary: string[];
  unlockedCheckpoint: number | null;
} {
  // Close 0-Energy infinite farm: require Energy > 0 unless restoring/bypassing via Lantern Charm or Shortcut Bell!
  if (save.pep <= 0 && useConsumable !== 'lantern_charm' && useConsumable !== 'trail_bell') {
    return {
      ok: false,
      advanced: false,
      softReturnHome: true,
      warmthGained: 0,
      lootSummary: ['😴 Out of Energy! Rest on a bench, eat a treat, or use a Warm Lantern Charm (+35 ⚡).'],
      unlockedCheckpoint: null
    };
  }

  const glade = generateExpeditionGlade(mode, gladeNum, save.totalDaysPlayed * 19 + save.expedition.runsCompleted * 7);
  const lootSummary: string[] = [];

  if (useConsumable) {
    if ((save.consumables[useConsumable] ?? 0) <= 0) {
      return { ok: false, advanced: false, softReturnHome: false, warmthGained: 0, lootSummary: ['Out of that consumable!'], unlockedCheckpoint: null };
    }
    save.consumables[useConsumable] -= 1;
  }

  const mistExtra =
    mode === 'starlight_endless'
      ? Math.min(8, Math.floor((gladeNum - 1) * EXPEDITION_CONFIG.starlightEndless.mistGrowthPerGlade * 5))
      : 0;
  let pepCost = glade.pepCost + mistExtra + (pathKind === 'shrine' ? 2 : pathKind === 'creek' ? -2 : 0);
  pepCost = Math.max(3, pepCost);
  if (hasSkillPerk(save, 'expedition_scout')) pepCost = Math.max(2, Math.round(pepCost * 0.65));
  const preferredTalent: DogTalent =
    pathKind === 'burrow' ? 'digger' : pathKind === 'creek' ? 'splasher' : glade.requiredTalent;
  const talentMatch = packTalents.includes(preferredTalent) || packTalents.includes(glade.requiredTalent);
  if (talentMatch) pepCost = Math.max(2, Math.round(pepCost * 0.7));

  if (useConsumable === 'trail_bell') {
    pepCost = 0;
    lootSummary.push('🔔 Shortcut Bell chimed — glided ahead effortlessly!');
  } else if (useConsumable === 'lantern_charm') {
    restorePep(save, 35);
    pepCost = Math.max(0, Math.round(pepCost * 0.5));
    lootSummary.push('🏮 Warm Lantern parted the mist (+35 ⚡ Energy)!');
  }

  const pepRes = spendPep(save, pepCost);
  const streakMult = 1 + Math.min(0.6, Math.max(0, streakCount) * 0.12);
  const pathWarmthBonus = pathKind === 'shrine' ? 8 : pathKind === 'burrow' ? 3 : 0;
  let warmth = Math.round((glade.baseWarmth + pathWarmthBonus + (talentMatch ? 6 : 0)) * streakMult);
  if (useConsumable === 'scent_bomb') {
    warmth = Math.round(warmth * 1.75);
    lootSummary.push('💨 Clover Scent Bomb revealed a hidden glade cache!');
  }
  save.warmth += warmth;

  // Loot roll scaled by dailyLuck, Endless multiplier, path choice, & Treasure Nose perk!
  const rareMult = mode === 'starlight_endless' ? EXPEDITION_CONFIG.starlightEndless.rareDropMultiplier : 1.0;
  const roll = seededRand01(save.totalDaysPlayed * 47 + gladeNum * 23 + save.expedition.runsCompleted * 31 + 3);
  const pathGeodeMult = pathKind === 'burrow' ? 1.35 : pathKind === 'shrine' ? 1.25 : 0.9;
  const perkMult = hasSkillPerk(save, 'treasure_nose') ? 1.35 : 1.0;
  const geodeChance = 0.28 * save.dailyLuck * rareMult * pathGeodeMult * perkMult * (useConsumable === 'scent_bomb' ? 1.5 : 1);
  if (roll < geodeChance) {
    const cid: MysteryContainerId = pathKind === 'creek' || gladeNum % 2 === 0 ? 'corked_bottle' : 'mossy_geode';
    save.mysteryContainers[cid] = (save.mysteryContainers[cid] ?? 0) + 1;
    lootSummary.push(cid === 'mossy_geode' ? '🪨 Unearthed a Mossy Geode Clod!' : '🍾 Found a Corked River Bottle!');
  } else {
    const sForage = SEASON_DATA_MAP[save.season].seasonalForage;
    const ing = sForage[(gladeNum + save.expedition.runsCompleted) % sForage.length];
    save.ingredients[ing] = (save.ingredients[ing] ?? 0) + 1;
    lootSummary.push(`🧺 Gathered +1 ${getDisplayName(ing)}`);
  }

  if (mode === 'starlight_endless' && gladeNum >= 3 && gladeNum % 3 === 0) {
    save.ingredients.sea_glass = (save.ingredients.sea_glass ?? 0) + 1;
    lootSummary.push('💎 Found +1 Golden Sea-Glass!');
  }

  let unlockedCheckpoint: number | null = null;
  if (mode === 'pine_hollows') {
    if (gladeNum > save.expedition.deepestPineGlade) save.expedition.deepestPineGlade = gladeNum;
    if (gladeNum % EXPEDITION_CONFIG.pineHollows.checkpointInterval === 0 && !save.expedition.unlockedCheckpoints.includes(gladeNum)) {
      save.expedition.unlockedCheckpoints.push(gladeNum);
      save.expedition.unlockedCheckpoints.sort((a, b) => a - b);
      unlockedCheckpoint = gladeNum;
      lootSummary.push(`🏮 Checkpoint unlocked at Glade ${gladeNum}!`);
    }
  } else {
    if (gladeNum > save.expedition.bestEndlessGlade) save.expedition.bestEndlessGlade = gladeNum;
  }

  save.expedition.runsCompleted += 1;
  awardSkillXp(save, 'tracking', 18 + (mode === 'starlight_endless' ? 8 : 0));

  // Soft zero-fail return if Pep hits 0!
  const softReturnHome = pepRes.sleepy;
  if (softReturnHome) {
    lootSummary.push('😴 Sleepy paws! Your pack guided you warmly home with every single find safe in your satchel.');
  }

  return {
    ok: true,
    advanced: !softReturnHome,
    softReturnHome,
    warmthGained: warmth,
    lootSummary,
    unlockedCheckpoint
  };
}

// Skill-based Creek Skimming momentum capture engine
export function pickCreekCatch(
  save: SaveState,
  zone: 'creek' | 'lake',
  seed: number
): CreekCatchDef {
  const eligible = CREEK_CATCHES.filter((c) => {
    if (!c.seasons.includes(save.season)) return false;
    if (c.weather !== 'any' && c.weather !== save.weather) return false;
    if (c.zone !== 'any' && c.zone !== zone) return false;
    if (c.legendary && save.caughtLegendaries.includes(c.id)) return false;
    return true;
  });
  const pool = eligible.length > 0 ? eligible : [CREEK_CATCHES[0]];
  // Legendaries have a lucky roll chance (~18% * dailyLuck)
  const leg = pool.find((c) => c.legendary);
  if (leg && seededRand01(seed * 5.7) < 0.18 * save.dailyLuck) {
    return leg;
  }
  const nonLeg = pool.filter((c) => !c.legendary);
  const usePool = nonLeg.length > 0 ? nonLeg : pool;
  return usePool[Math.floor(seededRand01(seed * 3.1 + 11) * usePool.length)];
}

export class CreekSkimmingEngine {
  public barY = 0.25;      // 0..1 (bottom..top)
  public barVel = 0;
  public barHeight: number;
  public fishY = 0.5;
  public fishVel = 0;
  public fishTargetY = 0.5;
  public aiTimer = 0.6;
  public progress = 0.28;  // 0..1 (reaches 1 = caught, 0 = escaped gently)
  public elapsed = 0;
  public catchDef: CreekCatchDef;

  constructor(catchDef: CreekCatchDef, barHeightBonus = 0) {
    this.catchDef = catchDef;
    this.barHeight = Math.min(0.42, 0.24 + barHeightBonus);
  }

  public step(dt: number, holding: boolean): 'playing' | 'caught' | 'escaped' {
    const d = Math.min(0.05, dt);
    this.elapsed += d;

    // 1. Capture bar momentum + gravity + cozy soft floor bounce
    const accel = holding ? 2.45 : -2.15;
    this.barVel = Math.max(-1.6, Math.min(1.6, this.barVel + accel * d));
    this.barY += this.barVel * d;
    const maxY = 1 - this.barHeight;
    if (this.barY < 0) {
      this.barY = 0;
      this.barVel = Math.abs(this.barVel) * 0.25;
    } else if (this.barY > maxY) {
      this.barY = maxY;
      this.barVel = 0;
    }

    // 2. Species AI profile movement
    this.aiTimer -= d;
    const diff = this.catchDef.difficulty;
    if (this.aiTimer <= 0) {
      const r = seededRand01(this.elapsed * 37.3 + this.fishY * 19.1);
      if (this.catchDef.pattern === 'smooth') {
        this.fishTargetY = 0.14 + r * 0.72;
        this.aiTimer = 1.15 - diff * 0.35;
      } else if (this.catchDef.pattern === 'darting') {
        this.fishTargetY = 0.08 + r * 0.84;
        this.aiTimer = 0.45 + (1 - diff) * 0.45;
      } else if (this.catchDef.pattern === 'floater') {
        this.fishTargetY = Math.min(0.92, this.fishY + 0.2 + r * 0.35);
        if (this.fishY > 0.78) this.fishTargetY = 0.25 + r * 0.35;
        this.aiTimer = 0.8;
      } else {
        // sinker
        this.fishTargetY = Math.max(0.08, this.fishY - 0.2 - r * 0.35);
        if (this.fishY < 0.22) this.fishTargetY = 0.45 + r * 0.4;
        this.aiTimer = 0.8;
      }
    }
    const maxSpeed = 0.55 + diff * 1.15;
    const delta = this.fishTargetY - this.fishY;
    this.fishVel = Math.max(-maxSpeed, Math.min(maxSpeed, delta * (2.6 + diff * 2.2)));
    this.fishY = Math.max(0.05, Math.min(0.95, this.fishY + this.fishVel * d));

    // 3. Overlap check -> progress meter fill/drain
    const inside = this.fishY >= this.barY - 0.03 && this.fishY <= this.barY + this.barHeight + 0.03;
    if (inside) {
      this.progress = Math.min(1, this.progress + d * 0.34);
    } else {
      this.progress = Math.max(0, this.progress - d * (0.14 + diff * 0.10));
    }

    if (this.progress >= 1) return 'caught';
    if (this.progress <= 0) return 'escaped';
    return 'playing';
  }
}

export function rewardCreekCatch(
  save: SaveState,
  catchDef: CreekCatchDef
): { msg: string; warmth: number; renown: number } {
  save.skimmingCatchesTotal += 1;
  spendPep(save, 5);
  const spadeBonus = hasSkillPerk(save, 'golden_spade') ? 8 : 0;
  const totalWarmth = catchDef.warmth + spadeBonus;
  save.warmth += totalWarmth;
  let renown = catchDef.renown ?? 0;
  if (renown > 0) save.renown += renown;
  if (catchDef.rewardIngredient) {
    save.ingredients[catchDef.rewardIngredient] =
      (save.ingredients[catchDef.rewardIngredient] ?? 0) + (catchDef.qty ?? 1);
  }
  if (catchDef.rewardContainer) {
    save.mysteryContainers[catchDef.rewardContainer] =
      (save.mysteryContainers[catchDef.rewardContainer] ?? 0) + 1;
  } else if (
    hasSkillPerk(save, 'treasure_nose') &&
    seededRand01(save.totalDaysPlayed * 59 + save.skimmingCatchesTotal * 13) < 0.22
  ) {
    save.mysteryContainers.corked_bottle = (save.mysteryContainers.corked_bottle ?? 0) + 1;
  }
  if (catchDef.legendary && !save.caughtLegendaries.includes(catchDef.id)) {
    save.caughtLegendaries.push(catchDef.id);
  }
  awardSkillXp(save, 'tracking', catchDef.legendary ? 60 : 22);
  return {
    msg: `${catchDef.icon} Landed ${catchDef.name}! (+${totalWarmth} ✨${renown ? `, +${renown} ★` : ''})`,
    warmth: totalWarmth,
    renown
  };
}

// Mystery Container Appraisal & Museum Registry
export function appraiseMysteryContainer(
  save: SaveState,
  containerId: MysteryContainerId
): { ok: boolean; msg: string; entry?: MysteryLootEntry; isNewArtifact: boolean; isNote: boolean } {
  const def = MYSTERY_CONTAINERS[containerId];
  const have = save.mysteryContainers[containerId] ?? 0;
  if (have <= 0) return { ok: false, msg: `No ${def.name} in your satchel!`, isNewArtifact: false, isNote: false };
  const cost = hasSkillPerk(save, 'curator_friend') ? 0 : def.appraisalCost;
  if (save.warmth < cost) {
    return { ok: false, msg: `Needs ${cost} ✨ Warmth for appraisal.`, isNewArtifact: false, isNote: false };
  }

  save.warmth -= cost;
  save.mysteryContainers[containerId] = have - 1;
  save.totalAppraisals = (save.totalAppraisals ?? 0) + 1;
  const dryCount = save.appraisalDryCount ?? 0;

  const seed =
    save.totalDaysPlayed * 97 +
    save.totalAppraisals * 53 +
    dryCount * 29 +
    save.appraisedArtifacts.length * 31 +
    save.foundSecretNotes.length * 17 +
    save.warmth;

  const unseenArtifacts = def.lootTable.filter(
    (e) => e.kind === 'artifact' && !save.appraisedArtifacts.includes(e.id)
  );
  const hasUnseenNote = SECRET_NOTES.some((n) => !save.foundSecretNotes.includes(n.id));
  const noteEntry = def.lootTable.find((e) => e.kind === 'note');
  const pityPool: MysteryLootEntry[] = [
    ...unseenArtifacts,
    ...(unseenArtifacts.length === 0 && hasUnseenNote && noteEntry ? [noteEntry] : [])
  ];

  let picked: MysteryLootEntry;
  if (dryCount >= 2 && pityPool.length > 0) {
    picked = pityPool[Math.floor(seededRand01(seed) * pityPool.length)];
  } else {
    const totalW = def.lootTable.reduce((acc, e) => acc + e.weight, 0);
    let r = seededRand01(seed) * totalW;
    picked = def.lootTable[0];
    for (const e of def.lootTable) {
      r -= e.weight;
      if (r <= 0) {
        picked = e;
        break;
      }
    }
  }

  let isNewArtifact = false;
  let isNote = false;
  let msg = '';
  if (picked.kind === 'artifact') {
    if (!save.appraisedArtifacts.includes(picked.id)) {
      save.appraisedArtifacts.push(picked.id);
      isNewArtifact = true;
      msg = `${picked.icon} Appraised ${picked.name}! Donate it at Jun’s Donation Desk!`;
    } else {
      save.warmth += 20;
      msg = `${picked.icon} Duplicate ${picked.name} — Jun traded you +20 ✨ Warmth!`;
    }
  } else if (picked.kind === 'note') {
    const noteRes = discoverSecretNote(save);
    if (noteRes.ok) {
      isNote = true;
      msg = `📜 Discovered Secret Trail Note #${noteRes.noteNum}: ${noteRes.title}!`;
    } else {
      save.warmth += 22;
      msg = '✨ Found +22 ✨ Warmth inside!';
    }
  } else if (picked.kind === 'ingredient') {
    const ing = picked.id as IngredientId;
    save.ingredients[ing] = (save.ingredients[ing] ?? 0) + (picked.qty ?? 1);
    msg = `${picked.icon} Found ${picked.qty ?? 1}× ${picked.name}!`;
  } else {
    const w = picked.warmth ?? 25;
    save.warmth += w;
    msg = `${picked.icon} ${picked.name} (+${w} ✨)!`;
  }

  if (isNewArtifact || isNote) {
    save.appraisalDryCount = 0;
  } else {
    save.appraisalDryCount = dryCount + 1;
  }

  awardSkillXp(save, 'community', 16);
  return { ok: true, msg, entry: picked, isNewArtifact, isNote };
}

export function donateAppraisedArtifacts(save: SaveState): {
  count: number;
  renownGained: number;
  milestonesUnlocked: string[];
} {
  const pending = save.appraisedArtifacts.filter((id) => !save.donatedArtifacts.includes(id));
  let renownGained = 0;
  const bonusMult = hasSkillPerk(save, 'curator_friend') ? 1.2 : 1.0;
  for (const id of pending) {
    save.donatedArtifacts.push(id);
    const meta = ALL_MYSTERY_ARTIFACTS.find((a) => a.id === id);
    renownGained += Math.round((meta?.renown ?? 20) * bonusMult);
  }
  if (pending.length > 0) {
    save.renown += renownGained;
    save.warmth += pending.length * 14;
    awardSkillXp(save, 'community', pending.length * 24);
  }
  const milestonesUnlocked = checkMuseumMilestones(save);
  return { count: pending.length, renownGained, milestonesUnlocked };
}

export function checkMuseumMilestones(save: SaveState): string[] {
  const total = getMuseumTotalDonated(save);
  const unlocked: string[] = [];
  for (const m of MUSEUM_MILESTONES) {
    if (total >= m.count && !save.claimedMuseumMilestones.includes(m.count)) {
      save.claimedMuseumMilestones.push(m.count);
      save.warmth += m.rewardWarmth;
      if (m.count === 2) discoverSecretNote(save, 'note_01');
      if (m.count === 12 && !save.unlockedCosmetics.includes('star_collar')) {
        save.unlockedCosmetics.push('star_collar');
      }
      unlocked.push(`🏛️ Museum Milestone (${m.count}): ${m.title} — ${m.unlockText}`);
    }
  }
  return unlocked;
}

// Secret Trail Notes & Sunbeam Isle Expansion
export function discoverSecretNote(
  save: SaveState,
  specificId?: string
): { ok: boolean; noteNum?: number; title?: string } {
  const target = specificId
    ? SECRET_NOTES.find((n) => n.id === specificId)
    : SECRET_NOTES.find((n) => !save.foundSecretNotes.includes(n.id));
  if (!target || save.foundSecretNotes.includes(target.id)) return { ok: false };
  save.foundSecretNotes.push(target.id);
  if (target.revealTaste) {
    const v = save.villagers[target.revealTaste.villagerId];
    if (v) {
      for (const item of target.revealTaste.items) {
        v.discoveredTastes[item] = getGiftTaste(target.revealTaste.villagerId, item);
      }
    }
  }
  return { ok: true, noteNum: target.num, title: target.title };
}

export function claimSecretNoteStash(save: SaveState, noteId: string): { ok: boolean; msg: string } {
  const note = SECRET_NOTES.find((n) => n.id === noteId);
  if (!note || !note.stashRewardWarmth) return { ok: false, msg: 'No hidden stash on this note.' };
  if (!save.foundSecretNotes.includes(noteId)) return { ok: false, msg: 'Find the Secret Trail Note first!' };
  if (save.claimedNoteStashes.includes(noteId)) return { ok: false, msg: 'Stash already claimed!' };
  save.claimedNoteStashes.push(noteId);
  save.warmth += note.stashRewardWarmth;
  return { ok: true, msg: `🌰 Uncovered hidden stash from Note #${note.num}! (+${note.stashRewardWarmth} ✨)` };
}

export function interactSunbeamTidepool(save: SaveState, poolIdx: number): { ok: boolean; msg: string; solved: boolean } {
  if (!save.worldFlags.sunbeamFerry) return { ok: false, msg: 'Repair the Starlight Ferry first!', solved: false };
  if (save.sunbeamIsle.tidepoolProgress >= 4) return { ok: false, msg: 'Tidepool Trail already complete!', solved: true };
  if (poolIdx === save.sunbeamIsle.tidepoolProgress) {
    save.sunbeamIsle.tidepoolProgress += 1;
    save.ingredients.sea_glass = (save.ingredients.sea_glass ?? 0) + 1;
    if (save.sunbeamIsle.tidepoolProgress >= 4) {
      if (!save.sunbeamIsle.coastalDogsBefriended.includes('pebble')) {
        save.sunbeamIsle.coastalDogsBefriended.push('pebble');
      }
      save.renown += 40;
      save.warmth += 45;
      awardSkillXp(save, 'rescue', 50);
      return {
        ok: true,
        msg: '🐾 Tidepool sequence complete! Pebble the Coastal Spaniel joined your Sunbeam Isle friends! (+40 ★, +45 ✨)',
        solved: true
      };
    }
    return {
      ok: true,
      msg: `🌊 Activated ${SUNBEAM_ISLE_CONFIG.tidepoolSequence[poolIdx]}! (+1 💎 Sea-Glass · ${save.sunbeamIsle.tidepoolProgress}/4)`,
      solved: false
    };
  }
  save.sunbeamIsle.tidepoolProgress = 0;
  return {
    ok: false,
    msg: '🐚 The tide shimmered back—try Coral → Shell → Driftwood → Starfish (Secret Note #12)!',
    solved: false
  };
}

export function buySunbeamSeaGlassItem(save: SaveState, itemId: string): { ok: boolean; msg: string } {
  const item = SUNBEAM_ISLE_CONFIG.seaGlassShop.find((i) => i.id === itemId);
  if (!item) return { ok: false, msg: 'Unknown Sunbeam Isle item.' };
  if (save.sunbeamIsle.purchasedShopIds.includes(itemId)) return { ok: false, msg: 'Already unlocked!' };
  const have = save.ingredients.sea_glass ?? 0;
  if (have < item.costSeaGlass) return { ok: false, msg: `Needs ${item.costSeaGlass} 💎 Golden Sea-Glass.` };
  save.ingredients.sea_glass -= item.costSeaGlass;
  save.sunbeamIsle.purchasedShopIds.push(itemId);

  if (itemId === 'isle_hammock') {
    save.yardInventory.isle_hammock = (save.yardInventory.isle_hammock ?? 0) + 1;
  } else if (itemId === 'isle_sunny_treat') {
    save.treats.starlight_biscuit = (save.treats.starlight_biscuit ?? 0) + 2;
    if (!save.sunbeamIsle.coastalDogsBefriended.includes('sunny')) {
      save.sunbeamIsle.coastalDogsBefriended.push('sunny');
    }
  } else if (itemId === 'isle_golden_collar') {
    if (!save.unlockedCosmetics.includes('star_collar')) save.unlockedCosmetics.push('star_collar');
    save.renown += 60;
  }
  awardSkillXp(save, 'community', 30);
  return { ok: true, msg: `${item.icon} Unlocked ${item.name} on Sunbeam Isle!` };
}

// ── PHASE 4: SCHEDULES, GIFTS, HEART EVENTS, COMPANIONSHIP & FESTIVALS ───────

export function getVillagerScheduledWaypoint(
  villagerId: string,
  phase: TimePhase,
  weather: WeatherType,
  festivalActive: boolean
): { x: number; z: number; activity: string } {
  if (festivalActive) {
    const festSpots: Record<string, { x: number; z: number; activity: string }> = {
      maren: { x: -2.4, z: 2.2, activity: 'Hosting the Festival treat stall!' },
      sal: { x: 4.4, z: 2.6, activity: 'Cheering at Cloverbrook Festival!' },
      jun: { x: 1.0, z: -1.4, activity: 'Judging festival entries!' },
      toby: { x: 3.4, z: -0.6, activity: 'Keeping the festival banners bright!' }
    };
    if (festSpots[villagerId]) return festSpots[villagerId];
  }
  const cfg = VILLAGER_SCHEDULES[villagerId];
  if (!cfg) return { x: 0, z: 0, activity: 'Strolling Cloverbrook' };
  if (weather === 'rain') return cfg.schedule.rain;
  return cfg.schedule[phase] ?? cfg.schedule.morning;
}

export function giveVillagerGift(
  save: SaveState,
  villagerId: string,
  itemId: string
): {
  ok: boolean;
  taste: GiftTasteTier;
  isBirthday: boolean;
  pointsAdded: number;
  newHearts: number;
  msg: string;
} {
  const v = save.villagers[villagerId];
  if (!v) return { ok: false, taste: 'neutral', isBirthday: false, pointsAdded: 0, newHearts: 0, msg: 'Unknown neighbor.' };
  if (v.giftedToday) {
    return { ok: false, taste: 'neutral', isBirthday: false, pointsAdded: 0, newHearts: v.hearts, msg: 'Already shared a gift today—come back tomorrow!' };
  }

  // Deduct 1 from treats OR ingredients
  if ((save.treats[itemId as TreatId] ?? 0) > 0) {
    save.treats[itemId as TreatId] -= 1;
  } else if ((save.ingredients[itemId as IngredientId] ?? 0) > 0) {
    save.ingredients[itemId as IngredientId] -= 1;
  } else {
    return { ok: false, taste: 'neutral', isBirthday: false, pointsAdded: 0, newHearts: v.hearts, msg: 'You don’t have that item right now.' };
  }

  const taste = getGiftTaste(villagerId, itemId);
  v.discoveredTastes[itemId] = taste;
  v.giftedToday = true;

  const basePts: Record<GiftTasteTier, number> = {
    loved: 80,
    liked: 45,
    neutral: 20,
    disliked: -15,
    hated: -30
  };
  const isBirthday = getBirthdayVillager(save.season, save.day) === villagerId;
  const mult = (isBirthday ? 8 : 1) * (hasSkillPerk(save, 'warm_neighbor') ? 1.35 : 1);
  // Zero harsh punishment: even disliked gifts gently floor at 0 friendship pts, never breaking progress
  const pts = Math.round(basePts[taste] * (basePts[taste] > 0 ? mult : 1));
  v.friendshipPts = Math.max(0, Math.min(1000, v.friendshipPts + pts));
  v.hearts = Math.min(10, Math.floor(v.friendshipPts / 100));

  awardSkillXp(save, 'community', taste === 'loved' ? 32 : 16);
  const labelMap: Record<GiftTasteTier, string> = {
    loved: '❤️ LOVED it!',
    liked: '💛 Liked it!',
    neutral: '😊 Appreciated the thought.',
    disliked: '😅 Not quite their favorite.',
    hated: '💦 Oh dear—maybe a different snack next time!'
  };
  return {
    ok: true,
    taste,
    isBirthday,
    pointsAdded: pts,
    newHearts: v.hearts,
    msg: `${isBirthday ? '🎂 BIRTHDAY 8×! ' : ''}${labelMap[taste]} (${pts >= 0 ? '+' : ''}${pts} pts · ${v.hearts}/10 ♥)`
  };
}

export function getNextEligibleHeartEvent(
  save: SaveState,
  villagerId: string,
  ignoreDailyCap = false
): HeartEventDef | null {
  const cfg = VILLAGER_SCHEDULES[villagerId];
  const v = save.villagers[villagerId];
  if (!cfg || !v) return null;
  if (!ignoreDailyCap && v.lastHeartEventDay === save.totalDaysPlayed) return null;
  for (const ev of cfg.heartEvents) {
    if (v.hearts >= ev.hearts && !v.seenHeartEvents.includes(ev.hearts)) {
      return ev;
    }
  }
  return null;
}

export function findTriggerableHeartEvent(
  save: SaveState,
  currentZone: string
): { villagerId: string; event: HeartEventDef } | null {
  for (const [vid, cfg] of Object.entries(VILLAGER_SCHEDULES)) {
    const v = save.villagers[vid];
    if (!v) continue;
    for (const ev of cfg.heartEvents) {
      if (v.hearts >= ev.hearts && !v.seenHeartEvents.includes(ev.hearts) && ev.zone === currentZone) {
        return { villagerId: vid, event: ev };
      }
    }
  }
  return null;
}

export function completeHeartEventDetailed(
  save: SaveState,
  villagerId: string,
  heartsMilestone: number,
  choiceBonus = false
): { ok: boolean; msg: string; warmth: number; renown: number; treatId?: TreatId; revealedTaste?: string } {
  const v = save.villagers[villagerId];
  const cfg = VILLAGER_SCHEDULES[villagerId];
  const ev = cfg?.heartEvents.find((e) => e.hearts === heartsMilestone);
  if (!v || !ev || v.seenHeartEvents.includes(heartsMilestone)) {
    return { ok: false, msg: '', warmth: 0, renown: 0 };
  }
  v.seenHeartEvents.push(heartsMilestone);
  v.lastHeartEventDay = save.totalDaysPlayed;
  if (choiceBonus) {
    v.friendshipPts = Math.min(1000, v.friendshipPts + 20);
    v.hearts = Math.min(10, Math.floor(v.friendshipPts / 100));
  }
  const perkMult =
    (hasSkillPerk(save, 'pack_harmony_pro') ? 1.3 : 1.0) * (hasSkillPerk(save, 'sanctuary_bond') ? 1.3 : 1.0);
  const baseWarmth = ev.rewardWarmth ?? (heartsMilestone === 2 ? 15 : 0);
  const warmth = baseWarmth > 0 ? Math.round(baseWarmth * perkMult) : 0;
  const renown = ev.rewardRenown ?? 0;
  if (warmth > 0) save.warmth += warmth;
  if (renown > 0) save.renown += renown;
  if (ev.rewardTreat) save.treats[ev.rewardTreat] = (save.treats[ev.rewardTreat] ?? 0) + 1;

  // On 2-Heart Story, also auto-reveal 1 undiscovered Loved taste so it immediately rewards social discovery!
  let revealedTaste: string | undefined;
  if (heartsMilestone === 2 && cfg.tastes.loved.length > 0) {
    const unknownLoved = cfg.tastes.loved.find((item) => !v.discoveredTastes[item]);
    if (unknownLoved) {
      v.discoveredTastes[unknownLoved] = 'loved';
      revealedTaste = getDisplayName(unknownLoved);
    }
  }

  awardSkillXp(save, 'community', 35);
  const parts: string[] = [];
  if (warmth > 0) parts.push(`+${warmth} ✨`);
  if (renown > 0) parts.push(`+${renown} ★`);
  if (ev.rewardTreat) parts.push(`+1 ${getDisplayName(ev.rewardTreat)}`);
  if (revealedTaste) parts.push(`❤️ Learned favorite: ${revealedTaste}`);
  const rewardTxt = parts.length > 0 ? ` (${parts.join(' · ')})` : '';
  return {
    ok: true,
    msg: `💛 Story Complete: “${ev.title}”${rewardTxt}`,
    warmth,
    renown,
    treatId: ev.rewardTreat,
    revealedTaste
  };
}

export function completeHeartEvent(save: SaveState, villagerId: string, heartsMilestone: number): string {
  return completeHeartEventDetailed(save, villagerId, heartsMilestone, false).msg;
}

export function offerCloverKeepsakeCharm(save: SaveState, villagerId: string): { ok: boolean; msg: string } {
  const v = save.villagers[villagerId];
  if (!v) return { ok: false, msg: 'Unknown villager.' };
  if (v.dating) return { ok: false, msg: 'Already your Close Companion!' };
  if (v.hearts < 6) return { ok: false, msg: `Reach 6 ♥ hearts first (${v.hearts}/6 ♥).` };
  if (save.warmth < 50) return { ok: false, msg: 'Needs 50 ✨ Warmth to craft a Clover Keepsake Charm.' };
  save.warmth -= 50;
  v.dating = true;
  v.friendshipPts = Math.min(1000, v.friendshipPts + 100);
  v.hearts = Math.min(10, Math.floor(v.friendshipPts / 100));
  awardSkillXp(save, 'community', 50);
  return { ok: true, msg: '🍀 Offered Clover Keepsake Charm! They beamed with joy (+1 ♥)!' };
}

export function offerSanctuaryHearthKey(save: SaveState, villagerId: string): { ok: boolean; msg: string } {
  const v = save.villagers[villagerId];
  const cfg = VILLAGER_SCHEDULES[villagerId];
  if (!v || !cfg) return { ok: false, msg: 'Unknown villager.' };
  if (!v.dating) return { ok: false, msg: 'Offer a Clover Keepsake Charm first (at 6+ ♥)!' };
  if (v.hearts < 8) return { ok: false, msg: `Reach 8 ♥ hearts first (${v.hearts}/8 ♥).` };
  if (save.companionVillagerId === villagerId) return { ok: false, msg: 'Already sharing Sanctuary Home!' };
  if (save.warmth < 100) return { ok: false, msg: 'Needs 100 ✨ Warmth to forge the Sanctuary Hearth Key.' };
  save.warmth -= 100;
  // Clear previous roommate flag if switching
  if (save.companionVillagerId && save.villagers[save.companionVillagerId]) {
    save.villagers[save.companionVillagerId].roommate = false;
  }
  v.roommate = true;
  save.companionVillagerId = villagerId;
  save.renown += 60;
  awardSkillXp(save, 'community', 80);
  return {
    ok: true,
    msg: `🔑 Welcomed to Sanctuary Home! Built ${cfg.companionNook.icon} ${cfg.companionNook.title} indoors (+60 ★)!`
  };
}

export function buyFestivalStallItem(
  save: SaveState,
  festivalId: string,
  itemIdx: number
): { ok: boolean; msg: string } {
  const fest = FESTIVALS.find((f) => f.id === festivalId);
  const item = fest?.shopItems[itemIdx];
  if (!fest || !item) return { ok: false, msg: 'Item not available.' };
  if (save.warmth < item.costWarmth) return { ok: false, msg: `Needs ${item.costWarmth} ✨ Warmth.` };
  save.warmth -= item.costWarmth;
  if (item.kind === 'ingredient') {
    save.ingredients[item.id as IngredientId] = (save.ingredients[item.id as IngredientId] ?? 0) + item.qty;
  } else if (item.kind === 'treat') {
    save.treats[item.id as TreatId] = (save.treats[item.id as TreatId] ?? 0) + item.qty;
  } else if (item.kind === 'consumable') {
    save.consumables[item.id as ConsumableId] = (save.consumables[item.id as ConsumableId] ?? 0) + item.qty;
  } else if (item.kind === 'container') {
    save.mysteryContainers[item.id as MysteryContainerId] = (save.mysteryContainers[item.id as MysteryContainerId] ?? 0) + item.qty;
  }
  return { ok: true, msg: `🎪 Picked up ${item.name} at the ${fest.name} stall!` };
}

export function completeFestivalActivity(
  save: SaveState,
  festival: FestivalDef,
  score: number
): { ok: boolean; warmth: number; renown: number; msg: string } {
  const key = `Y${save.year}_${festival.id}`;
  const firstThisYear = !save.attendedFestivals.includes(key);
  if (firstThisYear) save.attendedFestivals.push(key);
  save.festivalHighScore[festival.id] = Math.max(save.festivalHighScore[festival.id] ?? 0, score);

  const heroMult = hasSkillPerk(save, 'town_hero') ? 1.5 : 1.0;
  const encoreKey = `fest_encore_${festival.id}`;
  let warmth = 0;
  let renown = 0;
  if (firstThisYear) {
    warmth = Math.round(festival.prizeWarmth * heroMult);
    renown = festival.prizeRenown;
    save.warmth += warmth;
    save.renown += renown;
    for (const v of Object.values(save.villagers)) {
      v.friendshipPts = Math.min(1000, v.friendshipPts + 50);
      v.hearts = Math.min(10, Math.floor(v.friendshipPts / 100));
    }
    awardSkillXp(save, 'community', 55);
  } else if (!save.dailyClaimed[encoreKey]) {
    save.dailyClaimed[encoreKey] = true;
    warmth = 12;
    save.warmth += warmth;
    awardSkillXp(save, 'community', 10);
  }
  return {
    ok: true,
    warmth,
    renown,
    msg: `${festival.icon} ${festival.name} Score: ${score}!${warmth || renown ? ` (+${warmth} ✨${renown ? `, +${renown} ★` : ''})` : ' (New Encore Run!)'}`
  };
}

export function getAllCoastalDogs(): typeof COASTAL_DOGS {
  return COASTAL_DOGS;
}
