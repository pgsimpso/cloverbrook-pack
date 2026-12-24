import {
  BuildingId,
  CosmeticDef,
  DogDef,
  IngredientDef,
  IngredientId,
  RelicDef,
  SaveState,
  SeasonType,
  SignpostDef,
  TownRequestDef,
  TreatRecipe,
  Vec2,
  VillagerDef,
  YardPropDef,
  YardTileState
} from './types';
import {
  CALENDAR_CONFIG,
  JSON_INGREDIENTS,
  JSON_TREATS,
  SEASON_DATA_MAP,
  YARD_GRID_CONFIG
} from './dataRegistry';

export interface BuildingDef {
  id: BuildingId;
  name: string;
  icon: string;
  subtitle: string;
  doorPos: Vec2;
  exitPos: Vec2;
}

export const BUILDING_DEFS: BuildingDef[] = [
  {
    id: 'sanctuary',
    name: 'Sanctuary Home',
    icon: '🏡',
    subtitle: 'Bed, Hearth Kitchen & Pack Scrapbook',
    doorPos: { x: -46, z: -9.1 },
    exitPos: { x: -46, z: -8.3 }
  },
  {
    id: 'bakery',
    name: 'Maren’s Bakery',
    icon: '🥐',
    subtitle: 'Pastry Counter & Maze Spice Chalkboard',
    doorPos: { x: -8, z: -11.1 },
    exitPos: { x: -8, z: -10.3 }
  },
  {
    id: 'bookshop',
    name: 'Jun’s Bookshop',
    icon: '📚',
    subtitle: 'Keepsake Museum & Valley Cipher Library',
    doorPos: { x: 10, z: -11.1 },
    exitPos: { x: 10, z: -10.3 }
  },
  {
    id: 'windmill',
    name: 'Old Windmill',
    icon: '🌬️',
    subtitle: 'Clockwork Gearbox & Meadow Grain Loft',
    doorPos: { x: -24, z: 65.2 },
    exitPos: { x: -24, z: 66.0 }
  },
  {
    id: 'watermill',
    name: 'Willow Creek Mill',
    icon: '💧',
    subtitle: 'Hydraulic Sluice Console & Tackle Room',
    doorPos: { x: 50.8, z: -8.6 },
    exitPos: { x: 50.8, z: -7.7 }
  },
  {
    id: 'boathouse',
    name: 'Starlight Boathouse',
    icon: '🛶',
    subtitle: 'Starlight Constellation Chart & Drying Nets',
    doorPos: { x: 86, z: 65.1 },
    exitPos: { x: 86, z: 65.9 }
  }
];

export const SEASON_ORDER: SeasonType[] = ['spring', 'summer', 'fall', 'winter'];

export const SEASON_META: Record<SeasonType, { label: string; iconImg: string; accent: string; chipBg: string; desc: string }> = {
  spring: SEASON_DATA_MAP.spring,
  summer: SEASON_DATA_MAP.summer,
  fall: SEASON_DATA_MAP.fall,
  winter: SEASON_DATA_MAP.winter
};

export const INGREDIENTS: Record<IngredientId, IngredientDef> = Object.fromEntries(
  JSON_INGREDIENTS.map((ing) => [ing.id, ing])
) as Record<IngredientId, IngredientDef>;

export const TREAT_RECIPES: TreatRecipe[] = JSON_TREATS;

export const COSMETICS: CosmeticDef[] = [
  { id: 'none', name: 'Natural', icon: '🐾', color: '#a89684', minTownRank: 1 },
  { id: 'red_bandana', name: 'Terracotta', icon: '🧣', color: '#cf5748', minTownRank: 1 },
  { id: 'sage_scarf', name: 'Sage Scarf', icon: '🧶', color: '#6b9e6d', minTownRank: 1 },
  { id: 'honey_scarf', name: 'Honey Scarf', icon: '💛', color: '#e6b24c', minTownRank: 2 },
  { id: 'flower_collar', name: 'Flower Collar', icon: '🌼', color: '#e890a8', minTownRank: 3 },
  { id: 'raincoat', name: 'Raincoat', icon: '☔', color: '#f2cb4b', minTownRank: 3 },
  { id: 'star_collar', name: 'Star Collar', icon: '✨', color: '#7988c9', minTownRank: 4 }
];

export const SIGNPOSTS: SignpostDef[] = [
  { id: 'sp_sanctuary', zone: 'sanctuary', label: 'Sanctuary', pos: { x: -30, z: 2 }, spawnPos: { x: -32, z: 3 } },
  { id: 'sp_village', zone: 'village', label: 'Cloverbrook', pos: { x: 4, z: -2 }, spawnPos: { x: 2, z: 0 } },
  { id: 'sp_ridge', zone: 'ridge', label: 'Bramble Ridge', pos: { x: -50, z: -46 }, spawnPos: { x: -48, z: -44 } },
  { id: 'sp_orchard', zone: 'orchard', label: 'Orchard & Mill', pos: { x: 2, z: 48 }, spawnPos: { x: 2, z: 51 } },
  { id: 'sp_creek', zone: 'creek', label: 'Willow Creek', pos: { x: 42, z: 4 }, spawnPos: { x: 40, z: 5 } },
  { id: 'sp_woods', zone: 'woods', label: 'Pine Ruins', pos: { x: 76, z: -32 }, spawnPos: { x: 78, z: -30 }, requiresBridge: true },
  { id: 'sp_lake', zone: 'lake', label: 'Starlight Lake', pos: { x: 76, z: 50 }, spawnPos: { x: 78, z: 52 } }
];

export const DOG_DEFS: DogDef[] = [
  {
    id: 'bramble',
    defaultName: 'Bramble',
    mixLabel: 'Wire-Haired Terrier Mix',
    talent: 'digger',
    talentLabel: 'Digger',
    quirk: 'Carries a favorite mossy twig.',
    favoriteTreat: 'oat_honey_biscuit',
    spriteId: 'dog_bramble',
    sizeScale: 0.92,
    barkPitch: 1.28,
    defaultCosmetic: 'red_bandana',
    strayPos: { x: -42, z: 3 },
    strayZone: 'sanctuary',
    needsBrush: false,
    shyLevel: 1,
    hintText: 'Your loyal starter terrier.',
    startedRescued: true
  },
  {
    id: 'biscuit',
    defaultName: 'Biscuit',
    mixLabel: 'Tuxedo Corgi-Dachshund',
    talent: 'heartwarmer',
    talentLabel: 'Heart-Warmer',
    quirk: 'Sits squarely on other dogs’ paws.',
    favoriteTreat: 'pumpkin_peanut_heart',
    spriteId: 'dog_biscuit',
    sizeScale: 0.85,
    barkPitch: 1.38,
    defaultCosmetic: 'honey_scarf',
    strayPos: { x: -8, z: -31.2 },
    strayZone: 'village',
    needsBrush: false,
    shyLevel: 1,
    hintText: 'Bakery Hedge Maze (North of Maren’s Bakery).',
    puzzleId: 'bakery_maze',
    puzzleHint: 'Check Maren’s Bakery chalkboard, then warm the 3 maze spice bowls in order!'
  },
  {
    id: 'maple',
    defaultName: 'Maple',
    mixLabel: 'Wavy Golden Mutt',
    talent: 'tracker',
    talentLabel: 'Scent-Tracker',
    quirk: 'Tilts her head at every breeze.',
    favoriteTreat: 'apple_cinnamon_crunch',
    spriteId: 'dog_maple',
    sizeScale: 1.06,
    barkPitch: 1.02,
    defaultCosmetic: 'sage_scarf',
    strayPos: { x: -19, z: 70 },
    strayZone: 'orchard',
    needsBrush: true,
    shyLevel: 2,
    hintText: 'Old Windmill (South-West Meadowlands).',
    puzzleId: 'windmill',
    puzzleHint: 'Dig the Brass Pin outside, then enter Old Windmill to align the 3 clockwork gears!'
  },
  {
    id: 'clover',
    defaultName: 'Clover',
    mixLabel: 'Blue-Merle Aussie-Spitz',
    talent: 'herder',
    talentLabel: 'Herder',
    quirk: 'Stacks pinecones into neat rows.',
    favoriteTreat: 'apple_cinnamon_crunch',
    spriteId: 'dog_clover',
    sizeScale: 1.05,
    barkPitch: 1.12,
    defaultCosmetic: 'flower_collar',
    strayPos: { x: 24, z: 62 },
    strayZone: 'orchard',
    needsBrush: true,
    shyLevel: 1,
    hintText: 'Sunlit Apple Orchard Pond (South).',
    puzzleId: 'ducks',
    puzzleHint: 'Herd all 4 playful orchard ducks to the pond (your pack helps—try calling your pack to nudge them along)!'
  },
  {
    id: 'puddles',
    defaultName: 'Puddles',
    mixLabel: 'Shaggy Water Spaniel Mix',
    talent: 'splasher',
    talentLabel: 'Splasher',
    quirk: 'Instantly gets zoomies in rain.',
    favoriteTreat: 'crispy_creek_chew',
    spriteId: 'dog_puddles',
    sizeScale: 1.08,
    barkPitch: 0.94,
    defaultCosmetic: 'raincoat',
    strayPos: { x: 59, z: 14 },
    strayZone: 'creek',
    prefersRain: true,
    needsBrush: true,
    shyLevel: 1,
    hintText: 'Willow Creek Island (East River).',
    puzzleId: 'sluice',
    puzzleHint: 'Pull the glowing Creek Intake Lever along the west riverbank between Willow Creek Mill and Puddles’s Island, then enter Willow Creek Mill to balance the 3 water-pressure tanks!'
  },
  {
    id: 'pippin',
    defaultName: 'Pippin',
    mixLabel: 'Ginger Cairn-Russell Mix',
    talent: 'digger',
    talentLabel: 'Master Digger',
    quirk: 'Barks politely at pond frogs.',
    favoriteTreat: 'oat_honey_biscuit',
    spriteId: 'dog_pippin',
    sizeScale: 0.88,
    barkPitch: 1.46,
    defaultCosmetic: 'red_bandana',
    strayPos: { x: -64, z: -74 },
    strayZone: 'ridge',
    prefersRain: true,
    needsBrush: true,
    shyLevel: 2,
    hintText: 'Bramble Ridge Hollow (North-West).',
    puzzleId: 'ridge_tunnel',
    puzzleHint: 'Teamwork! Hold down the Mossy Counterweight Slab (stand on it or set Pack Stay!) while digging the Root Burrow!'
  },
  {
    id: 'mochi',
    defaultName: 'Mochi',
    mixLabel: 'Cream-Apricot Spitz Mix',
    talent: 'heartwarmer',
    talentLabel: 'Heart-Warmer',
    quirk: 'Naps strictly inside sunbeams.',
    favoriteTreat: 'pumpkin_peanut_heart',
    spriteId: 'dog_mochi',
    sizeScale: 0.94,
    barkPitch: 1.32,
    defaultCosmetic: 'flower_collar',
    strayPos: { x: 100, z: 93 },
    strayZone: 'lake',
    needsBrush: true,
    needsHeartWarmer: true,
    shyLevel: 3,
    hintText: 'Starlight Lake Cove (Far South-East).',
    puzzleId: 'lake_lanterns',
    puzzleHint: 'Check the Constellation Chart inside Starlight Boathouse, then light the 4 lanterns in star order!'
  },
  {
    id: 'barnaby',
    defaultName: 'Barnaby',
    mixLabel: 'Silver-Muzzled Hound Mix',
    talent: 'tracker',
    talentLabel: 'Elder Tracker',
    quirk: 'Leans gently against friendly knees.',
    favoriteTreat: 'warm_bakery_pretzel',
    spriteId: 'dog_barnaby',
    sizeScale: 1.18,
    barkPitch: 0.72,
    defaultCosmetic: 'star_collar',
    strayPos: { x: 104, z: -70 },
    strayZone: 'woods',
    requiresBridge: true,
    needsBrush: true,
    shyLevel: 2,
    hintText: 'Pine Ruins (North-East, past Covered Bridge).',
    puzzleId: 'rune_chimes',
    puzzleHint: 'Read the Singing Stones Folio inside Jun’s Bookshop — or count the mossy pebbles ringing each standing stone!'
  }
];

export const VILLAGER_DEFS: VillagerDef[] = [
  {
    id: 'maren',
    name: 'Maren',
    role: 'Baker',
    shopName: 'Bakery',
    spriteId: 'npc_maren',
    portraitId: 'portrait_maren',
    pos: { x: -11.4, z: -9.6 },
    intendedDogId: 'biscuit',
    wishText: 'Hopes Biscuit will nap by her warm bakery oven.',
    greetings: [
      '“Step inside my Bakery! My chalkboard shows the 3 spice scents Biscuit loves in the hedge maze.”',
      '“My big brick oven inside bakes bonus ×3 batches of dog treats whenever you want to stock up!”',
      '“Grab a fresh daily pretzel from my sample basket inside—and toss treats to your pack on walks!”'
    ],
    matchedGreetings: [
      '“Best bakery helper ever! Take them on walks anytime—and grab a fresh pretzel when you visit!”',
      '“The whole lane smells like warm cinnamon and happy paws now.”',
      '“Every morning they supervise the rising dough with total concentration!”'
    ],
    bonfireLines: [
      '“Warm pretzels for everyone—and a whole basket for the pack!”',
      '“Nothing makes Cloverbrook glow like cedar sparks and wagging tails.”',
      '“I saved the crispest honey crust for your mutts!”'
    ],
    unlockCosmetic: 'honey_scarf'
  },
  {
    id: 'sal',
    name: 'Old Sal',
    role: 'Fisherman',
    shopName: 'Creek Pier',
    spriteId: 'npc_sal',
    portraitId: 'portrait_sal',
    pos: { x: 46, z: 26 },
    intendedDogId: 'puddles',
    wishText: 'Hopes Puddles becomes his creek pier first mate.',
    greetings: [
      '“Pull the creek intake lever north of here, then step inside Willow Creek Mill to balance the 3 water tanks!”',
      '“Stop by the Starlight Boathouse south-east of the ford—the star chart inside calms shy lake strays.”',
      '“Splasher dogs can spot shimmering creek treasures right along the shallow banks!”'
    ],
    matchedGreetings: [
      '“Finest first mate on Willow Creek—borrow ’em for walks anytime!”',
      '“They splash half the sprats right back into the creek, and I wouldn’t trade it for gold.”',
      '“Take a couple fresh Creek Sprats for the road—our pier is livelier than ever!”'
    ],
    bonfireLines: [
      '“Nothing beats crackling cedar and a damp mutt leaning on your boot.”',
      '“Even the creek ducks quiet down when Cloverbrook lights the square fire.”',
      '“Best catch of my whole life was welcoming a happy pack to this valley!”'
    ],
    unlockCosmetic: 'raincoat'
  },
  {
    id: 'jun',
    name: 'Jun',
    role: 'Curator',
    shopName: 'Bookshop',
    spriteId: 'npc_jun',
    portraitId: 'portrait_jun',
    pos: { x: 13.3, z: -9.6 },
    intendedDogId: 'pippin',
    wishText: 'Hopes Pippin curls up by the bookshop shelves.',
    greetings: [
      '“Step inside my Bookshop! Bring keepsakes to the Donation Desk on the east wall to display them on velvet pedestals.”',
      '“My Singing Stones Folio sits on the center lectern inside, and the Bramble Ridge Sketch rests on the west-wall easel!”',
      '“Every valley keepsake tells a quiet story—check my shelves whenever you’re hunting clues.”'
    ],
    matchedGreetings: [
      '“They claimed the sunniest cushion by Poetry. Borrow them for walks anytime!”',
      '“Visitors keep asking if our resident terrier is the head librarian—honestly, yes.”',
      '“I’ve filled three whole sketchbooks drawing sleepy paws between the bookshelves!”'
    ],
    bonfireLines: [
      '“Trying to sketch this whole wagging pack by firelight is wonderfully impossible!”',
      '“Tonight feels straight out of Cloverbrook’s oldest folktale.”',
      '“I’ll press a cedar leaf into the valley chronicle to remember this evening!”'
    ],
    unlockCosmetic: 'flower_collar'
  },
  {
    id: 'toby',
    name: 'Toby',
    role: 'Carpenter',
    shopName: 'Yard Workshop',
    spriteId: 'npc_toby',
    portraitId: 'portrait_toby',
    pos: { x: 17.6, z: 12.6 },
    intendedDogId: 'clover',
    wishText: 'Hopes Clover helps run his woodworking workshop.',
    greetings: [
      '“Hit Town Rank 2 and I’ll rebuild the Covered Bridge across Willow Creek into Pine Ruins!”',
      '“Step up to my Yard Workshop right next door to craft cozy beds, tubs & lanterns for Sanctuary Hollow!”',
      '“Check the Town Notice Board up in the square whenever you finish a village request!”'
    ],
    postBridgeGreetings: [
      '“That rebuilt Covered Bridge—folks already nicknamed it Suspicion Bridge!—came out sturdy as oak. Pine Ruins is wide open for your pack now!”',
      '“Crossed Suspicion Bridge yet? Step up to my Yard Workshop right next door anytime you want to build new Sanctuary Yard furniture!”',
      '“Every prop you add to your Sanctuary Yard gives your dogs something fun to play with!”'
    ],
    matchedGreetings: [
      '“Best shop foreman I’ve ever had—keeps the wood shavings tidy and herds every stray nail!”',
      '“Never knew woodworking could be this joyful with a happy tail thumping beside the workbench.”',
      '“Swung by to say hi? Grab a spare toy carving for your pack—borrow my buddy anytime!”'
    ],
    bonfireLines: [
      '“Nothing beats cedar logs I split myself crackling in the square!”',
      '“Look how bright Cloverbrook feels when the whole valley gathers together!”',
      '“To sturdy bridges, warm hearths, and the best pack of mutts anywhere!”'
    ]
  }
];

export const RELIC_DEFS: RelicDef[] = [
  { id: 'pressed_clover_bookmark', name: 'Clover Bookmark', icon: '🔖', method: 'digger', pos: { x: -34, z: 10 }, zone: 'sanctuary', caption: 'Jun’s pressed four-leaf clover.', renown: 22 },
  { id: 'brass_compass', name: 'Brass Compass', icon: '🧭', method: 'digger', pos: { x: 20, z: -3 }, zone: 'village', caption: 'Always points faintly toward snacks.', renown: 24 },
  { id: 'orchard_bell', name: 'Orchard Bell', icon: '🔔', method: 'herder', pos: { x: 32, z: 54 }, zone: 'orchard', caption: 'Rings with a warm honeyed chime.', renown: 26 },
  { id: 'meadow_locket', name: 'Meadow Locket', icon: '💛', method: 'digger', pos: { x: -10, z: 78 }, zone: 'orchard', caption: 'Etched with two tiny puppy silhouettes.', renown: 26 },
  { id: 'wooden_duck_whistle', name: 'Duck Whistle', icon: '🦆', method: 'splasher', pos: { x: 51, z: 22 }, zone: 'creek', caption: 'Old Sal’s lucky river whistle.', renown: 28 },
  { id: 'seaglass_marble', name: 'River Marble', icon: '🫧', method: 'splasher', pos: { x: 53.9, z: -3.8 }, zone: 'creek', caption: 'Polished smooth by Willow Creek.', renown: 26 },
  { id: 'ridge_spyglass', name: 'Pocket Spyglass', icon: '🔭', method: 'digger', pos: { x: -78, z: -72 }, zone: 'ridge', caption: 'Spots strays clear across the ridge.', renown: 30 },
  { id: 'starlight_charm', name: 'Starlight Shell', icon: '🐚', method: 'splasher', pos: { x: 88, z: 74 }, zone: 'lake', caption: 'Shimmers softly beside Starlight Lake.', renown: 30 },
  { id: 'ceramic_teacup', name: 'Pawprint Teacup', icon: '🍵', method: 'digger', pos: { x: 88, z: -48 }, zone: 'woods', requiresBridge: true, caption: 'Speckled stoneware with lavender sprigs.', renown: 32 },
  { id: 'friendship_bracelet', name: 'Clover Bracelet', icon: '🧵', method: 'digger', pos: { x: 112, z: -78 }, zone: 'woods', requiresBridge: true, caption: 'Braided for a lifelong friend.', renown: 38 }
];

export const YARD_PROPS: YardPropDef[] = [
  { id: 'sunbeam_blanket', name: 'Sunbeam Quilt', icon: '🛏️', costWarmth: 20, pos: { x: -46, z: 6 } },
  { id: 'splash_tub', name: 'Splash Tub', icon: '🛁', costWarmth: 30, pos: { x: -38, z: 7 } },
  { id: 'woven_basket', name: 'Toy Crate', icon: '🧺', costWarmth: 25, pos: { x: -39, z: 0 } },
  { id: 'treat_table', name: 'Biscuit Bar', icon: '🍪', costWarmth: 35, pos: { x: -44, z: -3 } },
  { id: 'lantern_arch', name: 'Firefly Lantern', icon: '🏮', costWarmth: 40, pos: { x: -36, z: -5 } }
];

export interface AnvilCurioLore {
  artifactId: string;
  curioName: string;
  flavorText: string;
}

export const ANVIL_CURIO_LORE: Record<string, AnvilCurioLore> = {
  amber_paw_stone: {
    artifactId: 'amber_paw_stone',
    curioName: 'Mummified Lizard',
    flavorText: '“The most enemy-est!” Tucked beside the amber stone like a mischievous truce token.'
  },
  quartz_whistle: {
    artifactId: 'quartz_whistle',
    curioName: 'Suspiciously Clear Mirror',
    flavorText: 'Polished so clear you half-expect a grinning arch-rival peeking over your shoulder.'
  },
  moss_agate_charm: {
    artifactId: 'moss_agate_charm',
    curioName: 'Industrial-Strength Book Light',
    flavorText: '“Denied. You get what you get.” Bright enough to illuminate a whole library.'
  },
  copper_collar_tag: {
    artifactId: 'copper_collar_tag',
    curioName: '8-Year Temporary Paper Blinds',
    flavorText: 'Crisp pleated paper blinds still standing proud after eight snowy winters.'
  },
  painted_driftwood_pup: {
    artifactId: 'painted_driftwood_pup',
    curioName: 'Overnight PDF Signer',
    flavorText: '“Now I can conduct business!” Stamp-carved overnight as a midnight workshop miracle.'
  },
  starlight_glass_bead: {
    artifactId: 'starlight_glass_bead',
    curioName: '15-Human Apple Chart',
    flavorText: 'A meticulously tallied orchard taste chart signed off by 15 humans.'
  },
  brass_ferry_token: {
    artifactId: 'brass_ferry_token',
    curioName: 'Vintage Tin Lunchbox',
    flavorText: 'Dented classic tin packing plain chicken, a tiny toy sax, and emergency biscuits.'
  }
};

export const TOWN_RANKS = [
  { rank: 1, title: 'Quiet Hamlet', minRenown: 0, perk: 'Valley trails open' },
  { rank: 2, title: 'Covered Bridge', minRenown: 135, perk: 'Pine Ruins Covered Bridge ("Suspicion Bridge") repaired!' },
  { rank: 3, title: 'Lantern Village', minRenown: 280, perk: 'Festive string lights & +20% Pet/Fetch Warmth!' },
  { rank: 4, title: 'Beloved Pack', minRenown: 460, perk: 'Neighbors cheer & extra-cozy daily perks!' },
  { rank: 5, title: 'Valley Heart', minRenown: 660, perk: 'Grand Twilight Bonfire & Golden Cloverbrook!' }
];

export interface DailyTreasureSpotDef {
  id: string;
  method: 'digger' | 'splasher';
  x: number;
  z: number;
  label: string;
  requiresBridge?: boolean;
}

export const DAILY_TREASURE_SPOTS: DailyTreasureSpotDef[] = [
  { id: 'dt_meadow_w', method: 'digger', x: -32.5, z: -2.5, label: 'Sunlit Buried Stash' },
  { id: 'dt_orchard_s', method: 'digger', x: 8.5, z: 64.5, label: 'Orchard Acorn Mound' },
  { id: 'dt_ridge_trail', method: 'digger', x: -45.5, z: -36.5, label: 'Ridge Pine Burrow' },
  { id: 'dt_village_e', method: 'digger', x: 25.5, z: 8.5, label: 'Clover Meadow Mound' },
  { id: 'dt_creek_shallows', method: 'splasher', x: 47.8, z: 9.2, label: 'Sparkling Creek Ripple' },
  { id: 'dt_lake_shore', method: 'splasher', x: 88.2, z: 72.5, label: 'Starlight Cove Ripple' }
];

export const TOWN_REQUESTS: TownRequestDef[] = [
  {
    id: 'req_first_bake',
    title: 'Fresh Treats',
    requesterId: 'maren',
    desc: 'Bake treats at your Brick Oven or Maren’s Bakery.',
    renown: 25,
    check: (s) => (s.bakedCount ?? 0) >= 1 || s.completedRequests.includes('req_first_bake')
  },
  {
    id: 'req_three_pack',
    title: 'Growing Pack',
    requesterId: 'toby',
    desc: 'Rescue 3 strays to grow your pack.',
    renown: 35,
    check: (s) => Object.values(s.dogs).filter((d) => d.rescued).length >= 3
  },
  {
    id: 'req_lost_and_found',
    title: 'Keepsake Shelf',
    requesterId: 'jun',
    desc: 'Donate 2 valley keepsakes or artifacts at Jun’s Bookshop.',
    renown: 35,
    check: (s) => s.donatedRelics.length + (s.donatedArtifacts?.length ?? 0) >= 2
  },
  {
    id: 'req_village_match',
    title: 'Neighbor Buddy',
    requesterId: 'sal',
    desc: 'Match a mutt with their forever-home neighbor.',
    renown: 40,
    check: (s) => Object.values(s.villagers).some((v) => v.matchedDogId !== null)
  },
  {
    id: 'req_sanctuary_cozy',
    title: 'Cozy Yard',
    requesterId: 'toby',
    desc: 'Build 2 cozy props or yard stations at Toby’s Yard Workshop.',
    renown: 30,
    check: (s) =>
      s.placedYardProps.length +
        Object.values(s.yardTiles ?? {}).filter((t) => t.objectKind !== 'none').length >=
        3 || s.completedRequests.includes('req_sanctuary_cozy')
  },
  {
    id: 'req_twilight_bonfire',
    title: 'Bonfire Night',
    requesterId: 'maren',
    desc: 'Host a Twilight Bonfire at Town Square Campfire (3+ dogs).',
    renown: 50,
    check: (s) => s.bonfireHeldCount >= 1
  }
];

export function getTownRank(renown: number) {
  let current = TOWN_RANKS[0];
  for (const r of TOWN_RANKS) {
    if (renown >= r.minRenown) current = r;
  }
  const next = TOWN_RANKS.find((r) => r.rank === current.rank + 1) ?? null;
  return { current, next };
}

export interface InitialSaveOptions {
  startOnStarlightEve?: boolean;
}

export function createInitialSave(options?: InitialSaveOptions): SaveState {
  const startOnStarlightEve = Boolean(options?.startOnStarlightEve);
  const dogs: SaveState['dogs'] = {};
  for (const d of DOG_DEFS) {
    dogs[d.id] = {
      id: d.id,
      name: d.defaultName,
      rescued: Boolean(d.startedRescued),
      inWalkingPack: Boolean(d.startedRescued),
      matchedVillagerId: null,
      hearts: d.startedRescued ? 2 : 0,
      pettedToday: false,
      cosmetic: d.defaultCosmetic,
      trustProgress: d.startedRescued ? 100 : 0,
      brushedClean: !d.needsBrush,
      packGreeted: false,
      treatGiven: false
    };
  }

  const villagers: SaveState['villagers'] = {};
  for (const v of VILLAGER_DEFS) {
    villagers[v.id] = {
      id: v.id,
      hearts: 1,
      friendshipPts: 100,
      talkedToday: false,
      giftedToday: false,
      matchedDogId: null,
      discoveredTastes: {},
      seenHeartEvents: [],
      dating: false,
      roommate: false
    };
  }

  // Procedural clearable starter meadow debris across Sanctuary Hollow yard grid (never overlaps bench, props, or spawn!)
  const yardTiles: Record<string, YardTileState> = {};
  const starterDebris: [number, number, YardTileState['debris']][] = [
    [0, 1, 'twigs'],
    [1, 1, 'weeds'],
    [0, 5, 'pebbles'],
    [1, 6, 'brambles'],
    [10, 1, 'twigs'],
    [11, 2, 'pebbles'],
    [10, 5, 'brambles'],
    [11, 5, 'weeds']
  ];
  for (let r = 0; r < YARD_GRID_CONFIG.rows; r++) {
    for (let c = 0; c < YARD_GRID_CONFIG.cols; c++) {
      const match = starterDebris.find(([dc, dr]) => dc === c && dr === r);
      const isSteppingPath = c === 5 && r >= 1 && r <= 2;
      yardTiles[`${c},${r}`] = {
        col: c,
        row: r,
        ground: isSteppingPath ? 'stone_path' : 'meadow',
        debris: match ? match[2] : null,
        objectKind: 'none',
        objectId: null,
        job: null
      };
    }
  }

  return {
    day: startOnStarlightEve ? 24 : 1,
    year: 1,
    totalDaysPlayed: 1,
    season: startOnStarlightEve ? 'winter' : 'spring',
    timeMinutes: CALENDAR_CONFIG.dayStartMinutes, // 6:00 AM!
    weather: startOnStarlightEve ? 'snow' : 'sunny',
    tomorrowWeather: startOnStarlightEve ? 'snow' : 'sunny',
    dailyLuck: 1.05,
    pep: 100,
    maxPep: 100,
    drowsyMorning: false,
    renown: 10,
    warmth: 30,
    bridgeRepaired: false,
    worldFlags: {
      bridgeRepaired: false,
      lanternConservatory: false,
      expandedSignposts: false,
      sunbeamFerry: false
    },
    completedBundles: [],
    bundleContributions: {},
    gearTiers: {
      brush: 0,
      whistle: 0,
      fetch_toy: 0,
      satchel: 0
    },
    skills: {
      rescue: { xp: 0, level: 1, perkLv5: null, perkLv10: null },
      foraging: { xp: 0, level: 1, perkLv5: null, perkLv10: null },
      tracking: { xp: 0, level: 1, perkLv5: null, perkLv10: null },
      play: { xp: 0, level: 1, perkLv5: null, perkLv10: null },
      community: { xp: 0, level: 1, perkLv5: null, perkLv10: null }
    },
    pendingSkillChoices: [],
    yardTiles,
    yardInventory: {},
    consumables: {
      scent_bomb: 1,
      trail_bell: 1,
      lantern_charm: 1
    },
    mysteryContainers: {
      mossy_geode: 0,
      corked_bottle: 0
    },
    appraisedArtifacts: [],
    donatedArtifacts: [],
    appraisalDryCount: 0,
    claimedMuseumMilestones: [],
    foundSecretNotes: [],
    claimedNoteStashes: [],
    caughtLegendaries: [],
    skimmingCatchesTotal: 0,
    expedition: {
      deepestPineGlade: 0,
      unlockedCheckpoints: [1],
      bestEndlessGlade: 0,
      runsCompleted: 0
    },
    sunbeamIsle: {
      tidepoolProgress: 0,
      coastalDogsBefriended: [],
      purchasedShopIds: [],
      visitedToday: false
    },
    companionVillagerId: null,
    lastMorningChoreNote: null,
    attendedFestivals: [],
    festivalHighScore: {},
    bonfireHeldCount: 0,
    fetchCount: 0,
    bestFetchStreak: 0,
    bakedCount: 0,
    visitedBuildings: [],
    selectedTreatId: 'oat_honey_biscuit',
    claimedTreasuresToday: [],
    dailyClaimed: {},
    discoveredSignposts: ['sp_sanctuary', 'sp_village'],
    puzzles: {
      bakeryCrumbsFound: [],
      bakerySpiceProgress: 0,
      windmillPinFound: false,
      windmillFixed: false,
      ducksHerded: 0,
      sluiceLeversPulled: [],
      sluiceIntakePulled: false,
      sluiceBalanced: false,
      ridgeTunnelDug: false,
      lakeLanternsLit: [],
      lakeLanternProgress: 0,
      runeProgress: 0
    },
    dogs,
    villagers,
    ingredients: {
      blackberries: 2,
      golden_oats: 2,
      sweet_apples: 2,
      honey_clover: 2,
      creek_minnows: 1,
      autumn_pumpkin: 1,
      spring_clover_shoot: 1,
      summer_sunberry: 0,
      winter_pine_nut: 0,
      sea_glass: 0
    },
    treats: {
      oat_honey_biscuit: 2,
      apple_cinnamon_crunch: 1,
      crispy_creek_chew: 1,
      pumpkin_peanut_heart: 1,
      warm_bakery_pretzel: 0,
      clover_nectar_chew: 0,
      smoked_sprat_jerky: 0,
      starlight_biscuit: 0
    },
    foundRelics: [],
    donatedRelics: [],
    completedRequests: [],
    placedYardProps: ['sunbeam_blanket'],
    unlockedCosmetics: ['none', 'red_bandana', 'sage_scarf'],
    tutorialSeen: false
  };
}
