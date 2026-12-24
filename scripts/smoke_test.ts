import { existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  ALL_MYSTERY_ARTIFACTS,
  CALENDAR_CONFIG,
  CREEK_CATCHES,
  EXPEDITION_CONFIG,
  FESTIVALS,
  GEAR_ITEMS,
  GEAR_TIERS,
  MUSEUM_MILESTONES,
  PROCESSING_STATIONS,
  RESTORATION_BUNDLES,
  SEASON_DATA,
  SEASON_DATA_MAP,
  SECRET_NOTES,
  SKILL_DEFS,
  SUNBEAM_ISLE_CONFIG,
  VILLAGER_SCHEDULES,
  getBirthdayVillager,
  getDisplayName,
  getFestivalForDate,
  getGiftTaste,
  validateDataSchemas
} from '../src/data/dataRegistry';
import { GameStateManager } from '../src/game/gameState';
import {
  ANVIL_CURIO_LORE,
  TOWN_RANKS,
  createInitialSave,
  DOG_DEFS,
  VILLAGER_DEFS
} from '../src/data/gameData';
import { SANCTUARY_COMPANION_NOOK_SPECS } from '../src/engine/interiors';
import { dayStartBus, DayStartEvent } from '../src/game/dayBus';
import {
  CreekSkimmingEngine,
  appraiseMysteryContainer,
  awardSkillXp,
  findTriggerableHeartEvent,
  getNextEligibleHeartEvent,
  getVillagerScheduledWaypoint,
  hasSkillPerk,
  isYardTileReserved,
  pickCreekCatch,
  restorePep
} from '../src/game/lifeSimSystems';
import { ConsumableId, GearId, IngredientId, SkillId, TimePhase, TreatId } from '../src/data/types';

// Minimal in-memory localStorage shim so GameStateManager persists & reloads identically to browser!
const memStorage = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  get length() {
    return memStorage.size;
  },
  clear: () => memStorage.clear(),
  getItem: (k: string) => (memStorage.has(k) ? memStorage.get(k)! : null),
  key: (i: number) => Array.from(memStorage.keys())[i] ?? null,
  removeItem: (k: string) => {
    memStorage.delete(k);
  },
  setItem: (k: string, v: string) => {
    memStorage.set(k, String(v));
  }
};

let passed = 0;
const failures: string[] = [];

function assert(cond: unknown, msg: string): void {
  if (cond) {
    passed++;
  } else {
    failures.push(`FAIL: ${msg}`);
    console.error(`  ✗ ${msg}`);
  }
}

function section(title: string): void {
  console.log(`\n━━ ${title} ━━`);
}

function freshManager(): GameStateManager {
  memStorage.clear();
  return new GameStateManager();
}

// ── 0. SCHEMA & DATA INTEGRITY ───────────────────────────────────────────────
section('0. External JSON Data Schema Integrity');
const schemaCheck = validateDataSchemas();
assert(schemaCheck.ok, `validateDataSchemas() clean (got ${schemaCheck.errors.join('; ')})`);
assert(SEASON_DATA.length === 4 && CALENDAR_CONFIG.daysPerSeason === 28, '4 seasons × 28 days configured');
assert(GEAR_ITEMS.length === 4 && GEAR_TIERS.length === 5, '4 gear items × 5 tiers');
assert(SKILL_DEFS.length === 5 && SKILL_DEFS.every((s) => s.lv5Perks.length === 2 && s.lv10Perks.length === 2), '5 skill trees with Lv5/Lv10 branching perks');
assert(RESTORATION_BUNDLES.length === 4, '4 Dual-Path Restoration Bundles loaded');
assert(FESTIVALS.length === 8, '8 Seasonal Festivals (2 per season) loaded');
assert(SECRET_NOTES.length >= 12 && SECRET_NOTES.length === 20, `Secret Trail Notes loaded (${SECRET_NOTES.length})`);
assert(CREEK_CATCHES.filter((c) => c.legendary).length === 4, '4 Seasonal Legendary Creek Skimming finds loaded');

// ── 1. PHASE 1: CLOCK, 2:00 AM CURFEW, PACK PEP, 4×28-DAY CALENDAR, YARD GRID ─
section('1. Phase 1 — Clock, 2:00 AM Curfew, Pack Pep, Seasons & Yard Grid');
{
  const events: DayStartEvent[] = [];
  const unsub = dayStartBus.subscribe((e) => events.push(e));
  const gm = freshManager();

  assert(gm.save.day === 1 && gm.save.season === 'spring' && gm.save.year === 1, 'Starts Spring Day 1 Year 1');
  assert(gm.save.timeMinutes === 360 && gm.formatClock() === '6:00 AM', 'Starts at 6:00 AM (360m)');
  assert(gm.save.pep === 100 && gm.save.maxPep === 100 && !gm.save.drowsyMorning, 'Starts with full 100 Pack Pep');

  // Advance full day up to 2:00 AM curfew
  const midTick = gm.advanceTime(600); // 4:00 PM
  assert(!midTick.curfewTriggered && gm.save.timeMinutes === 960, 'Mid-day clock advances cleanly without curfew');
  const lateTick = gm.advanceTime(650); // clamped to 1560 (2:00 AM)
  assert(lateTick.curfewTriggered && gm.save.timeMinutes === 1560, '2:00 AM curfew triggers deterministically');

  // Soft 2:00 AM escort rollover — zero fail state, zero lost items/dogs!
  const prevWarmth = gm.save.warmth;
  const prevRescued = gm.getRescuedDogs().length;
  const curfewEvt = gm.startNewDay(true);
  assert(curfewEvt.wasCurfewPassOut === true && events.length === 1, 'OnDayStart bus emitted curfew rollover event');
  assert(gm.save.day === 2 && gm.save.timeMinutes === 360, 'Curfew advances safely to Day 2 6:00 AM');
  assert(gm.save.drowsyMorning === true && gm.save.pep === 65, 'Curfew applies soft 65% drowsy Pep penalty');
  assert(gm.save.warmth === prevWarmth && gm.getRescuedDogs().length === prevRescued, 'Curfew never removes bells or rescued dogs');

  // Verify localStorage save/load round-trip preserves exact state without corruption!
  const reloaded = new GameStateManager();
  assert(
    reloaded.save.day === 2 &&
      reloaded.save.drowsyMorning === true &&
      reloaded.save.pep === 65 &&
      reloaded.save.season === 'spring',
    'Save/Load localStorage round-trip after curfew is 100% intact'
  );

  // Drinking Clover Tea / restoring Pep clears Sleepy Paws!
  restorePep(gm.save, 40);
  assert(!gm.save.drowsyMorning && gm.save.pep === 100, 'Restoring Pep clears drowsyMorning softly');

  // Simulate full 4-season (112-day) year rollover & verify every seasonal transition
  const seenSeasons = new Set<string>([gm.save.season]);
  let seasonChanges = 0;
  for (let i = 0; i < 112; i++) {
    const e = gm.startNewDay(false);
    seenSeasons.add(e.season);
    if (e.seasonChanged) {
      seasonChanges++;
      assert(e.day === 1, `Season transition to ${e.season} resets day to 1`);
      assert(SEASON_DATA_MAP[e.season].seasonalForage.length >= 2, `Season ${e.season} has valid seasonal forage table`);
    }
  }
  assert(seenSeasons.size === 4 && seasonChanges === 4, `All 4 seasons transitioned cleanly (${seasonChanges} transitions)`);
  assert(gm.save.year === 2, `Wrapped cleanly into Year 2 (got Year ${gm.save.year})`);

  // Sanctuary Hollow 12×8 Yard Grid: clear debris, paint ground, craft, place, move, remove, process & collect
  const debrisTile = Object.values(gm.save.yardTiles).find((t) => t.debris !== null);
  assert(Boolean(debrisTile), 'Starter yard includes procedural debris tiles');
  if (debrisTile) {
    const clr = gm.clearYardDebris(debrisTile.col, debrisTile.row);
    assert(clr.ok && gm.save.yardTiles[`${debrisTile.col},${debrisTile.row}`].debris === null, 'Cleared yard debris tile cleanly');
    const paint = gm.paintYardGround(debrisTile.col, debrisTile.row, 'stone_path');
    assert(paint.ok && gm.save.yardTiles[`${debrisTile.col},${debrisTile.row}`].ground === 'stone_path', 'Painted stone_path on cleared tile');

    gm.save.warmth += 200;
    const craftRes = gm.craftYardBlueprint('honey_infuser');
    assert(craftRes.ok && (gm.save.yardInventory.honey_infuser ?? 0) >= 1, 'Crafted Honey & Cider Infuser into yard inventory');
    const placeRes = gm.placeYardObject(debrisTile.col, debrisTile.row, 'honey_infuser');
    assert(placeRes.ok && gm.save.yardTiles[`${debrisTile.col},${debrisTile.row}`].objectId === 'honey_infuser', 'Placed Honey Infuser on yard grid');

    // Move to an adjacent empty non-reserved tile and back
    const emptyTile = Object.values(gm.save.yardTiles).find(
      (t) =>
        t.debris === null &&
        t.objectKind === 'none' &&
        !isYardTileReserved(t.col, t.row) &&
        !(t.col === debrisTile.col && t.row === debrisTile.row)
    );
    assert(Boolean(emptyTile), 'Found second empty yard tile for move test');
    if (emptyTile) {
      const mv = gm.moveYardObjectTile(debrisTile.col, debrisTile.row, emptyTile.col, emptyTile.row);
      assert(mv.ok && gm.save.yardTiles[`${emptyTile.col},${emptyTile.row}`].objectId === 'honey_infuser', 'Moved yard machine cleanly');

      // Start an artisan recipe, advance time until ready, and collect!
      const infuserDef = PROCESSING_STATIONS.find((s) => s.id === 'honey_infuser')!;
      const rec = infuserDef.recipes[0];
      for (const [ingId, qty] of Object.entries(rec.input)) {
        gm.save.ingredients[ingId as IngredientId] = (gm.save.ingredients[ingId as IngredientId] ?? 0) + (qty ?? 0);
      }
      const startJob = gm.startYardMachine(emptyTile.col, emptyTile.row, rec.id);
      assert(startJob.ok, 'Loaded artisan recipe into Honey Infuser');
      const tickDone = gm.advanceTime(rec.durationMinutes + 10);
      assert(tickDone.readyMachines >= 1, 'Advancing game clock completed processing machine timer');
      const colRes = gm.collectYardMachine(emptyTile.col, emptyTile.row);
      assert(colRes.ok && gm.save.treats[rec.outputTreat] >= 1, 'Collected finished artisan treat from machine');

      const rem = gm.removeYardObject(emptyTile.col, emptyTile.row);
      assert(rem.ok && gm.save.yardTiles[`${emptyTile.col},${emptyTile.row}`].objectKind === 'none', 'Removed yard object back to inventory');
    }
  }
  unsub();
}

// ── 2. PHASE 2: GEAR TIERS, SKILL TREES & DUAL-PATH RESTORATION PARITY ──────
section('2. Phase 2 — Gear Tiers, Skill Trees & Dual-Path World Restoration Parity');
{
  const gm = freshManager();
  gm.save.warmth = 5000;
  gm.save.renown = 600;

  // Upgrade all 4 Pack Gear items from Tier 0 → Tier 4
  for (const gear of GEAR_ITEMS) {
    for (let t = 1; t <= 4; t++) {
      const up = gm.upgradeGear(gear.id as GearId);
      assert(up.ok && gm.save.gearTiers[gear.id as GearId] === t, `Upgraded ${gear.id} to Tier ${t}`);
    }
    const maxCap = gm.upgradeGear(gear.id as GearId);
    assert(!maxCap.ok, `${gear.id} cleanly caps at Tier 4 (Starlight)`);
  }

  // Level all 5 Skill Trees to Lv 10 and pick Lv 5 + Lv 10 branching perks
  for (const tree of SKILL_DEFS) {
    const res = awardSkillXp(gm.save, tree.id as SkillId, 6000);
    assert(gm.save.skills[tree.id as SkillId].level === 10 && res.newLevel === 10, `Skill ${tree.id} reached Level 10`);
    const p5 = gm.pickSkillPerk(tree.id as SkillId, 5, tree.lv5Perks[0].id);
    const p10 = gm.pickSkillPerk(tree.id as SkillId, 10, tree.lv10Perks[1].id);
    assert(p5.ok && hasSkillPerk(gm.save, tree.lv5Perks[0].id), `Skill ${tree.id} Lv5 perk active`);
    assert(p10.ok && hasSkillPerk(gm.save, tree.lv10Perks[1].id), `Skill ${tree.id} Lv10 perk active`);
  }

  // CRITICAL INVARIANT: Dual-Path Parity — Community Bundles vs. Civic Warmth Grants set IDENTICAL worldFlags!
  const bundleMgr = freshManager();
  const buyoutMgr = freshManager();

  // Grant bundleMgr exact ingredients/treats + 4 donated keepsakes to fulfill all Community Bundles organically
  for (const ing of Object.keys(bundleMgr.save.ingredients) as IngredientId[]) bundleMgr.save.ingredients[ing] = 20;
  for (const tr of Object.keys(bundleMgr.save.treats) as TreatId[]) bundleMgr.save.treats[tr] = 10;
  bundleMgr.save.donatedRelics = ['brass_whistle', 'river_pebble', 'orchard_bell', 'pine_compass'];

  for (const b of RESTORATION_BUNDLES) {
    b.requirements.forEach((_req, idx) => {
      const c = bundleMgr.contributeBundle(b.id, idx);
      assert(c.ok, `Community Bundle ${b.id} slot ${idx} fulfilled`);
    });
  }

  // Grant buyoutMgr Bells and fund all 4 Civic Warmth Grants without touching bundle ingredients
  buyoutMgr.save.warmth = 5000;
  for (const b of RESTORATION_BUNDLES) {
    const f = buyoutMgr.buyoutBundle(b.id);
    assert(f.ok, `Civic Warmth Grant funded for ${b.id}`);
  }

  assert(
    JSON.stringify(bundleMgr.save.worldFlags) === JSON.stringify(buyoutMgr.save.worldFlags),
    `Dual-Path Parity: Bundles and Warmth Grants produce IDENTICAL worldFlags (${JSON.stringify(bundleMgr.save.worldFlags)})`
  );
  assert(
    bundleMgr.save.worldFlags.bridgeRepaired &&
      bundleMgr.save.worldFlags.lanternConservatory &&
      bundleMgr.save.worldFlags.expandedSignposts &&
      bundleMgr.save.worldFlags.sunbeamFerry &&
      bundleMgr.save.bridgeRepaired &&
      buyoutMgr.save.bridgeRepaired,
    'All 4 permanent world restoration flags unlocked identically on both paths'
  );
}

// ── 3. PHASE 3: EXPEDITIONS, CREEK SKIMMING, MUSEUM, SECRET NOTES, SUNBEAM ──
section('3. Phase 3 — Expeditions, Creek Skimming, Museum, Secret Notes & Sunbeam Isle');
{
  const gm = freshManager();
  gm.save.warmth = 2000;
  // Clear all 35 glades of Whispering Pine Hollows with full Pep refills
  for (let g = 1; g <= EXPEDITION_CONFIG.pineHollows.maxGlades; g++) {
    gm.save.pep = gm.save.maxPep;
    const step = gm.runExpeditionStep('pine_hollows', g);
    assert(step.ok, `Pine Hollows Glade ${g} explored`);
  }
  assert(gm.save.expedition.deepestPineGlade === 35, 'Reached Glade 35 in Whispering Pine Hollows');
  assert(
    [1, 5, 10, 15, 20, 25, 30, 35].every((cp) => gm.save.expedition.unlockedCheckpoints.includes(cp)),
    `All 5-glade lantern checkpoints unlocked (${gm.save.expedition.unlockedCheckpoints.join(',')})`
  );

  // Endless Starlight Trail + Tactical Consumables + Soft 0-Pep Return preserving loot
  for (const cid of ['scent_bomb', 'trail_bell', 'lantern_charm'] as ConsumableId[]) {
    const buy = gm.buyConsumable(cid);
    assert(buy.ok, `Bought expedition consumable ${cid}`);
  }
  gm.save.pep = 100;
  const e1 = gm.runExpeditionStep('starlight_endless', 1, 'scent_bomb');
  const e2 = gm.runExpeditionStep('starlight_endless', 2, 'trail_bell');
  const e3 = gm.runExpeditionStep('starlight_endless', 3, 'lantern_charm');
  assert(e1.ok && e2.ok && e3.ok && gm.save.expedition.bestEndlessGlade >= 3, 'Endless Starlight Trail + all 3 tactical consumables work');

  // Force 0 Pep soft return: loot must STILL be awarded, zero penalty/loss, AND subsequent 0-Pep attempt is blocked!
  gm.save.pep = 1;
  const warmthBefore = gm.save.warmth;
  const sleepyStep = gm.runExpeditionStep('starlight_endless', 4, undefined, 'burrow', 2);
  assert(sleepyStep.ok && sleepyStep.softReturnHome && gm.save.warmth > warmthBefore, '0-Pep expedition triggers soft return home while keeping all loot');
  const blockedZeroPep = gm.runExpeditionStep('starlight_endless', 5);
  assert(!blockedZeroPep.ok && blockedZeroPep.softReturnHome, '0-Pep expedition exploit cleanly blocked until Energy is restored');

  // Creek Skimming 60fps Momentum Engine across ALL 4 AI movement patterns
  const patterns: ('smooth' | 'darting' | 'sinker' | 'floater')[] = ['smooth', 'darting', 'sinker', 'floater'];
  for (const pat of patterns) {
    const cDef = CREEK_CATCHES.find((c) => c.pattern === pat)!;
    const eng = new CreekSkimmingEngine(cDef, 0.08);
    let outcome: 'playing' | 'caught' | 'escaped' = 'playing';
    for (let f = 0; f < 60 * 20 && outcome === 'playing'; f++) {
      // Proportional + velocity-damped controller mimicking a human holding lift when bar is below fishY
      const predictedBarCenter = eng.barY + eng.barHeight * 0.5 + eng.barVel * 0.14;
      const hold = predictedBarCenter < eng.fishY;
      outcome = eng.step(1 / 60, hold);
    }
    assert(outcome === 'caught', `CreekSkimmingEngine '${pat}' pattern catchable with momentum bar (outcome=${outcome})`);
  }
  // Verify all 4 seasonal Legendaries can be caught & logged
  for (const leg of CREEK_CATCHES.filter((c) => c.legendary)) {
    gm.save.season = leg.seasons[0];
    const picked = pickCreekCatch(gm.save, leg.zone, 99);
    assert(Boolean(picked.id), `Creek pick valid in ${leg.seasons[0]}`);
    const fin = gm.finishCreekCatch(leg);
    assert(fin.warmth > 0 && gm.save.caughtLegendaries.includes(leg.id), `Seasonal Legendary '${leg.name}' recorded`);
  }

  // Mystery Geode & Corked Bottle Appraisal + Museum Donations & Milestones
  gm.save.mysteryContainers.mossy_geode = 5;
  gm.save.mysteryContainers.corked_bottle = 5;
  for (let i = 0; i < 4; i++) {
    assert(gm.crackMysteryContainer('mossy_geode').ok, `Appraised mossy_geode #${i + 1}`);
    assert(gm.crackMysteryContainer('corked_bottle').ok, `Appraised corked_bottle #${i + 1}`);
  }
  // Donate 5 valley relics + all mystery artifacts (5 + 8 = 13 >= 12) to verify all 4 museum milestones
  gm.save.foundRelics = ['brass_whistle', 'river_pebble', 'orchard_bell', 'pine_compass', 'starlight_charm'];
  gm.save.appraisedArtifacts = ALL_MYSTERY_ARTIFACTS.map((a) => a.id);
  const don = gm.donatePendingRelics();
  assert(don.count >= ALL_MYSTERY_ARTIFACTS.length && gm.save.claimedMuseumMilestones.length === MUSEUM_MILESTONES.length, 'Museum appraisal, donations & all 4 milestones unlocked');
  assert(gm.save.unlockedCosmetics.includes('star_collar'), '12-item museum milestone unlocked Starlight Collar');

  // Secret Trail Notes auto-reveal tastes + hidden stashes
  const noteWithTaste = SECRET_NOTES.find((n) => n.revealTaste && !gm.save.foundSecretNotes.includes(n.id))!;
  const noteUnlock = gm.unlockSecretNote(noteWithTaste.id);
  assert(noteUnlock.ok && gm.save.foundSecretNotes.includes(noteWithTaste.id), `Discovered Secret Note ${noteWithTaste.id}`);
  if (noteWithTaste.revealTaste) {
    const v = gm.save.villagers[noteWithTaste.revealTaste.villagerId];
    const firstItem = noteWithTaste.revealTaste.items[0];
    assert(Boolean(v.discoveredTastes[firstItem]), `Secret Note automatically logged villager gift taste (${firstItem})`);
  }
  const noteWithStash = SECRET_NOTES.find((n) => Boolean(n.stashRewardWarmth))!;
  if (!gm.save.foundSecretNotes.includes(noteWithStash.id)) gm.unlockSecretNote(noteWithStash.id);
  const stash = gm.claimNoteStash(noteWithStash.id);
  assert(stash.ok && gm.save.claimedNoteStashes.includes(noteWithStash.id), 'Claimed Secret Note hidden stash');

  // Sunbeam Isle Tidepool Puzzle → Pebble, Golden Sea-Glass shop → Sunny & upgrades
  gm.save.worldFlags.sunbeamFerry = true;
  for (let i = 0; i < SUNBEAM_ISLE_CONFIG.tidepoolSequence.length; i++) {
    const pool = gm.activateSunbeamPool(i);
    assert(pool.ok, `Sunbeam Tidepool shell #${i + 1} chimed in order`);
  }
  assert(gm.save.sunbeamIsle.coastalDogsBefriended.includes('pebble'), 'Completing Sunbeam Tidepool Puzzle befriended coastal mutt Pebble');
  gm.save.ingredients.sea_glass = 20;
  for (const item of SUNBEAM_ISLE_CONFIG.seaGlassShop) {
    const b = gm.buySunbeamItem(item.id);
    assert(b.ok, `Purchased Sunbeam Sea-Glass item '${item.id}'`);
  }
  assert(gm.save.sunbeamIsle.coastalDogsBefriended.includes('sunny'), 'Sunbeam Golden Sea-Glass shop befriended Sunny');
}

// ── 4. PHASE 4: SCHEDULES, GIFTS + 8× BIRTHDAY, HEART EVENTS, COMPANION, FESTIVALS
section('4. Phase 4 — Villager Schedules, 8× Birthdays, Heart Events, Companion & Festivals');
{
  const gm = freshManager();
  gm.save.warmth = 3000;

  // Schedules across all 4 villagers × 4 time phases × sunny/rain × festival
  const phases: TimePhase[] = ['morning', 'afternoon', 'golden', 'twilight'];
  for (const vid of Object.keys(VILLAGER_SCHEDULES)) {
    for (const ph of phases) {
      const wpSun = getVillagerScheduledWaypoint(vid, ph, 'sunny', false);
      const wpRain = getVillagerScheduledWaypoint(vid, ph, 'rain', false);
      const wpFest = getVillagerScheduledWaypoint(vid, ph, 'sunny', true);
      assert(
        Number.isFinite(wpSun.x) && Number.isFinite(wpRain.z) && Number.isFinite(wpFest.x),
        `Valid schedule waypoints for ${vid} during ${ph}`
      );
    }
  }

  // Gift Taste Matrix + 8× Birthday Multiplier!
  const marenCfg = VILLAGER_SCHEDULES.maren;
  const marenLoved = marenCfg.tastes.loved[0];
  assert(getGiftTaste('maren', marenLoved) === 'loved', 'Gift taste lookup resolves Maren loved item');

  // Set exact calendar date to Maren's birthday (Spring Day 12)
  gm.save.season = marenCfg.birthday.season;
  gm.save.day = marenCfg.birthday.day;
  assert(getBirthdayVillager(gm.save.season, gm.save.day) === 'maren', 'Calendar detects Maren birthday');
  gm.save.treats[marenLoved as TreatId] = 2;
  gm.save.ingredients[marenLoved as IngredientId] = 2;
  const bdayGift = gm.giftVillager('maren', marenLoved);
  assert(bdayGift.ok && bdayGift.isBirthday && bdayGift.pointsAdded === 640, `Birthday Loved gift applied exact 8× multiplier (+${bdayGift.pointsAdded} pts)`);
  assert(gm.save.villagers.maren.discoveredTastes[marenLoved] === 'loved', 'Giving gift automatically logged taste in Social binder');

  // Heart Events for all 4 villagers (2, 4, 6, 8, 10 hearts) + opt-in daily pacing cap + choice beat + 2♥ taste reveal!
  for (const [vid, cfg] of Object.entries(VILLAGER_SCHEDULES)) {
    gm.save.villagers[vid].friendshipPts = 1000;
    gm.save.villagers[vid].hearts = 10;
    const firstOptIn = getNextEligibleHeartEvent(gm.save, vid);
    assert(firstOptIn?.hearts === 2 && Boolean(firstOptIn.choice?.options.length === 2), `Opt-in 2♥ Heart Event with choice ready for ${vid}`);
    const det = gm.finishHeartEventDetailed(vid, 2, true);
    assert(det.ok && det.warmth > 0 && Boolean(det.revealedTaste), `${vid} 2♥ story granted Warmth & auto-revealed a Loved gift`);
    assert(getNextEligibleHeartEvent(gm.save, vid) === null, `Daily pacing cap prevents back-to-back Heart Event spam for ${vid} on same day`);

    for (const ev of cfg.heartEvents.slice(1)) {
      const found = findTriggerableHeartEvent(gm.save, ev.zone);
      assert(found !== null, `Zone '${ev.zone}' has eligible Heart Event for ${vid} at ${ev.hearts}♥`);
      const doneMsg = gm.finishHeartEvent(vid, ev.hearts);
      assert(doneMsg.length > 0 && gm.save.villagers[vid].seenHeartEvents.includes(ev.hearts), `Completed ${vid} ${ev.hearts}♥ Heart Event`);
    }
  }

  // Verify Shipping Bin, Yard Decor daily perks, Bonfire & Festival Encore caps, and Display Names!
  gm.save.ingredients.summer_sunberry = 3;
  const shipRes = gm.shipItem('ingredient', 'summer_sunberry', 2);
  assert(shipRes.ok && shipRes.warmth === 28 && gm.save.ingredients.summer_sunberry === 1, 'Sanctuary Shipping Bin converts seasonal forage cleanly');
  const hoopRes = gm.interactYardDecorItem('agility_hoop');
  assert(hoopRes.ok && hoopRes.warmth >= 8, 'Placed Agility Hoop grants daily Warmth & Play XP');
  gm.save.pep = 50;
  const bathRes = gm.interactYardDecorItem('stone_birdbath');
  assert(bathRes.ok && bathRes.pep > 0, 'Placed Mossy Birdbath restores Energy daily');
  const b1 = gm.recordBonfireGathering();
  const renownAfterBonfire1 = gm.save.renown;
  gm.recordBonfireGathering();
  assert(b1.length >= 0 && gm.save.renown === renownAfterBonfire1, 'Bonfire daily cap prevents infinite Day 1 Renown farming');
  assert(!getDisplayName('clover_nectar_chew').includes('_') && getDisplayName('clover_nectar_chew') === 'Clover Nectar Chew', 'getDisplayName formats clean Title Case');

  // Sanctuary Companion Cohabitation: Clover Keepsake Charm → Sanctuary Hearth Key → Morning Chore!
  const charm = gm.giveCloverCharm('maren');
  assert(charm.ok && gm.save.villagers.maren.dating, 'Clover Keepsake Charm sets dating = true');
  const key = gm.giveHearthKey('maren');
  assert(key.ok && gm.save.villagers.maren.roommate && gm.save.companionVillagerId === 'maren', 'Sanctuary Hearth Key sets cohabitation & indoor nook');
  // Roll days until morning chore triggers at least once (38% chance/day → 18 days has >99.98% certainty)
  let choreSeen = false;
  for (let d = 0; d < 25; d++) {
    const evt = gm.startNewDay(false);
    if (gm.save.lastMorningChoreNote || evt.morningMessages.some((m) => m.includes('Maren'))) {
      choreSeen = true;
      break;
    }
  }
  assert(choreSeen, 'Sanctuary Companion performed morning chore during OnDayStart()');

  // All 8 Seasonal Festivals: exact calendar matching, stall purchase, activity completion & attendance log
  for (const fest of FESTIVALS) {
    gm.save.season = fest.season;
    gm.save.day = fest.day;
    const matched = getFestivalForDate(fest.season, fest.day);
    assert(matched?.id === fest.id, `Festival '${fest.name}' scheduled on ${fest.season} Day ${fest.day}`);
    const shop = gm.buyFestivalItem(fest.id, 0);
    assert(shop.ok, `Purchased limited-time item at ${fest.name} stall`);
    const act = gm.finishFestivalEvent(fest, 95);
    assert(act.ok && gm.save.attendedFestivals.includes(`Y${gm.save.year}_${fest.id}`), `Completed ${fest.name} activity & logged attendance`);
  }
}

// ── 5. TIER 1: APPRAISAL PITY & isNewArtifact, STARLIGHT EVE TOGGLE & PERSISTENCE
section('5. Tier 1 — Appraisal Pity, isNewArtifact & Starlight Eve Toggle');
{
  const gm = freshManager();
  gm.save.warmth = 500;
  gm.save.mysteryContainers.mossy_geode = 20;

  // Verify GameStateManager.load() sanitizes missing appraisalDryCount to 0 on legacy saves
  const legacyRaw = JSON.parse(JSON.stringify(gm.save));
  delete legacyRaw.appraisalDryCount;
  localStorage.setItem('cloverbrook_pack_save_v2', JSON.stringify(legacyRaw));
  const sanitizedMgr = new GameStateManager();
  assert(sanitizedMgr.save.appraisalDryCount === 0, 'GameStateManager.load() sanitizes appraisalDryCount ?? 0');

  // Verify 3-crack pity guarantee + isNewArtifact/isNote flags
  let maxDryStreak = 0;
  let currentStreak = 0;
  let sawNewArtifact = false;
  for (let i = 0; i < 12; i++) {
    const res = appraiseMysteryContainer(sanitizedMgr.save, 'mossy_geode');
    assert(
      res.ok && typeof res.isNewArtifact === 'boolean' && typeof res.isNote === 'boolean',
      `appraiseMysteryContainer() #${i + 1} returns { ok, msg, entry, isNewArtifact, isNote }`
    );
    if (res.isNewArtifact) sawNewArtifact = true;
    if (res.isNewArtifact || res.isNote) {
      assert(sanitizedMgr.save.appraisalDryCount === 0, 'appraisalDryCount resets to 0 on new artifact or secret note');
      currentStreak = 0;
    } else {
      currentStreak++;
      if (currentStreak > maxDryStreak) maxDryStreak = currentStreak;
      assert(
        sanitizedMgr.save.appraisalDryCount === currentStreak,
        `appraisalDryCount tracks dry streak (${sanitizedMgr.save.appraisalDryCount})`
      );
    }
  }
  assert(sawNewArtifact, 'Appraising geodes yields unseen Museum Artifact with isNewArtifact = true');
  assert(maxDryStreak <= 2, `3-crack pity guarantees new artifact or note within 3 cracks (max dry streak=${maxDryStreak})`);

  // Explicitly force dryCount = 2 and verify the very next crack triggers pity!
  const pitySave = createInitialSave();
  pitySave.warmth = 200;
  pitySave.mysteryContainers.mossy_geode = 2;
  pitySave.appraisalDryCount = 2;
  const pityRes = appraiseMysteryContainer(pitySave, 'mossy_geode');
  assert(
    pityRes.ok && (pityRes.isNewArtifact || pityRes.isNote) && pitySave.appraisalDryCount === 0,
    'appraisalDryCount === 2 forces guaranteed unseen artifact or note on 3rd crack'
  );

  // Verify createInitialSave({ startOnStarlightEve: true })
  const eveSave = createInitialSave({ startOnStarlightEve: true });
  assert(
    eveSave.season === 'winter' &&
      eveSave.day === 24 &&
      eveSave.weather === 'snow' &&
      eveSave.tomorrowWeather === 'snow',
    'createInitialSave({ startOnStarlightEve: true }) sets Winter Day 24 snow weather'
  );

  // Verify resetSave({ startOnStarlightEve: true }) persists Winter Day 24 to localStorage before reload!
  const resetMgr = freshManager();
  resetMgr.resetSave({ startOnStarlightEve: true });
  const reloadedEve = new GameStateManager();
  assert(
    reloadedEve.save.season === 'winter' &&
      reloadedEve.save.day === 24 &&
      reloadedEve.save.weather === 'snow' &&
      reloadedEve.save.tomorrowWeather === 'snow',
    'resetSave({ startOnStarlightEve: true }) persists Winter Day 24 snow save to localStorage'
  );

  // Verify Sanctuary Companion Nooks, Villagers & Dogs spriteIds resolve to real PNGs + normal maps
  const spritesDir = join(process.cwd(), 'public', 'assets', 'sprites');
  for (const spec of SANCTUARY_COMPANION_NOOK_SPECS) {
    assert(
      existsSync(join(spritesDir, `${spec.spriteId}.png`)) &&
        existsSync(join(spritesDir, `${spec.spriteId}_n.png`)),
      `Companion nook sprite '${spec.spriteId}' (.png + _n.png) exists in public/assets/sprites/`
    );
  }
  for (const v of VILLAGER_DEFS) {
    assert(
      existsSync(join(spritesDir, `${v.spriteId}.png`)) &&
        existsSync(join(spritesDir, `${v.spriteId}_n.png`)),
      `Villager sprite '${v.spriteId}' (.png + _n.png) exists in public/assets/sprites/`
    );
  }
  for (const d of DOG_DEFS) {
    assert(
      existsSync(join(spritesDir, `${d.spriteId}.png`)) &&
        existsSync(join(spritesDir, `${d.spriteId}_n.png`)),
      `Dog sprite '${d.spriteId}' (.png + _n.png) exists in public/assets/sprites/`
    );
  }
}

// ── 6. TIER 2: GROUP-LORE INTEGRITY, CURIO NOTES & BACKWARD COMPATIBILITY ──────
section('6. Tier 2 — Group-Lore Integrity, Curio Notes & Backward Compatibility');
{
  // Verify all 7 Anvil artifacts map to ANVIL_CURIO_LORE entries
  const expectedCurios = [
    'Mummified Lizard',
    'Suspiciously Clear Mirror',
    'Industrial-Strength Book Light',
    '8-Year Temporary Paper Blinds',
    'Overnight PDF Signer',
    '15-Human Apple Chart',
    'Vintage Tin Lunchbox'
  ];
  const curioNames = Object.values(ANVIL_CURIO_LORE).map((c) => c.curioName);
  for (const art of ALL_MYSTERY_ARTIFACTS) {
    assert(Boolean(ANVIL_CURIO_LORE[art.id]), `Anvil artifact '${art.id}' has companion curio lore`);
  }
  for (const name of expectedCurios) {
    assert(curioNames.includes(name), `ANVIL_CURIO_LORE includes '${name}'`);
    assert(
      SECRET_NOTES.some((n) => n.title.includes(name) || n.body.includes(name)),
      `SECRET_NOTES includes curio note for '${name}'`
    );
  }

  // Verify Starlight Gift Exchange barks & Suspicion Bridge callbacks
  const starlightFest = FESTIVALS.find((f) => f.id === 'fest_starlight_exchange') as
    | ((typeof FESTIVALS)[number] & { exchangeBarks?: string[] })
    | undefined;
  const festText = `${starlightFest?.desc ?? ''} ${(starlightFest?.exchangeBarks ?? []).join(' ')}`;
  assert(Boolean(starlightFest), 'fest_starlight_exchange present');
  assert(
    festText.includes('Thank you for not poisoning the cookies this year') &&
      festText.includes('fox-in-a-beanie cookie tin') &&
      festText.includes('Nutella star bread'),
    'Starlight Gift Exchange includes festive group-lore barks'
  );

  const toby = VILLAGER_DEFS.find((v) => v.id === 'toby');
  assert(
    Boolean(toby?.postBridgeGreetings?.some((g) => g.includes('Suspicion Bridge'))) &&
      TOWN_RANKS.some((r) => r.perk.includes('Suspicion Bridge')),
    'Suspicion Bridge referenced in post-bridge dialogue and Town Rank perk'
  );

  // Verify unattributed wink note is strictly unattributed
  const winkNote = SECRET_NOTES.find((n) => n.id === 'note_20');
  assert(
    Boolean(winkNote) &&
      winkNote!.body.includes('Consult the pocket vapor, then decide') &&
      !/(Maren|Old Sal|Jun|Toby|Tinker|Hex-Crafter|Squire|Wizard|Strategist)/i.test(winkNote!.body),
    'Unattributed pocket vapor trail note has zero character or archetype attribution'
  );

  // Verify backward compatibility with pre-Tier-2 cloverbrook_pack_save_v2 payload
  const legacySave = createInitialSave();
  legacySave.foundSecretNotes = ['note_01', 'note_05'];
  legacySave.appraisedArtifacts = ['amber_paw_stone'];
  localStorage.setItem('cloverbrook_pack_save_v2', JSON.stringify(legacySave));
  const compatMgr = new GameStateManager();
  assert(
    compatMgr.save.foundSecretNotes.length === 2 && compatMgr.save.appraisedArtifacts[0] === 'amber_paw_stone',
    'Pre-Tier-2 save loads cleanly with preserved note/artifact IDs'
  );
}

console.log(`\n══════════════════════════════════════════════════`);
console.log(`CLOVERBROOK PACK SMOKE TEST SUMMARY: ${passed} passed, ${failures.length} failed`);
console.log(`══════════════════════════════════════════════════`);
if (failures.length > 0) {
  process.exit(1);
}
