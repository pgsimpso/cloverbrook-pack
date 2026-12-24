import {
  COSMETICS,
  createInitialSave,
  DOG_DEFS,
  getTownRank,
  InitialSaveOptions,
  RELIC_DEFS,
  SEASON_ORDER,
  TOWN_REQUESTS,
  TREAT_RECIPES,
  VILLAGER_DEFS,
  YARD_PROPS
} from '../data/gameData';
import {
  CALENDAR_CONFIG,
  CreekCatchDef,
  FestivalDef,
  getBirthdayVillager,
  getFestivalForDate
} from '../data/dataRegistry';
import {
  BuildingId,
  ConsumableId,
  DogCosmetic,
  DogDef,
  DogTalent,
  GearId,
  IngredientId,
  MysteryContainerId,
  ProcessingStationId,
  SaveState,
  SeasonType,
  SkillId,
  TimePhase,
  TreatId,
  WeatherType,
  YardDecorId,
  YardGroundStyle
} from '../data/types';
import { dayStartBus, DayStartEvent } from './dayBus';
import {
  appraiseMysteryContainer,
  awardSkillXp,
  buyExpeditionConsumable,
  buyFestivalStallItem,
  buySunbeamSeaGlassItem,
  checkMuseumMilestones,
  chooseSkillProfession,
  claimSecretNoteStash,
  clearYardDebrisOnTile,
  collectStationOutput,
  completeFestivalActivity,
  completeHeartEvent,
  completeHeartEventDetailed,
  computeMaxPep,
  contributeBundleRequirement,
  craftYardItemToInventory,
  discoverSecretNote,
  donateAppraisedArtifacts,
  ExpeditionPathKind,
  exploreExpeditionGlade,
  formatLifeClock,
  fundBundleWithWarmthGrant,
  getTimePhaseFromMinutes,
  giveVillagerGift,
  hasSkillPerk,
  interactSunbeamTidepool,
  interactYardDecor,
  isPastCurfew,
  moveYardObject,
  offerCloverKeepsakeCharm,
  offerSanctuaryHearthKey,
  placeYardObjectOnTile,
  removeYardObjectFromTile,
  restorePep,
  rewardCreekCatch,
  rollDailyLuck,
  rollWeatherForSeason,
  runDailyYardAutomation,
  seededRand01,
  setYardTileGround,
  shipItemForWarmth,
  spendPep,
  startStationProcessing,
  tickProcessingMachines,
  upgradeGearItem
} from './lifeSimSystems';

const STORAGE_KEY = 'cloverbrook_pack_save_v2';

export interface RankUpBannerInfo {
  rank: number;
  title: string;
  perk: string;
}

export class GameStateManager {
  public save: SaveState;
  private listeners = new Set<() => void>();
  private lastKnownRank = 1;
  private pendingRankUp: RankUpBannerInfo | null = null;

  constructor() {
    this.save = this.load();
    this.lastKnownRank = getTownRank(this.save.renown).current.rank;
    this.syncProgressUnlocks(false);
  }

  public consumePendingRankUp(): RankUpBannerInfo | null {
    const out = this.pendingRankUp;
    this.pendingRankUp = null;
    return out;
  }

  private load(): SaveState {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return createInitialSave();
      const parsed = JSON.parse(raw) as Partial<SaveState>;
      const base = createInitialSave();
      const loadedPuzzles = { ...base.puzzles, ...(parsed.puzzles ?? {}) };
      // Clean backwards-compatible migration for existing saves
      if (loadedPuzzles.bakeryCrumbsFound.length >= 3 && loadedPuzzles.bakerySpiceProgress < 3) {
        loadedPuzzles.bakerySpiceProgress = 3;
      }
      if (loadedPuzzles.sluiceLeversPulled.length >= 2 && !loadedPuzzles.sluiceBalanced) {
        loadedPuzzles.sluiceIntakePulled = true;
        loadedPuzzles.sluiceBalanced = true;
      }
      if (loadedPuzzles.lakeLanternsLit.length >= 4 && loadedPuzzles.lakeLanternProgress < 4) {
        loadedPuzzles.lakeLanternProgress = 4;
      }
      const mergedVillagers: SaveState['villagers'] = { ...base.villagers };
      for (const [vid, vBase] of Object.entries(base.villagers)) {
        const pv = parsed.villagers?.[vid];
        if (pv) {
          const hearts = Math.max(0, Math.min(10, pv.hearts ?? vBase.hearts));
          mergedVillagers[vid] = {
            ...vBase,
            ...pv,
            hearts,
            friendshipPts: pv.friendshipPts ?? hearts * 100,
            giftedToday: pv.giftedToday ?? false,
            discoveredTastes: { ...(pv.discoveredTastes ?? {}) },
            seenHeartEvents: Array.isArray(pv.seenHeartEvents) ? [...pv.seenHeartEvents] : [],
            dating: Boolean(pv.dating),
            roommate: Boolean(pv.roommate)
          };
        }
      }

      const mergedSkills: SaveState['skills'] = { ...base.skills };
      for (const sid of Object.keys(base.skills) as SkillId[]) {
        if (parsed.skills?.[sid]) {
          mergedSkills[sid] = { ...base.skills[sid], ...parsed.skills[sid] };
        }
      }

      const loadedWorldFlags = {
        ...base.worldFlags,
        ...(parsed.worldFlags ?? {}),
        bridgeRepaired: Boolean(parsed.bridgeRepaired || parsed.worldFlags?.bridgeRepaired)
      };

      const migrated: SaveState = {
        ...base,
        ...parsed,
        day: Math.max(1, Math.min(CALENDAR_CONFIG.daysPerSeason, parsed.day ?? 1)),
        year: parsed.year ?? 1,
        totalDaysPlayed: parsed.totalDaysPlayed ?? parsed.day ?? 1,
        season: parsed.season ?? 'spring',
        timeMinutes: parsed.timeMinutes ?? CALENDAR_CONFIG.dayStartMinutes,
        weather: parsed.weather ?? 'sunny',
        tomorrowWeather: parsed.tomorrowWeather ?? 'sunny',
        dailyLuck: parsed.dailyLuck ?? 1.05,
        pep: parsed.pep ?? base.pep,
        maxPep: parsed.maxPep ?? base.maxPep,
        drowsyMorning: Boolean(parsed.drowsyMorning),
        bridgeRepaired: loadedWorldFlags.bridgeRepaired,
        worldFlags: loadedWorldFlags,
        completedBundles: Array.isArray(parsed.completedBundles) ? [...parsed.completedBundles] : [],
        bundleContributions: { ...(parsed.bundleContributions ?? {}) },
        gearTiers: { ...base.gearTiers, ...(parsed.gearTiers ?? {}) },
        skills: mergedSkills,
        pendingSkillChoices: Array.isArray(parsed.pendingSkillChoices) ? [...parsed.pendingSkillChoices] : [],
        yardTiles: parsed.yardTiles && Object.keys(parsed.yardTiles).length > 0 ? { ...base.yardTiles, ...parsed.yardTiles } : base.yardTiles,
        yardInventory: { ...(parsed.yardInventory ?? {}) },
        consumables: { ...base.consumables, ...(parsed.consumables ?? {}) },
        mysteryContainers: { ...base.mysteryContainers, ...(parsed.mysteryContainers ?? {}) },
        appraisedArtifacts: Array.isArray(parsed.appraisedArtifacts) ? [...parsed.appraisedArtifacts] : [],
        donatedArtifacts: Array.isArray(parsed.donatedArtifacts) ? [...parsed.donatedArtifacts] : [],
        appraisalDryCount: parsed.appraisalDryCount ?? 0,
        claimedMuseumMilestones: Array.isArray(parsed.claimedMuseumMilestones) ? [...parsed.claimedMuseumMilestones] : [],
        foundSecretNotes: Array.isArray(parsed.foundSecretNotes) ? [...parsed.foundSecretNotes] : [],
        claimedNoteStashes: Array.isArray(parsed.claimedNoteStashes) ? [...parsed.claimedNoteStashes] : [],
        caughtLegendaries: Array.isArray(parsed.caughtLegendaries) ? [...parsed.caughtLegendaries] : [],
        skimmingCatchesTotal: parsed.skimmingCatchesTotal ?? 0,
        expedition: { ...base.expedition, ...(parsed.expedition ?? {}) },
        sunbeamIsle: { ...base.sunbeamIsle, ...(parsed.sunbeamIsle ?? {}) },
        companionVillagerId: parsed.companionVillagerId ?? null,
        lastMorningChoreNote: parsed.lastMorningChoreNote ?? null,
        attendedFestivals: Array.isArray(parsed.attendedFestivals) ? [...parsed.attendedFestivals] : [],
        festivalHighScore: { ...(parsed.festivalHighScore ?? {}) },
        visitedBuildings: Array.isArray(parsed.visitedBuildings) ? [...parsed.visitedBuildings] : [],
        claimedTreasuresToday: Array.isArray(parsed.claimedTreasuresToday) ? [...parsed.claimedTreasuresToday] : [],
        bestFetchStreak: parsed.bestFetchStreak ?? 0,
        bakedCount: parsed.bakedCount ?? 0,
        selectedTreatId: parsed.selectedTreatId ?? 'oat_honey_biscuit',
        dailyClaimed: { ...(parsed.dailyClaimed ?? {}) },
        puzzles: loadedPuzzles,
        dogs: { ...base.dogs, ...(parsed.dogs ?? {}) },
        villagers: mergedVillagers,
        ingredients: { ...base.ingredients, ...(parsed.ingredients ?? {}) },
        treats: { ...base.treats, ...(parsed.treats ?? {}) }
      };
      migrated.maxPep = computeMaxPep(migrated);
      migrated.pep = Math.min(migrated.maxPep, Math.max(0, migrated.pep));
      return migrated;
    } catch {
      return createInitialSave();
    }
  }

  public persist(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.save));
    } catch {
      // ignore quota errors
    }
    for (const fn of this.listeners) fn();
  }

  public subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  public resetSave(options?: InitialSaveOptions): void {
    this.save = createInitialSave(options);
    this.lastKnownRank = getTownRank(this.save.renown).current.rank;
    this.pendingRankUp = null;
    if (options?.startOnStarlightEve) {
      this.persist();
    } else {
      try {
        localStorage.removeItem(STORAGE_KEY);
      } catch {
        // ignore storage errors
      }
      for (const fn of this.listeners) fn();
    }
  }

  public getTimePhase(): TimePhase {
    return getTimePhaseFromMinutes(this.save.timeMinutes);
  }

  public formatClock(): string {
    return formatLifeClock(this.save.timeMinutes);
  }

  public advanceTime(minutesDelta: number): { curfewTriggered: boolean; readyMachines: number } {
    const prev = this.save.timeMinutes;
    this.save.timeMinutes = Math.min(CALENDAR_CONFIG.curfewMinutes, this.save.timeMinutes + minutesDelta);
    const actualDelta = Math.max(0, this.save.timeMinutes - prev);
    const readyMachines = actualDelta > 0 ? tickProcessingMachines(this.save, actualDelta) : 0;
    return { curfewTriggered: isPastCurfew(this.save.timeMinutes), readyMachines };
  }

  public setTimePhase(phase: TimePhase): void {
    const map: Record<TimePhase, number> = {
      morning: 480,
      afternoon: 810,
      golden: 1050,
      twilight: 1200
    };
    this.save.timeMinutes = map[phase];
    this.persist();
  }

  public getSeason(): SeasonType {
    return this.save.season ?? 'spring';
  }

  public setSeason(season: SeasonType): void {
    this.save.season = season;
    this.save.tomorrowWeather = rollWeatherForSeason(season, this.save.totalDaysPlayed * 17 + 3);
    this.persist();
  }

  public cycleSeason(): SeasonType {
    const cur = this.getSeason();
    const next = SEASON_ORDER[(SEASON_ORDER.indexOf(cur) + 1) % SEASON_ORDER.length];
    this.save.season = next;
    this.save.day = 1;
    this.save.tomorrowWeather = rollWeatherForSeason(next, this.save.totalDaysPlayed * 23 + 5);
    this.persist();
    return next;
  }

  public toggleWeather(): WeatherType {
    if (this.save.season === 'winter') {
      this.save.weather =
        this.save.weather === 'sunny' ? 'snow' : this.save.weather === 'snow' ? 'rain' : 'sunny';
    } else {
      this.save.weather = this.save.weather === 'sunny' ? 'rain' : 'sunny';
    }
    this.persist();
    return this.save.weather;
  }

  /**
   * Centralized OnDayStart() rollover hook:
   * - Advances 28-day seasonal calendar & year cleanly
   * - Applies tomorrow's forecast weather + rolls next weather & Daily Tail-Wag Luck
   * - Restores Pack Pep (full on Sanctuary Bed sleep; soft 65% + drowsyMorning on 2:00 AM curfew)
   * - Resets daily NPC, dog, treasure & perk flags
   * - Runs Sanctuary Yard helper automation, overnight artisan machine ticks, & companion chores
   * - Emits DayStartEvent to all subscribers and persists cleanly
   */
  public startNewDay(wasCurfewPassOut = false): DayStartEvent {
    const prevSeason = this.save.season;
    this.save.totalDaysPlayed = (this.save.totalDaysPlayed ?? 1) + 1;
    if (this.save.day >= CALENDAR_CONFIG.daysPerSeason) {
      this.save.day = 1;
      const nextIdx = (SEASON_ORDER.indexOf(prevSeason) + 1) % SEASON_ORDER.length;
      this.save.season = SEASON_ORDER[nextIdx];
      if (nextIdx === 0) this.save.year = (this.save.year ?? 1) + 1;
    } else {
      this.save.day += 1;
    }
    const seasonChanged = this.save.season !== prevSeason;

    this.save.timeMinutes = CALENDAR_CONFIG.dayStartMinutes; // 6:00 AM
    this.save.weather = this.save.tomorrowWeather ?? rollWeatherForSeason(this.save.season, this.save.totalDaysPlayed * 7);
    const nextSeasonForRoll =
      this.save.day >= CALENDAR_CONFIG.daysPerSeason
        ? SEASON_ORDER[(SEASON_ORDER.indexOf(this.save.season) + 1) % SEASON_ORDER.length]
        : this.save.season;
    this.save.tomorrowWeather = rollWeatherForSeason(nextSeasonForRoll, this.save.totalDaysPlayed * 13 + 9);
    this.save.dailyLuck = rollDailyLuck(this.save.totalDaysPlayed * 19 + this.save.year * 7);

    // Zero fail states: curfew escort is strictly a gentle, recoverable soft penalty!
    this.save.maxPep = computeMaxPep(this.save);
    if (wasCurfewPassOut) {
      this.save.drowsyMorning = true;
      this.save.pep = Math.round(this.save.maxPep * 0.65);
    } else {
      this.save.drowsyMorning = false;
      this.save.pep = this.save.maxPep;
    }

    this.save.dailyClaimed = {};
    this.save.claimedTreasuresToday = [];
    this.save.sunbeamIsle.visitedToday = false;
    for (const d of Object.values(this.save.dogs)) d.pettedToday = false;
    for (const v of Object.values(this.save.villagers)) {
      v.talkedToday = false;
      v.giftedToday = false;
    }

    const morningMessages = runDailyYardAutomation(this.save);
    if (seasonChanged) {
      morningMessages.unshift(`🍃 Welcome to ${this.save.season.toUpperCase()} Year ${this.save.year}! Seasonal forage & palettes refreshed!`);
    }
    if (wasCurfewPassOut) {
      morningMessages.unshift('🌙 Past 2:00 AM! Your pack guided you safely home to Sanctuary Bed (sip Clover Tea to shake off sleepy paws!).');
    }
    const todayFest = getFestivalForDate(this.save.season, this.save.day);
    if (todayFest) {
      morningMessages.push(`${todayFest.icon} Festival Today: ${todayFest.name} at ${todayFest.location}!`);
    }
    const bdayId = getBirthdayVillager(this.save.season, this.save.day);
    if (bdayId) {
      const vDef = VILLAGER_DEFS.find((v) => v.id === bdayId);
      if (vDef) morningMessages.push(`🎂 It’s ${vDef.name}’s Birthday today! Gifts earn 8× friendship!`);
    }

    this.persist();
    const evt: DayStartEvent = {
      day: this.save.day,
      year: this.save.year,
      totalDaysPlayed: this.save.totalDaysPlayed,
      season: this.save.season,
      prevSeason,
      seasonChanged,
      weather: this.save.weather,
      tomorrowWeather: this.save.tomorrowWeather,
      dailyLuck: this.save.dailyLuck,
      wasCurfewPassOut,
      festivalId: todayFest?.id ?? null,
      birthdayVillagerId: bdayId,
      morningMessages
    };
    dayStartBus.emit(evt);
    return evt;
  }

  public recordVisitedBuilding(id: BuildingId): void {
    if (!this.save.visitedBuildings) this.save.visitedBuildings = [];
    if (!this.save.visitedBuildings.includes(id)) {
      this.save.visitedBuildings.push(id);
      this.persist();
    }
  }

  public getSelectedTreat(): TreatId {
    const cur = this.save.selectedTreatId ?? 'oat_honey_biscuit';
    if ((this.save.treats[cur] ?? 0) > 0) return cur;
    for (const rec of TREAT_RECIPES) {
      if ((this.save.treats[rec.id] ?? 0) > 0) {
        this.save.selectedTreatId = rec.id;
        return rec.id;
      }
    }
    return cur;
  }

  public setSelectedTreat(id: TreatId): void {
    this.save.selectedTreatId = id;
    this.persist();
  }

  public claimDailyPerk(perkId: string): boolean {
    if (this.save.dailyClaimed[perkId]) return false;
    this.save.dailyClaimed[perkId] = true;
    const rankBonus = getTownRank(this.save.renown).current.rank >= 4 ? 2 : 0;
    if (perkId === 'cottage_tea') {
      this.save.warmth += 10 + rankBonus;
      restorePep(this.save, 45);
      this.save.drowsyMorning = false;
    } else if (perkId === 'bakery_pastry') {
      this.save.treats.warm_bakery_pretzel = (this.save.treats.warm_bakery_pretzel ?? 0) + 1;
      this.save.warmth += 6 + rankBonus;
    } else if (perkId === 'windmill_oats') {
      this.save.ingredients.golden_oats = (this.save.ingredients.golden_oats ?? 0) + 2;
      this.save.warmth += 4 + rankBonus;
    } else if (perkId === 'watermill_sprats') {
      this.save.ingredients.creek_minnows = (this.save.ingredients.creek_minnows ?? 0) + 2;
      this.save.warmth += 4 + rankBonus;
    } else if (perkId === 'boathouse_net') {
      this.save.ingredients.creek_minnows = (this.save.ingredients.creek_minnows ?? 0) + 3;
      this.save.warmth += 5 + rankBonus;
    }
    this.persist();
    return true;
  }

  public claimVillagerDailyGift(villagerId: string): { ok: boolean; label: string; warmth: number } {
    const key = `vil_gift_${villagerId}`;
    const vil = this.save.villagers[villagerId];
    if (!vil || !vil.matchedDogId || this.save.dailyClaimed[key]) {
      return { ok: false, label: '', warmth: 0 };
    }
    this.save.dailyClaimed[key] = true;
    let label = '';
    let warmth = 0;
    if (villagerId === 'maren') {
      this.save.treats.warm_bakery_pretzel = (this.save.treats.warm_bakery_pretzel ?? 0) + 1;
      warmth = 6;
      label = '🥨 Maren gifted a Fresh Bakery Pretzel! (+6 ✨)';
    } else if (villagerId === 'sal') {
      this.save.ingredients.creek_minnows = (this.save.ingredients.creek_minnows ?? 0) + 2;
      warmth = 6;
      label = '🐟 Old Sal shared 2× Creek Sprats! (+6 ✨)';
    } else if (villagerId === 'jun') {
      warmth = 12;
      label = '🎨 Jun shared a pack portrait sketch! (+12 ✨)';
    } else {
      warmth = 12;
      label = '🪵 Toby carved a pinewood fetch toy! (+12 ✨)';
    }
    this.save.warmth += warmth;
    this.persist();
    return { ok: true, label, warmth };
  }

  public claimDailyTreasure(
    treasureId: string,
    roll: 'acorn' | 'ingredient' | 'pinecone',
    ingredientId?: IngredientId,
    bonusWarmth = 0
  ): { ok: boolean; warmth: number; label: string } {
    if (!this.save.claimedTreasuresToday) this.save.claimedTreasuresToday = [];
    if (this.save.claimedTreasuresToday.includes(treasureId)) return { ok: false, warmth: 0, label: '' };
    this.save.claimedTreasuresToday.push(treasureId);
    let warmth = bonusWarmth;
    let label = '';
    if (roll === 'acorn') {
      warmth += 15 + (hasSkillPerk(this.save, 'golden_spade') ? 10 : 0);
      label = `🌰 Golden Acorn! (+${warmth} ✨)`;
    } else if (roll === 'pinecone') {
      warmth += 10 + (hasSkillPerk(this.save, 'golden_spade') ? 8 : 0);
      label = `🌲 Squeaky Pinecone! Pack zoomies! (+${warmth} ✨)`;
    } else {
      const ing = ingredientId ?? 'honey_clover';
      this.save.ingredients[ing] = (this.save.ingredients[ing] ?? 0) + 2;
      warmth += 8 + (hasSkillPerk(this.save, 'golden_spade') ? 6 : 0);
      label = `🎁 Buried Stash! +2 Ingredients (+${warmth} ✨)`;
    }
    // Lucky chance to unearth a Mossy Geode or Corked River Bottle!
    const containerChance = 0.32 * this.save.dailyLuck * (hasSkillPerk(this.save, 'treasure_nose') ? 1.35 : 1);
    if (seededRand01(this.save.totalDaysPlayed * 29 + this.save.claimedTreasuresToday.length * 17) < containerChance) {
      const cid: MysteryContainerId = treasureId.includes('creek') || treasureId.includes('lake') ? 'corked_bottle' : 'mossy_geode';
      this.save.mysteryContainers[cid] = (this.save.mysteryContainers[cid] ?? 0) + 1;
      label += cid === 'mossy_geode' ? ' + 🪨 Mossy Geode!' : ' + 🍾 Corked Bottle!';
    }
    spendPep(this.save, 4);
    awardSkillXp(this.save, 'tracking', 20);
    this.save.warmth += warmth;
    this.persist();
    return { ok: true, warmth, label };
  }

  public recordFetchCatch(
    dogId: string,
    baseWarmth = 3,
    streak = 1,
    warmthMultiplier = 1
  ): { warmth: number; heartBoosted: boolean } {
    this.save.fetchCount = (this.save.fetchCount ?? 0) + 1;
    if (streak > (this.save.bestFetchStreak ?? 0)) {
      this.save.bestFetchStreak = streak;
    }
    const rankMult = getTownRank(this.save.renown).current.rank >= 3 ? 1.2 : 1.0;
    const hwMult = this.hasTalentInPack('heartwarmer') ? 1.25 : 1.0;
    const relayMult = hasSkillPerk(this.save, 'relay_ace') && streak >= 2 ? 1.4 : 1.0;
    const bondMult = hasSkillPerk(this.save, 'sanctuary_bond') ? 1.3 : 1.0;
    const toyTier = this.save.gearTiers.fetch_toy ?? 0;
    const toyBonus = toyTier * 2;
    const toyRelayMult = toyTier >= 4 ? 1.8 : toyTier >= 2 && streak >= 2 ? 1.3 : 1.0;
    const totalWarmth = Math.max(
      3,
      Math.round((baseWarmth + toyBonus) * rankMult * hwMult * relayMult * bondMult * toyRelayMult * warmthMultiplier)
    );
    this.save.warmth += totalWarmth;
    if (hasSkillPerk(this.save, 'endless_stamina')) restorePep(this.save, 10);
    awardSkillXp(this.save, 'play', 12 + Math.min(18, streak * 3));
    let heartBoosted = false;
    const d = this.save.dogs[dogId];
    if (d && d.rescued && !this.save.dailyClaimed[`fetch_heart_${dogId}`]) {
      this.save.dailyClaimed[`fetch_heart_${dogId}`] = true;
      d.hearts = Math.min(5, d.hearts + 1);
      heartBoosted = true;
    }
    this.persist();
    return { warmth: totalWarmth, heartBoosted };
  }

  public consumePackTreat(
    treatId: TreatId,
    dogId: string,
    warmthMultiplier = 1
  ): { ok: boolean; favorite: boolean; warmth: number; heartBoosted: boolean; dogName: string } {
    const st = this.save.dogs[dogId];
    const def = DOG_DEFS.find((d) => d.id === dogId);
    if (!st || !def || !st.rescued || (this.save.treats[treatId] ?? 0) <= 0) {
      return { ok: false, favorite: false, warmth: 0, heartBoosted: false, dogName: '' };
    }
    this.save.treats[treatId] -= 1;
    const rec = TREAT_RECIPES.find((r) => r.id === treatId);
    const pepGain =
      treatId === 'starlight_biscuit'
        ? this.save.maxPep
        : Math.round((rec?.pepRestore ?? 24) * (hasSkillPerk(this.save, 'trail_chef') ? 1.4 : 1.0));
    restorePep(this.save, pepGain, treatId === 'starlight_biscuit');
    const favorite = def.favoriteTreat === treatId || treatId === 'warm_bakery_pretzel' || treatId === 'starlight_biscuit';
    const baseW = favorite ? 14 : 8;
    const bondMult = hasSkillPerk(this.save, 'sanctuary_bond') ? 1.3 : 1.0;
    const warmth = Math.round(baseW * bondMult * warmthMultiplier);
    this.save.warmth += warmth;
    awardSkillXp(this.save, 'rescue', 10);
    let heartBoosted = false;
    const key = `treat_heart_${dogId}`;
    if (!this.save.dailyClaimed[key]) {
      this.save.dailyClaimed[key] = true;
      st.hearts = Math.min(5, st.hearts + 1);
      heartBoosted = true;
    }
    this.persist();
    return { ok: true, favorite, warmth, heartBoosted, dogName: st.name };
  }

  public discoverSignpost(id: string): boolean {
    if (this.save.discoveredSignposts.includes(id)) return false;
    this.save.discoveredSignposts.push(id);
    this.save.warmth += 8;
    this.persist();
    return true;
  }

  /**
   * Returns whether the environmental puzzle gating a stray mutt has been solved!
   */
  public isDogPuzzleSolved(dogId: string): boolean {
    const p = this.save.puzzles;
    switch (dogId) {
      case 'biscuit':
        return p.bakerySpiceProgress >= 3;
      case 'maple':
        return p.windmillFixed;
      case 'clover':
        return p.ducksHerded >= 4;
      case 'puddles':
        return p.sluiceBalanced;
      case 'pippin':
        return p.ridgeTunnelDug;
      case 'mochi':
        return p.lakeLanternProgress >= 4;
      case 'barnaby':
        return p.runeProgress >= 4;
      default:
        return true;
    }
  }

  public getPuzzleProgressLabel(dogId: string): string {
    const p = this.save.puzzles;
    switch (dogId) {
      case 'biscuit':
        return `Spice Order ${p.bakerySpiceProgress}/3`;
      case 'maple':
        return p.windmillFixed ? 'Windmill Fixed' : p.windmillPinFound ? 'Align Windmill Gears' : 'Dig Brass Pin';
      case 'clover':
        return `Orchard Ducks ${p.ducksHerded}/4`;
      case 'puddles':
        return p.sluiceBalanced ? 'Stones Raised' : p.sluiceIntakePulled ? 'Balance Mill Sluice' : 'Pull Creek Intake';
      case 'pippin':
        return p.ridgeTunnelDug ? 'Burrow Open' : 'Slab + Root Burrow';
      case 'mochi':
        return `Star Lanterns ${p.lakeLanternProgress}/4`;
      case 'barnaby':
        return `Singing Stones ${p.runeProgress}/4`;
      default:
        return '';
    }
  }

  /**
   * Puzzle 1 (Biscuit): Maren's Scent-Order Garden Spice Maze (0: Oats -> 1: Apple -> 2: Honey)!
   */
  public activateBakerySpice(idx: number): 'correct' | 'complete' | 'reset' {
    const p = this.save.puzzles;
    if (p.bakerySpiceProgress >= 3) return 'complete';
    if (idx === p.bakerySpiceProgress) {
      p.bakerySpiceProgress += 1;
      p.bakeryCrumbsFound = Array.from({ length: p.bakerySpiceProgress }, (_, i) => i);
      this.save.warmth += 5;
      if (p.bakerySpiceProgress >= 3) {
        this.save.renown += 15;
        this.syncProgressUnlocks(true);
        this.persist();
        return 'complete';
      }
      this.persist();
      return 'correct';
    }
    p.bakerySpiceProgress = 0;
    p.bakeryCrumbsFound = [];
    this.persist();
    return 'reset';
  }

  public collectBakeryCrumb(idx: number): boolean {
    return this.activateBakerySpice(idx) !== 'reset';
  }

  public findWindmillPin(): boolean {
    if (this.save.puzzles.windmillPinFound) return false;
    this.save.puzzles.windmillPinFound = true;
    this.save.warmth += 10;
    this.persist();
    return true;
  }

  public fixWindmill(): boolean {
    if (!this.save.puzzles.windmillPinFound || this.save.puzzles.windmillFixed) return false;
    this.save.puzzles.windmillFixed = true;
    this.save.renown += 15;
    this.save.warmth += 15;
    this.syncProgressUnlocks(true);
    this.persist();
    return true;
  }

  public incrementDucksHerded(): number {
    this.save.puzzles.ducksHerded = Math.min(4, this.save.puzzles.ducksHerded + 1);
    this.save.warmth += 6;
    if (this.save.puzzles.ducksHerded >= 4) {
      this.save.renown += 15;
      this.syncProgressUnlocks(true);
    }
    this.persist();
    return this.save.puzzles.ducksHerded;
  }

  public pullSluiceIntake(): boolean {
    if (this.save.puzzles.sluiceIntakePulled) return false;
    this.save.puzzles.sluiceIntakePulled = true;
    if (!this.save.puzzles.sluiceLeversPulled.includes(0)) {
      this.save.puzzles.sluiceLeversPulled.push(0);
    }
    this.save.warmth += 8;
    this.persist();
    return true;
  }

  public completeSluiceBalance(): boolean {
    if (this.save.puzzles.sluiceBalanced) return false;
    this.save.puzzles.sluiceIntakePulled = true;
    this.save.puzzles.sluiceBalanced = true;
    this.save.puzzles.sluiceLeversPulled = [0, 1];
    this.save.renown += 18;
    this.save.warmth += 16;
    this.syncProgressUnlocks(true);
    this.persist();
    return true;
  }

  public pullSluiceLever(idx: number): boolean {
    if (idx === 0) return this.pullSluiceIntake();
    return this.completeSluiceBalance();
  }

  public digRidgeTunnel(): boolean {
    if (this.save.puzzles.ridgeTunnelDug) return false;
    this.save.puzzles.ridgeTunnelDug = true;
    this.save.renown += 15;
    this.save.warmth += 12;
    this.syncProgressUnlocks(true);
    this.persist();
    return true;
  }

  /**
   * Puzzle 6 (Mochi): Starlight Boathouse Constellation Star-Order (0 -> 1 -> 2 -> 3)!
   */
  public activateLakeLantern(idx: number): 'correct' | 'complete' | 'reset' {
    const p = this.save.puzzles;
    if (p.lakeLanternProgress >= 4) return 'complete';
    if (idx === p.lakeLanternProgress) {
      p.lakeLanternProgress += 1;
      p.lakeLanternsLit = Array.from({ length: p.lakeLanternProgress }, (_, i) => i);
      this.save.warmth += 6;
      if (p.lakeLanternProgress >= 4) {
        this.save.renown += 20;
        this.syncProgressUnlocks(true);
        this.persist();
        return 'complete';
      }
      this.persist();
      return 'correct';
    }
    p.lakeLanternProgress = 0;
    p.lakeLanternsLit = [];
    this.persist();
    return 'reset';
  }

  public lightLakeLantern(idx: number): boolean {
    return this.activateLakeLantern(idx) !== 'reset';
  }

  public chimeRuneStone(stoneIndex: number): 'correct' | 'complete' | 'reset' {
    if (this.save.puzzles.runeProgress >= 4) return 'complete';
    if (stoneIndex === this.save.puzzles.runeProgress) {
      this.save.puzzles.runeProgress += 1;
      if (this.save.puzzles.runeProgress >= 4) {
        this.save.renown += 25;
        this.save.warmth += 20;
        this.syncProgressUnlocks(true);
        this.persist();
        return 'complete';
      }
      this.persist();
      return 'correct';
    }
    this.save.puzzles.runeProgress = 0;
    this.persist();
    return 'reset';
  }

  public getRescuedDogs(): DogDef[] {
    return DOG_DEFS.filter((d) => this.save.dogs[d.id]?.rescued);
  }

  public getWalkingPack(): DogDef[] {
    return DOG_DEFS.filter((d) => this.save.dogs[d.id]?.rescued && this.save.dogs[d.id]?.inWalkingPack);
  }

  public hasTalentInPack(talent: string): DogDef | undefined {
    return this.getWalkingPack().find((d) => d.talent === talent);
  }

  public toggleWalkingPack(dogId: string): { ok: boolean; msg: string } {
    const st = this.save.dogs[dogId];
    if (!st || !st.rescued) return { ok: false, msg: 'Not rescued yet' };

    const pack = this.getWalkingPack();
    if (st.inWalkingPack) {
      if (pack.length <= 1) return { ok: false, msg: 'Keep at least 1 dog' };
      st.inWalkingPack = false;
      this.persist();
      return { ok: true, msg: `${st.name} resting at home` };
    }

    const maxPack = hasSkillPerk(this.save, 'pack_captain') ? 5 : 4;
    if (pack.length >= maxPack) {
      return { ok: false, msg: `Max ${maxPack} walking dogs` };
    }
    st.inWalkingPack = true;
    this.persist();
    return { ok: true, msg: `${st.name} joined walk` };
  }

  public petDog(dogId: string, warmthMultiplier = 1): { boosted: boolean; name: string; warmth: number } {
    const st = this.save.dogs[dogId];
    if (!st || !st.rescued) return { boosted: false, name: '', warmth: 0 };
    let boosted = false;
    let warmth = 0;
    if (!st.pettedToday) {
      st.pettedToday = true;
      st.hearts = Math.min(5, st.hearts + 1);
      const rankMult = getTownRank(this.save.renown).current.rank >= 3 ? 1.2 : 1.0;
      const hwMult = this.hasTalentInPack('heartwarmer') ? 1.25 : 1.0;
      const perkMult =
        (hasSkillPerk(this.save, 'pack_harmony_pro') ? 1.3 : 1.0) *
        (hasSkillPerk(this.save, 'sanctuary_bond') ? 1.3 : 1.0);
      warmth = Math.round(6 * rankMult * hwMult * perkMult * warmthMultiplier);
      this.save.warmth += warmth;
      awardSkillXp(this.save, 'rescue', 14);
      boosted = true;
    }
    this.persist();
    return { boosted, name: st.name, warmth };
  }

  public renameDog(dogId: string, newName: string): void {
    const clean = newName.trim().slice(0, 18);
    if (!clean || !this.save.dogs[dogId]) return;
    this.save.dogs[dogId].name = clean;
    this.persist();
  }

  public setDogCosmetic(dogId: string, cosmetic: DogCosmetic): void {
    if (!this.save.dogs[dogId]) return;
    this.save.dogs[dogId].cosmetic = cosmetic;
    this.persist();
  }

  public addIngredient(id: IngredientId, count = 1): number {
    this.save.totalForages = (this.save.totalForages ?? 0) + 1;
    const seed = this.save.totalDaysPlayed * 19 + this.save.totalForages * 37 + this.save.warmth;
    const satchelTier = this.save.gearTiers.satchel ?? 0;
    const satchelChances = [0, 0.15, 0.3, 0.5, 1.0];
    const satchelBonus = seededRand01(seed) < (satchelChances[satchelTier] ?? 0) ? count : 0;
    const meadowBonus =
      hasSkillPerk(this.save, 'bountiful_meadow') && seededRand01(seed + 13) < 0.5 ? count : 0;
    const totalAdded = count + Math.max(satchelBonus, meadowBonus);
    this.save.ingredients[id] = (this.save.ingredients[id] ?? 0) + totalAdded;
    awardSkillXp(this.save, 'foraging', 8 * count);
    this.persist();
    return totalAdded;
  }

  public canBake(recipeId: TreatId): boolean {
    const rec = TREAT_RECIPES.find((r) => r.id === recipeId);
    if (!rec) return false;
    for (const [ing, qty] of Object.entries(rec.ingredients)) {
      if ((this.save.ingredients[ing as IngredientId] ?? 0) < (qty ?? 0)) return false;
    }
    return true;
  }

  public bakeTreat(recipeId: TreatId, batchYield = 2): boolean {
    const rec = TREAT_RECIPES.find((r) => r.id === recipeId);
    if (!rec || !this.canBake(recipeId)) return false;
    for (const [ing, qty] of Object.entries(rec.ingredients)) {
      this.save.ingredients[ing as IngredientId] -= qty ?? 0;
    }
    const totalYield = batchYield + (hasSkillPerk(this.save, 'artisan_baker') ? 1 : 0);
    this.save.treats[recipeId] = (this.save.treats[recipeId] ?? 0) + totalYield;
    this.save.bakedCount = (this.save.bakedCount ?? 0) + 1;
    this.save.warmth += batchYield >= 3 ? 8 : 5;
    awardSkillXp(this.save, 'foraging', 18);
    this.syncProgressUnlocks(true);
    this.persist();
    return true;
  }

  public giveStrayTreat(
    dogId: string,
    treatId: TreatId
  ): { favorite: boolean; delta: number; completed: boolean; needsHeartWarmerHold: boolean } {
    const def = DOG_DEFS.find((d) => d.id === dogId);
    const st = this.save.dogs[dogId];
    if (!def || !st || (this.save.treats[treatId] ?? 0) <= 0) {
      return { favorite: false, delta: 0, completed: false, needsHeartWarmerHold: false };
    }
    this.save.treats[treatId] -= 1;
    const favorite = def.favoriteTreat === treatId || treatId === 'warm_bakery_pretzel';
    const rawDelta = favorite ? 55 : 35;
    const cap = def.needsHeartWarmer && !st.packGreeted ? 90 : 100;
    const prev = st.trustProgress;
    st.treatGiven = true;
    st.trustProgress = Math.min(cap, st.trustProgress + rawDelta);
    const needsHeartWarmerHold = Boolean(def.needsHeartWarmer && !st.packGreeted && prev + rawDelta >= 90);
    this.persist();
    return {
      favorite,
      delta: Math.max(0, st.trustProgress - prev),
      completed: st.trustProgress >= 100 && st.brushedClean && (!def.needsHeartWarmer || st.packGreeted),
      needsHeartWarmerHold
    };
  }

  public completeStrayBrush(dogId: string): void {
    const def = DOG_DEFS.find((d) => d.id === dogId);
    const st = this.save.dogs[dogId];
    if (!st || st.brushedClean) return;
    st.brushedClean = true;
    const cap = def?.needsHeartWarmer && !st.packGreeted ? 90 : 100;
    const brushBonus = (this.save.gearTiers.brush ?? 0) * 5;
    const perkMult = hasSkillPerk(this.save, 'gentle_hands') ? 1.25 : 1.0;
    st.trustProgress = Math.min(cap, st.trustProgress + Math.round((35 + brushBonus) * perkMult));
    awardSkillXp(this.save, 'rescue', 26);
    this.persist();
  }

  public doPackGreeting(dogId: string): boolean {
    const st = this.save.dogs[dogId];
    if (!st || st.packGreeted) return false;
    st.packGreeted = true;
    const gain = hasSkillPerk(this.save, 'gentle_hands') ? 50 : 40;
    st.trustProgress = Math.min(100, st.trustProgress + gain);
    awardSkillXp(this.save, 'rescue', 18);
    this.persist();
    return true;
  }

  public finalizeRescue(dogId: string, customName?: string, cosmetic?: DogCosmetic): string[] {
    const st = this.save.dogs[dogId];
    if (!st || st.rescued) return [];
    st.rescued = true;
    st.hearts = 2;
    st.trustProgress = 100;
    if (customName && customName.trim()) st.name = customName.trim().slice(0, 18);
    if (cosmetic) st.cosmetic = cosmetic;
    const pack = this.getWalkingPack();
    const maxPack = hasSkillPerk(this.save, 'pack_captain') ? 5 : 4;
    st.inWalkingPack = pack.length < maxPack;
    this.save.renown += 30;
    this.save.warmth += hasSkillPerk(this.save, 'sanctuary_bond') ? 29 : 22;
    awardSkillXp(this.save, 'rescue', 65);
    const announcements = this.syncProgressUnlocks(true);
    this.persist();
    return announcements;
  }

  public findRelic(relicId: string): boolean {
    if (this.save.foundRelics.includes(relicId)) return false;
    this.save.foundRelics.push(relicId);
    this.save.warmth += 12;
    this.persist();
    return true;
  }

  public donatePendingRelics(): { count: number; renownGained: number; announcements: string[] } {
    const pending = this.save.foundRelics.filter((id) => !this.save.donatedRelics.includes(id));
    let renownGained = 0;
    const bonusMult = hasSkillPerk(this.save, 'curator_friend') ? 1.2 : 1.0;
    for (const id of pending) {
      this.save.donatedRelics.push(id);
      const r = RELIC_DEFS.find((x) => x.id === id);
      renownGained += Math.round((r?.renown ?? 20) * bonusMult);
    }
    if (pending.length > 0) {
      this.save.renown += renownGained;
      this.save.warmth += pending.length * 15;
      awardSkillXp(this.save, 'community', pending.length * 24);
    }
    const artRes = donateAppraisedArtifacts(this.save);
    const totalCount = pending.length + artRes.count;
    const totalRenown = renownGained + artRes.renownGained;
    if (totalCount === 0) return { count: 0, renownGained: 0, announcements: [] };
    const milestones = checkMuseumMilestones(this.save);
    const announcements = [...artRes.milestonesUnlocked, ...milestones, ...this.syncProgressUnlocks(true)];
    this.persist();
    return { count: totalCount, renownGained: totalRenown, announcements };
  }

  public matchDogWithVillager(dogId: string, villagerId: string): { ok: boolean; announcements: string[] } {
    const dog = this.save.dogs[dogId];
    const vil = this.save.villagers[villagerId];
    const vDef = VILLAGER_DEFS.find((v) => v.id === villagerId);
    if (!dog || !dog.rescued || !vil || !vDef || vil.matchedDogId || vDef.intendedDogId !== dogId) {
      return { ok: false, announcements: [] };
    }
    dog.matchedVillagerId = villagerId;
    dog.inWalkingPack = false;
    // Always keep at least one dog (Bramble) in your walking pack
    if (this.getWalkingPack().length === 0 && this.save.dogs.bramble) {
      this.save.dogs.bramble.inWalkingPack = true;
    }
    vil.matchedDogId = dogId;
    vil.friendshipPts = Math.min(1000, vil.friendshipPts + 200);
    vil.hearts = Math.min(10, Math.floor(vil.friendshipPts / 100));
    this.save.renown += 35;
    this.save.warmth += 28;
    if (villagerId === 'maren') this.save.treats.warm_bakery_pretzel += 2;
    else if (villagerId === 'sal') this.save.ingredients.creek_minnows += 3;
    else if (villagerId === 'jun') this.save.warmth += 20;
    else if (villagerId === 'toby') this.save.treats.pumpkin_peanut_heart += 2;
    awardSkillXp(this.save, 'community', 55);
    const announcements = this.syncProgressUnlocks(true);
    this.persist();
    return { ok: true, announcements };
  }

  public placeYardProp(propId: string): { ok: boolean; announcements: string[] } {
    const prop = YARD_PROPS.find((p) => p.id === propId);
    if (!prop || this.save.placedYardProps.includes(propId)) return { ok: false, announcements: [] };
    const cost = hasSkillPerk(this.save, 'civic_benefactor') ? Math.round(prop.costWarmth * 0.75) : prop.costWarmth;
    if (this.save.warmth < cost) return { ok: false, announcements: [] };
    this.save.warmth -= cost;
    this.save.placedYardProps.push(propId);
    this.save.renown += 15;
    awardSkillXp(this.save, 'community', 20);
    const announcements = this.syncProgressUnlocks(true);
    this.persist();
    return { ok: true, announcements };
  }

  public recordBonfireGathering(): string[] {
    this.save.bonfireHeldCount += 1;
    this.save.timeMinutes = 1185;
    if (this.save.dailyClaimed.bonfire) {
      this.persist();
      return ['🔥 Warm sparks crackle across Cloverbrook Square! (Daily bonfire bonus already claimed today.)'];
    }
    this.save.dailyClaimed.bonfire = true;
    this.save.renown += 30;
    this.save.warmth += 25;
    for (const d of Object.values(this.save.dogs)) {
      if (d.rescued) d.hearts = Math.min(5, d.hearts + 1);
    }
    for (const v of Object.values(this.save.villagers)) {
      v.friendshipPts = Math.min(1000, v.friendshipPts + 100);
      v.hearts = Math.min(10, Math.floor(v.friendshipPts / 100));
    }
    awardSkillXp(this.save, 'community', 40);
    const announcements = this.syncProgressUnlocks(true);
    this.persist();
    return announcements;
  }

  public claimRequest(reqId: string): { ok: boolean; title: string; announcements: string[] } {
    const req = TOWN_REQUESTS.find((r) => r.id === reqId);
    if (!req || this.save.completedRequests.includes(req.id) || !req.check(this.save)) {
      return { ok: false, title: '', announcements: [] };
    }
    this.save.completedRequests.push(req.id);
    this.save.renown += req.renown;
    this.save.warmth += hasSkillPerk(this.save, 'town_hero') ? 38 : 25;
    awardSkillXp(this.save, 'community', 30);
    const announcements = this.syncProgressUnlocks(true);
    this.persist();
    return { ok: true, title: req.title, announcements };
  }

  public claimCompletedRequests(): { newlyCompleted: string[]; announcements: string[] } {
    const newlyCompleted: string[] = [];
    for (const req of TOWN_REQUESTS) {
      if (!this.save.completedRequests.includes(req.id) && req.check(this.save)) {
        this.save.completedRequests.push(req.id);
        this.save.renown += req.renown;
        this.save.warmth += hasSkillPerk(this.save, 'town_hero') ? 38 : 25;
        newlyCompleted.push(req.title);
      }
    }
    const announcements = this.syncProgressUnlocks(true);
    if (newlyCompleted.length > 0 || announcements.length > 0) this.persist();
    return { newlyCompleted, announcements };
  }

  // ── PHASE 1-4 LIFE-SIM STATE METHODS ───────────────────────────────────────

  public restorePackPep(amount: number): number {
    const gained = restorePep(this.save, amount);
    if (gained > 0) this.persist();
    return gained;
  }

  public clearYardDebris(col: number, row: number) {
    const talents = this.getWalkingPack().map((d) => d.talent as DogTalent);
    const res = clearYardDebrisOnTile(this.save, col, row, talents);
    if (res.ok) this.persist();
    return res;
  }

  public paintYardGround(col: number, row: number, style: YardGroundStyle) {
    const res = setYardTileGround(this.save, col, row, style);
    if (res.ok) this.persist();
    return res;
  }

  public craftYardBlueprint(itemId: ProcessingStationId | YardDecorId) {
    const res = craftYardItemToInventory(this.save, itemId);
    if (res.ok) this.persist();
    return res;
  }

  public placeYardObject(col: number, row: number, itemId: string) {
    const res = placeYardObjectOnTile(this.save, col, row, itemId);
    if (res.ok) this.persist();
    return res;
  }

  public removeYardObject(col: number, row: number) {
    const res = removeYardObjectFromTile(this.save, col, row);
    if (res.ok) this.persist();
    return res;
  }

  public moveYardObjectTile(fromCol: number, fromRow: number, toCol: number, toRow: number) {
    const res = moveYardObject(this.save, fromCol, fromRow, toCol, toRow);
    if (res.ok) this.persist();
    return res;
  }

  public startYardMachine(col: number, row: number, recipeId: string) {
    const res = startStationProcessing(this.save, col, row, recipeId);
    if (res.ok) this.persist();
    return res;
  }

  public collectYardMachine(col: number, row: number) {
    const res = collectStationOutput(this.save, col, row);
    if (res.ok) this.persist();
    return res;
  }

  public upgradeGear(gearId: GearId) {
    const res = upgradeGearItem(this.save, gearId);
    if (res.ok) this.persist();
    return res;
  }

  public pickSkillPerk(skillId: SkillId, milestone: 5 | 10, perkId: string) {
    const res = chooseSkillProfession(this.save, skillId, milestone, perkId);
    if (res.ok) this.persist();
    return res;
  }

  public contributeBundle(bundleId: string, reqIdx: number) {
    const res = contributeBundleRequirement(this.save, bundleId, reqIdx);
    if (res.ok) {
      this.syncProgressUnlocks(true);
      this.persist();
    }
    return res;
  }

  public buyoutBundle(bundleId: string) {
    const res = fundBundleWithWarmthGrant(this.save, bundleId);
    if (res.ok) {
      this.syncProgressUnlocks(true);
      this.persist();
    }
    return res;
  }

  public buyConsumable(id: ConsumableId) {
    const res = buyExpeditionConsumable(this.save, id);
    if (res.ok) this.persist();
    return res;
  }

  public runExpeditionStep(
    mode: 'pine_hollows' | 'starlight_endless',
    gladeNum: number,
    consumable?: ConsumableId,
    pathKind: ExpeditionPathKind = 'burrow',
    streakCount = 0
  ) {
    const talents = this.getWalkingPack().map((d) => d.talent as DogTalent);
    const res = exploreExpeditionGlade(this.save, mode, gladeNum, talents, consumable, pathKind, streakCount);
    if (res.ok) this.persist();
    return res;
  }

  public interactYardDecorItem(decorId: string) {
    const res = interactYardDecor(this.save, decorId);
    if (res.ok) this.persist();
    return res;
  }

  public shipItem(kind: 'ingredient' | 'treat', id: string, qty = 1) {
    const res = shipItemForWarmth(this.save, kind, id, qty);
    if (res.ok) this.persist();
    return res;
  }

  public finishCreekCatch(catchDef: CreekCatchDef) {
    const res = rewardCreekCatch(this.save, catchDef);
    this.syncProgressUnlocks(true);
    this.persist();
    return res;
  }

  public crackMysteryContainer(containerId: MysteryContainerId) {
    const res = appraiseMysteryContainer(this.save, containerId);
    if (res.ok) this.persist();
    return res;
  }

  public unlockSecretNote(noteId?: string) {
    const res = discoverSecretNote(this.save, noteId);
    if (res.ok) this.persist();
    return res;
  }

  public claimNoteStash(noteId: string) {
    const res = claimSecretNoteStash(this.save, noteId);
    if (res.ok) this.persist();
    return res;
  }

  public activateSunbeamPool(poolIdx: number) {
    const res = interactSunbeamTidepool(this.save, poolIdx);
    this.syncProgressUnlocks(true);
    this.persist();
    return res;
  }

  public buySunbeamItem(itemId: string) {
    const res = buySunbeamSeaGlassItem(this.save, itemId);
    if (res.ok) {
      this.syncProgressUnlocks(true);
      this.persist();
    }
    return res;
  }

  public recordVillagerDailyChat(villagerId: string): boolean {
    const v = this.save.villagers[villagerId];
    if (!v || v.talkedToday) return false;
    v.talkedToday = true;
    const pts = hasSkillPerk(this.save, 'warm_neighbor') ? 28 : 20;
    v.friendshipPts = Math.min(1000, v.friendshipPts + pts);
    v.hearts = Math.min(10, Math.floor(v.friendshipPts / 100));
    awardSkillXp(this.save, 'community', 10);
    this.persist();
    return true;
  }

  public giftVillager(villagerId: string, itemId: string) {
    const res = giveVillagerGift(this.save, villagerId, itemId);
    if (res.ok) this.persist();
    return res;
  }

  public finishHeartEvent(villagerId: string, milestone: number): string {
    const res = this.finishHeartEventDetailed(villagerId, milestone, false);
    return res.msg;
  }

  public finishHeartEventDetailed(villagerId: string, milestone: number, choiceBonus = false) {
    const res = completeHeartEventDetailed(this.save, villagerId, milestone, choiceBonus);
    if (res.ok) {
      this.syncProgressUnlocks(true);
      this.persist();
    }
    return res;
  }

  public giveCloverCharm(villagerId: string) {
    const res = offerCloverKeepsakeCharm(this.save, villagerId);
    if (res.ok) this.persist();
    return res;
  }

  public giveHearthKey(villagerId: string) {
    const res = offerSanctuaryHearthKey(this.save, villagerId);
    if (res.ok) {
      this.syncProgressUnlocks(true);
      this.persist();
    }
    return res;
  }

  public buyFestivalItem(festivalId: string, idx: number) {
    const res = buyFestivalStallItem(this.save, festivalId, idx);
    if (res.ok) this.persist();
    return res;
  }

  public finishFestivalEvent(festival: FestivalDef, score: number) {
    const res = completeFestivalActivity(this.save, festival, score);
    this.syncProgressUnlocks(true);
    this.persist();
    return res;
  }

  public syncProgressUnlocks(emitMessages: boolean): string[] {
    const messages: string[] = [];
    const { current } = getTownRank(this.save.renown);

    if (current.rank >= 2 && !this.save.bridgeRepaired) {
      this.save.bridgeRepaired = true;
      this.save.worldFlags.bridgeRepaired = true;
      if (emitMessages) messages.push('🌉 Rank 2! Covered Bridge to Pine Ruins repaired!');
    }
    if (this.save.worldFlags.bridgeRepaired && !this.save.bridgeRepaired) {
      this.save.bridgeRepaired = true;
    }
    if (current.rank >= 3 && !this.save.worldFlags.lanternConservatory) {
      this.save.worldFlags.lanternConservatory = true;
    }
    if (current.rank >= 5 && !this.save.worldFlags.sunbeamFerry) {
      this.save.worldFlags.sunbeamFerry = true;
      if (emitMessages) messages.push('⛵ Rank 5! Starlight Boathouse Ferry to Sunbeam Isle unlocked!');
    }
    if (emitMessages && current.rank > this.lastKnownRank) {
      this.pendingRankUp = { rank: current.rank, title: current.title, perk: current.perk };
      if (current.rank >= 3) {
        messages.push(`⭐ Town Rank ${current.rank}: ${current.title} — ${current.perk}`);
      }
    }
    this.lastKnownRank = current.rank;
    return messages;
  }
}
