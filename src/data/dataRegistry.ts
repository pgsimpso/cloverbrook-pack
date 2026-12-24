import seasonsJson from './json/seasons.json';
import itemsJson from './json/items_and_recipes.json';
import socialJson from './json/dogs_and_villagers.json';
import progressionJson from './json/progression.json';
import explorationJson from './json/exploration_and_events.json';
import {
  ConsumableId,
  GearId,
  GiftTasteTier,
  IngredientDef,
  IngredientId,
  MysteryContainerId,
  ProcessingStationId,
  SeasonType,
  SkillId,
  TimePhase,
  TreatId,
  TreatRecipe,
  WeatherType,
  WorldUnlockFlag,
  YardDebrisKind,
  YardDecorId,
  YardGroundStyle
} from './types';

export interface SeasonDataDef {
  id: SeasonType;
  label: string;
  iconImg: string;
  accent: string;
  chipBg: string;
  desc: string;
  weatherChances: { sunny: number; rain: number };
  seasonalForage: IngredientId[];
  ambientParticle: 'petals' | 'fireflies' | 'leaves' | 'snow';
  palette: { sky: string; fog: string; grassTint: string };
}

export interface LuckTierDef {
  id: string;
  min: number;
  max: number;
  label: string;
  icon: string;
  desc: string;
}

export interface MorningBroadcastDef {
  dayMod: number;
  title: string;
  tip: string;
  recipeHint: TreatId;
}

export interface ProcessingRecipeDef {
  id: string;
  input: Partial<Record<IngredientId, number>>;
  outputTreat: TreatId;
  outputQty: number;
  durationMinutes: number;
  warmthBonus: number;
}

export interface ProcessingStationDef {
  id: ProcessingStationId;
  name: string;
  icon: string;
  costWarmth: number;
  desc: string;
  recipes: ProcessingRecipeDef[];
}

export interface ConsumableDef {
  id: ConsumableId;
  name: string;
  icon: string;
  costWarmth: number;
  desc: string;
}

export interface MysteryLootEntry {
  kind: 'artifact' | 'note' | 'warmth' | 'ingredient';
  id: string;
  name: string;
  icon: string;
  weight: number;
  renown?: number;
  warmth?: number;
  qty?: number;
  caption: string;
}

export interface MysteryContainerDef {
  name: string;
  icon: string;
  appraisalCost: number;
  lootTable: MysteryLootEntry[];
}

export interface GearTierDef {
  tier: number;
  name: string;
  costWarmth: number;
  costRenown: number;
}

export interface GearItemDef {
  id: GearId;
  name: string;
  icon: string;
  desc: string;
  tierEffects: string[];
}

export interface SkillPerkDef {
  id: string;
  name: string;
  desc: string;
}

export interface SkillDef {
  id: SkillId;
  name: string;
  icon: string;
  desc: string;
  lv5Perks: SkillPerkDef[];
  lv10Perks: SkillPerkDef[];
}

export interface BundleRequirementDef {
  kind: 'ingredient' | 'treat' | 'museumCount';
  id: string;
  qty: number;
  label: string;
}

export interface RestorationBundleDef {
  id: string;
  title: string;
  icon: string;
  unlockFlag: WorldUnlockFlag;
  unlockLabel: string;
  buyoutWarmth: number;
  rewardRenown: number;
  requirements: BundleRequirementDef[];
}

export interface YardDebrisDef {
  id: YardDebrisKind;
  name: string;
  icon: string;
  pepCost: number;
  rewardWarmth: number;
  rewardIngredient?: IngredientId;
  preferredTalent: string;
  geodeChance?: number;
}

export interface YardGroundDef {
  id: YardGroundStyle;
  name: string;
  icon: string;
  costWarmth: number;
}

export interface YardDecorDef {
  id: YardDecorId;
  name: string;
  icon: string;
  costWarmth: number;
  desc: string;
}

export interface MuseumMilestoneDef {
  count: number;
  title: string;
  rewardWarmth: number;
  unlockText: string;
}

export interface HeartEventChoiceOption {
  label: string;
  mood: 'neutral' | 'happy' | 'blush' | 'excited';
  reply: string;
}

export interface HeartEventDef {
  hearts: number;
  title: string;
  zone: string;
  lines: string[];
  choice?: {
    prompt: string;
    options: HeartEventChoiceOption[];
  };
  rewardWarmth?: number;
  rewardRenown?: number;
  rewardTreat?: TreatId;
}

export interface VillagerScheduleConfig {
  birthday: { season: SeasonType; day: number };
  homeSpot: { x: number; z: number; label: string };
  schedule: Record<TimePhase | 'rain', { x: number; z: number; activity: string }>;
  tastes: Record<GiftTasteTier, string[]>;
  companionNook: { title: string; icon: string; choreDesc: string };
  heartEvents: HeartEventDef[];
}

export interface CoastalDogDef {
  id: string;
  defaultName: string;
  mixLabel: string;
  talent: string;
  talentLabel: string;
  quirk: string;
  favoriteTreat: TreatId;
  spriteId: string;
  sizeScale: number;
  barkPitch: number;
  defaultCosmetic: string;
  unlockNote: string;
}

export interface CreekCatchDef {
  id: string;
  name: string;
  icon: string;
  pattern: 'smooth' | 'darting' | 'sinker' | 'floater';
  difficulty: number;
  seasons: SeasonType[];
  weather: 'any' | WeatherType;
  zone: 'any' | 'creek' | 'lake';
  legendary?: boolean;
  rewardIngredient?: IngredientId;
  rewardContainer?: MysteryContainerId;
  qty?: number;
  warmth: number;
  renown?: number;
}

export interface SecretNoteDef {
  id: string;
  num: number;
  title: string;
  body: string;
  revealTaste?: { villagerId: string; items: string[] };
  stashRewardWarmth?: number;
}

export interface SunbeamShopItemDef {
  id: string;
  name: string;
  icon: string;
  costSeaGlass: number;
  desc: string;
}

export interface FestivalShopItemDef {
  id: string;
  kind: 'ingredient' | 'treat' | 'consumable' | 'container';
  name: string;
  qty: number;
  costWarmth: number;
}

export interface FestivalDef {
  id: string;
  season: SeasonType;
  day: number;
  name: string;
  icon: string;
  location: string;
  minigameKind: 'egg_sniff' | 'treat_tasting' | 'fetch_showcase' | 'grange_display' | 'gift_exchange';
  desc: string;
  shopItems: FestivalShopItemDef[];
  prizeWarmth: number;
  prizeRenown: number;
}

export const CALENDAR_CONFIG = {
  daysPerSeason: seasonsJson.daysPerSeason,
  dayStartMinutes: seasonsJson.dayStartMinutes,
  curfewMinutes: seasonsJson.curfewMinutes,
  realMinutesPerDay: seasonsJson.realMinutesPerDay
};

export const SEASON_DATA: SeasonDataDef[] = seasonsJson.seasons as SeasonDataDef[];
export const SEASON_DATA_MAP: Record<SeasonType, SeasonDataDef> = Object.fromEntries(
  SEASON_DATA.map((s) => [s.id, s])
) as Record<SeasonType, SeasonDataDef>;

export const LUCK_TIERS: LuckTierDef[] = seasonsJson.luckTiers as LuckTierDef[];
export const MORNING_BROADCASTS: MorningBroadcastDef[] = seasonsJson.morningBroadcasts as MorningBroadcastDef[];

export const JSON_INGREDIENTS: IngredientDef[] = itemsJson.ingredients as IngredientDef[];
export const JSON_TREATS: TreatRecipe[] = itemsJson.treats as TreatRecipe[];
export const PROCESSING_STATIONS: ProcessingStationDef[] = itemsJson.processingStations as ProcessingStationDef[];
export const EXPEDITION_CONSUMABLES: ConsumableDef[] = itemsJson.expeditionConsumables as ConsumableDef[];
export const MYSTERY_CONTAINERS: Record<MysteryContainerId, MysteryContainerDef> =
  itemsJson.mysteryContainers as Record<MysteryContainerId, MysteryContainerDef>;

export const ALL_MYSTERY_ARTIFACTS: MysteryLootEntry[] = [
  ...MYSTERY_CONTAINERS.mossy_geode.lootTable,
  ...MYSTERY_CONTAINERS.corked_bottle.lootTable
].filter((e) => e.kind === 'artifact');

export const GEAR_TIERS: GearTierDef[] = progressionJson.gearTiers as GearTierDef[];
export const GEAR_ITEMS: GearItemDef[] = progressionJson.gearItems as GearItemDef[];
export const SKILL_DEFS: SkillDef[] = progressionJson.skills as SkillDef[];
export const SKILL_XP_THRESHOLDS: number[] = progressionJson.skillXpThresholds as number[];
export const RESTORATION_BUNDLES: RestorationBundleDef[] = progressionJson.restorationBundles as RestorationBundleDef[];
export const YARD_GRID_CONFIG = {
  originX: progressionJson.yardGrid.originX,
  originZ: progressionJson.yardGrid.originZ,
  cols: progressionJson.yardGrid.cols,
  rows: progressionJson.yardGrid.rows,
  tileSize: progressionJson.yardGrid.tileSize,
  debrisTypes: progressionJson.yardGrid.debrisTypes as YardDebrisDef[],
  groundStyles: progressionJson.yardGrid.groundStyles as YardGroundDef[],
  decorItems: progressionJson.yardGrid.decorItems as YardDecorDef[]
};
export const MUSEUM_MILESTONES: MuseumMilestoneDef[] = progressionJson.museumMilestones as MuseumMilestoneDef[];

export const VILLAGER_SCHEDULES: Record<string, VillagerScheduleConfig> =
  socialJson.villagerSchedules as Record<string, VillagerScheduleConfig>;
export const COASTAL_DOGS: CoastalDogDef[] = socialJson.coastalDogs as CoastalDogDef[];

export const EXPEDITION_CONFIG = explorationJson.expeditions;
export const CREEK_CATCHES: CreekCatchDef[] = explorationJson.creekSkimming.catches as CreekCatchDef[];
export const SECRET_NOTES: SecretNoteDef[] = explorationJson.secretNotes as SecretNoteDef[];
export const SUNBEAM_ISLE_CONFIG = explorationJson.sunbeamIsle as {
  name: string;
  requiresFlag: WorldUnlockFlag;
  tidepoolSequence: string[];
  seaGlassShop: SunbeamShopItemDef[];
};
export const FESTIVALS: FestivalDef[] = explorationJson.festivals as FestivalDef[];

export function getLuckTier(luckScalar: number): LuckTierDef {
  for (const t of LUCK_TIERS) {
    if (luckScalar <= t.max) return t;
  }
  return LUCK_TIERS[LUCK_TIERS.length - 1];
}

export function getFestivalForDate(season: SeasonType, day: number): FestivalDef | null {
  return FESTIVALS.find((f) => f.season === season && f.day === day) ?? null;
}

export function getBirthdayVillager(season: SeasonType, day: number): string | null {
  for (const [vid, cfg] of Object.entries(VILLAGER_SCHEDULES)) {
    if (cfg.birthday.season === season && cfg.birthday.day === day) return vid;
  }
  return null;
}

export function getGiftTaste(villagerId: string, itemId: string): GiftTasteTier {
  const cfg = VILLAGER_SCHEDULES[villagerId];
  if (!cfg) return 'neutral';
  for (const tier of ['loved', 'liked', 'disliked', 'hated', 'neutral'] as GiftTasteTier[]) {
    if (cfg.tastes[tier]?.includes(itemId)) return tier;
  }
  return 'neutral';
}

const TALENT_DISPLAY_NAMES: Record<string, string> = {
  digger: 'Digger',
  tracker: 'Scent Tracker',
  herder: 'Orchard Herder',
  splasher: 'Creek Splasher',
  heartwarmer: 'Heart-Warmer'
};

/** Clean Title-Case display name helper so zero raw snake_case IDs ever leak into the UI. */
export function getDisplayName(id: string): string {
  const ing = JSON_INGREDIENTS.find((i) => i.id === id);
  if (ing) return ing.name;
  const tr = JSON_TREATS.find((t) => t.id === id);
  if (tr) return tr.name;
  const st = PROCESSING_STATIONS.find((s) => s.id === id);
  if (st) return st.name;
  const dc = YARD_GRID_CONFIG.decorItems.find((d) => d.id === id);
  if (dc) return dc.name;
  const con = EXPEDITION_CONSUMABLES.find((c) => c.id === id);
  if (con) return con.name;
  const shop = SUNBEAM_ISLE_CONFIG.seaGlassShop.find((s) => s.id === id);
  if (shop) return shop.name;
  for (const sk of SKILL_DEFS) {
    const p = [...sk.lv5Perks, ...sk.lv10Perks].find((x) => x.id === id);
    if (p) return p.name;
  }
  if (TALENT_DISPLAY_NAMES[id]) return TALENT_DISPLAY_NAMES[id];
  return id
    .split('_')
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ''))
    .join(' ');
}

export function validateDataSchemas(): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  if (SEASON_DATA.length !== 4) errors.push(`Expected 4 seasons, got ${SEASON_DATA.length}`);
  if (CALENDAR_CONFIG.daysPerSeason !== 28) errors.push(`Expected 28 daysPerSeason, got ${CALENDAR_CONFIG.daysPerSeason}`);
  if (SKILL_DEFS.length !== 5) errors.push(`Expected 5 skill trees, got ${SKILL_DEFS.length}`);
  if (GEAR_ITEMS.length !== 4 || GEAR_TIERS.length !== 5) errors.push('Invalid gear tiers/items schema');
  if (RESTORATION_BUNDLES.length < 4) errors.push('Missing restoration bundles');
  if (FESTIVALS.length < 8) errors.push('Expected 2 festivals per season (8 total)');
  if (SECRET_NOTES.length < 10) errors.push('Expected at least 10 secret notes');
  if (CREEK_CATCHES.filter((c) => c.legendary).length !== 4) errors.push('Expected 4 seasonal legendary creek finds');
  return { ok: errors.length === 0, errors };
}
