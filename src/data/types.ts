export type DogTalent = 'digger' | 'tracker' | 'splasher' | 'herder' | 'heartwarmer';

export type DogCosmetic =
  | 'none'
  | 'red_bandana'
  | 'sage_scarf'
  | 'honey_scarf'
  | 'flower_collar'
  | 'raincoat'
  | 'star_collar';

export type WeatherType = 'sunny' | 'rain' | 'snow';
export type SeasonType = 'spring' | 'summer' | 'fall' | 'winter';
export type PortraitMood = 'neutral' | 'happy' | 'blush' | 'excited';
export type TimePhase = 'morning' | 'afternoon' | 'golden' | 'twilight';
export type ZoneId = 'sanctuary' | 'village' | 'orchard' | 'creek' | 'ridge' | 'woods' | 'lake';
export type BuildingId = 'sanctuary' | 'bakery' | 'bookshop' | 'windmill' | 'watermill' | 'boathouse';

export type IngredientId =
  | 'blackberries'
  | 'golden_oats'
  | 'sweet_apples'
  | 'honey_clover'
  | 'creek_minnows'
  | 'autumn_pumpkin'
  | 'spring_clover_shoot'
  | 'summer_sunberry'
  | 'winter_pine_nut'
  | 'sea_glass';

export type TreatId =
  | 'oat_honey_biscuit'
  | 'apple_cinnamon_crunch'
  | 'crispy_creek_chew'
  | 'pumpkin_peanut_heart'
  | 'warm_bakery_pretzel'
  | 'clover_nectar_chew'
  | 'smoked_sprat_jerky'
  | 'starlight_biscuit';

export type GearId = 'brush' | 'whistle' | 'fetch_toy' | 'satchel';
export type SkillId = 'rescue' | 'foraging' | 'tracking' | 'play' | 'community';
export type WorldUnlockFlag =
  | 'bridgeRepaired'
  | 'lanternConservatory'
  | 'expandedSignposts'
  | 'sunbeamFerry';

export type YardGroundStyle = 'meadow' | 'stone_path' | 'cedar_deck' | 'clover_bed';
export type YardDebrisKind = 'twigs' | 'pebbles' | 'brambles' | 'weeds';
export type ProcessingStationId = 'honey_infuser' | 'creek_smokehouse' | 'herbal_drying_rack';
export type YardDecorId = 'agility_hoop' | 'cozy_doghouse' | 'flower_planter' | 'stone_birdbath' | 'isle_hammock';
export type ConsumableId = 'scent_bomb' | 'trail_bell' | 'lantern_charm';
export type MysteryContainerId = 'mossy_geode' | 'corked_bottle';
export type GiftTasteTier = 'loved' | 'liked' | 'neutral' | 'disliked' | 'hated';

export interface Vec2 {
  x: number;
  z: number;
}

export interface DogDef {
  id: string;
  defaultName: string;
  mixLabel: string;
  talent: DogTalent;
  talentLabel: string;
  quirk: string;
  favoriteTreat: TreatId;
  spriteId: string;
  sizeScale: number;
  barkPitch: number;
  defaultCosmetic: DogCosmetic;
  strayPos: Vec2;
  strayZone: ZoneId;
  requiresBridge?: boolean;
  prefersRain?: boolean;
  needsBrush: boolean;
  needsHeartWarmer?: boolean;
  shyLevel: number;
  hintText: string;
  puzzleId?: string;
  puzzleHint?: string;
  startedRescued?: boolean;
}

export interface DogRuntimeState {
  id: string;
  name: string;
  rescued: boolean;
  inWalkingPack: boolean;
  matchedVillagerId: string | null;
  hearts: number;
  pettedToday: boolean;
  cosmetic: DogCosmetic;
  trustProgress: number;
  brushedClean: boolean;
  packGreeted: boolean;
  treatGiven: boolean;
}

export interface VillagerDef {
  id: string;
  name: string;
  role: string;
  shopName: string;
  spriteId: string;
  portraitId: string;
  pos: Vec2;
  intendedDogId: string;
  wishText: string;
  greetings: string[];
  postBridgeGreetings?: string[];
  matchedGreetings: string[];
  bonfireLines: string[];
  unlockCosmetic?: DogCosmetic;
}

export interface VillagerRuntimeState {
  id: string;
  hearts: number;          // 0..10 hearts
  friendshipPts: number;   // 0..1000 (100 pts per heart!)
  talkedToday: boolean;
  giftedToday: boolean;
  matchedDogId: string | null;
  discoveredTastes: Record<string, GiftTasteTier>;
  seenHeartEvents: number[];
  lastHeartEventDay?: number;
  dating: boolean;
  roommate: boolean;
}

export interface IngredientDef {
  id: IngredientId;
  name: string;
  icon: string;
  iconImg?: string;
  seasons?: SeasonType[];
  warmthValue?: number;
  desc?: string;
}

export interface TreatRecipe {
  id: TreatId;
  name: string;
  icon: string;
  iconImg?: string;
  desc?: string;
  pepRestore?: number;
  buffLabel: string;
  buffDesc: string;
  ingredients: Partial<Record<IngredientId, number>>;
}

export interface RelicDef {
  id: string;
  name: string;
  icon: string;
  method: 'digger' | 'splasher' | 'herder';
  pos: Vec2;
  zone: ZoneId;
  requiresBridge?: boolean;
  caption: string;
  renown: number;
}

export interface TownRequestDef {
  id: string;
  title: string;
  requesterId: string;
  desc: string;
  renown: number;
  check: (save: SaveState) => boolean;
}

export interface YardPropDef {
  id: string;
  name: string;
  icon: string;
  costWarmth: number;
  pos: Vec2;
}

export interface CosmeticDef {
  id: DogCosmetic;
  name: string;
  icon: string;
  color: string;
  minTownRank: number;
}

export interface SignpostDef {
  id: string;
  zone: ZoneId;
  label: string;
  pos: Vec2;
  spawnPos: Vec2;
  requiresBridge?: boolean;
}

export interface PuzzleState {
  bakeryCrumbsFound: number[];
  bakerySpiceProgress: number;
  windmillPinFound: boolean;
  windmillFixed: boolean;
  ducksHerded: number;
  sluiceLeversPulled: number[];
  sluiceIntakePulled: boolean;
  sluiceBalanced: boolean;
  ridgeTunnelDug: boolean;
  lakeLanternsLit: number[];
  lakeLanternProgress: number;
  runeProgress: number;
}

export interface ProcessingJobState {
  recipeId: string;
  outputTreat: TreatId;
  outputQty: number;
  warmthBonus: number;
  remainingMinutes: number;
  totalMinutes: number;
}

export interface YardTileState {
  col: number;
  row: number;
  ground: YardGroundStyle;
  debris: YardDebrisKind | null;
  objectKind: 'none' | 'machine' | 'decor';
  objectId: string | null;
  job: ProcessingJobState | null;
}

export interface SkillProgressState {
  xp: number;
  level: number; // 1..10
  perkLv5: string | null;
  perkLv10: string | null;
}

export interface ExpeditionProgressState {
  deepestPineGlade: number;       // 0..35
  unlockedCheckpoints: number[];  // [1, 5, 10, ...]
  bestEndlessGlade: number;
  runsCompleted: number;
}

export interface SunbeamIsleState {
  tidepoolProgress: number; // 0..4
  coastalDogsBefriended: string[];
  purchasedShopIds: string[];
  visitedToday: boolean;
}

export interface SaveState {
  day: number;                    // 1..28 within current season
  year: number;                   // 1+
  totalDaysPlayed: number;        // 1+
  season: SeasonType;
  timeMinutes: number;            // 360 (6:00 AM) .. 1560 (2:00 AM curfew)
  weather: WeatherType;
  tomorrowWeather: WeatherType;
  dailyLuck: number;              // 0.78..1.38
  pep: number;                    // 0..maxPep
  maxPep: number;                 // base 100
  drowsyMorning: boolean;         // soft penalty after 2:00 AM curfew pass-out
  renown: number;
  warmth: number;
  bridgeRepaired: boolean;
  worldFlags: Record<WorldUnlockFlag, boolean>;
  completedBundles: string[];
  bundleContributions: Record<string, Record<string, number>>;
  gearTiers: Record<GearId, number>;
  skills: Record<SkillId, SkillProgressState>;
  pendingSkillChoices: { skillId: SkillId; milestone: 5 | 10 }[];
  yardTiles: Record<string, YardTileState>; // key = `${col},${row}`
  yardInventory: Record<string, number>;    // unplaced crafted machines/decor
  consumables: Record<ConsumableId, number>;
  mysteryContainers: Record<MysteryContainerId, number>;
  appraisedArtifacts: string[];             // unique artifacts cracked from geodes/bottles
  donatedArtifacts: string[];               // unique artifacts donated to Jun's museum
  appraisalDryCount: number;                // cracks since last new artifact or secret note (3-crack pity)
  totalAppraisals?: number;
  totalForages?: number;
  claimedMuseumMilestones: number[];
  foundSecretNotes: string[];
  claimedNoteStashes: string[];
  caughtLegendaries: string[];
  skimmingCatchesTotal: number;
  expedition: ExpeditionProgressState;
  sunbeamIsle: SunbeamIsleState;
  companionVillagerId: string | null;       // Sanctuary Home cohabitation / roommate
  lastMorningChoreNote: string | null;
  attendedFestivals: string[];              // `${year}_${festivalId}`
  festivalHighScore: Record<string, number>;
  bonfireHeldCount: number;
  fetchCount: number;
  bestFetchStreak: number;
  bakedCount: number;
  visitedBuildings: BuildingId[];
  selectedTreatId: TreatId;
  claimedTreasuresToday: string[];
  dailyClaimed: Record<string, boolean>;
  discoveredSignposts: string[];
  puzzles: PuzzleState;
  dogs: Record<string, DogRuntimeState>;
  villagers: Record<string, VillagerRuntimeState>;
  ingredients: Record<IngredientId, number>;
  treats: Record<TreatId, number>;
  foundRelics: string[];
  donatedRelics: string[];
  completedRequests: string[];
  placedYardProps: string[];
  unlockedCosmetics: DogCosmetic[];
  tutorialSeen: boolean;
}
