// Game data: buildings, jobs, soldiers, commanders, names, rivals.

export const DAY_MS = 20 * 60 * 1000;               // one in-game day = 20 real minutes
export const STAGE_MS = 91 * 24 * 3600 * 1000;      // each life stage = ~3 real months
export const SAVE_KEY = 'kingdom_of_glory_save_v1';
export const MAP_N = 44;                            // village grid size

export const RES = ['gold', 'food', 'wood', 'stone', 'iron'];
export const RES_ICON = { gold: '🪙', food: '🍞', wood: '🪵', stone: '🪨', iron: '⚙️' };
export const RES_NAME = { gold: 'Gold', food: 'Food', wood: 'Wood', stone: 'Stone', iron: 'Iron' };

// --- Buildings -------------------------------------------------------------
// size: [w,h] tiles. unlock: castle level needed. job: job that works here.
export const BUILDINGS = {
  castle:    { name: 'Royal Castle', size: [4, 4], unique: true, noBuild: true, max: 10, icon: '🏰',
               desc: 'Your home on the hill. Upgrade it to unlock new buildings, commanders and a stronger King.' },
  cottage:   { name: 'Wooden Cottage', size: [2, 2], cost: { gold: 60, wood: 80, stone: 10 }, unlock: 1, max: 3, icon: '🏡', home: true, cap: 8,
               desc: 'A cosy family home. New families move in when there is a free cottage and the village is happy.' },
  farm:      { name: 'Farm & Wheat Field', size: [3, 3], cost: { gold: 80, wood: 60 }, unlock: 1, max: 3, icon: '🌾', job: 'farmer', slots: 4, walk: true,
               desc: 'Golden wheat and farm animals. Farmers grow food here.' },
  fishery:   { name: 'Fishing Dock', size: [2, 2], cost: { gold: 60, wood: 70 }, unlock: 1, max: 3, icon: '🎣', job: 'fisherman', slots: 4, nearWater: true,
               desc: 'A wooden jetty with boats. Fishermen catch fish for food. Must be built beside the river.' },
  lumber:    { name: "Woodcutter's Lodge", size: [2, 2], cost: { gold: 60, wood: 30, stone: 20 }, unlock: 1, max: 3, icon: '🪓', job: 'woodcutter', slots: 4,
               desc: 'Woodcutters chop timber for building.' },
  quarry:    { name: 'Stone Quarry', size: [2, 2], cost: { gold: 80, wood: 60 }, unlock: 1, max: 3, icon: '⛏️', job: 'stonemason', slots: 4,
               desc: 'Stonemasons cut stone blocks.' },
  mine:      { name: 'Iron Mine', size: [2, 2], cost: { gold: 150, wood: 80, stone: 40 }, unlock: 2, max: 3, icon: '⚙️', job: 'miner', slots: 4,
               desc: 'Miners dig iron ore (and some stone) from the hills.' },
  forge:     { name: 'Blacksmith Forge', size: [2, 2], cost: { gold: 120, wood: 50, stone: 60 }, unlock: 1, max: 3, icon: '⚒️', job: 'blacksmith', slots: 3,
               desc: 'Sparks fly! Blacksmiths make tools and weapons (gold, iron, and a stronger army).' },
  market:    { name: 'Market Square', size: [4, 4], cost: { gold: 200, wood: 120, stone: 80 }, unlock: 1, max: 3, icon: '🏪', job: 'merchant', slots: 5, walk: true, water: 20,
               desc: 'Stalls and a well. Merchants trade for gold. The well gives water to 20 people.' },
  well:      { name: 'Village Well', size: [1, 1], cost: { gold: 30, stone: 40 }, unlock: 1, max: 1, icon: '🪣', water: 20,
               desc: 'Fresh water for 20 villagers.' },
  windmill:  { name: 'Windmill', size: [2, 2], cost: { gold: 120, wood: 100, stone: 30 }, unlock: 1, max: 3, icon: '🌬️', job: 'miller', slots: 2,
               desc: 'Grinds wheat into flour. Millers make food.' },
  watermill: { name: 'Water Mill', size: [2, 2], cost: { gold: 140, wood: 110, stone: 40 }, unlock: 2, max: 3, icon: '💧', job: 'miller', slots: 3, nearWater: true,
               desc: 'A turning water wheel beside the river. Millers make food. Must be built beside the river.' },
  bakery:    { name: 'Bakery', size: [2, 2], cost: { gold: 150, wood: 80, stone: 60 }, unlock: 3, max: 3, icon: '🥖', job: 'baker', slots: 3,
               desc: 'Warm bread! Bakers make lots of food.' },
  tavern:    { name: 'Tavern', size: [2, 2], cost: { gold: 150, wood: 120, stone: 30 }, unlock: 1, max: 3, icon: '🍺', job: 'innkeeper', slots: 2, happy: 6,
               desc: 'Ale, songs and stories. Makes villagers happier and earns gold.' },
  chapel:    { name: 'Chapel', size: [2, 2], cost: { gold: 180, wood: 60, stone: 120 }, unlock: 1, max: 3, icon: '⛪', job: 'priest', slots: 1, happy: 8,
               desc: 'A peaceful stone chapel with a bell. Makes villagers happier.' },
  workshop:  { name: "Builder's Yard", size: [2, 2], cost: { gold: 100, wood: 80, stone: 40 }, unlock: 1, max: 3, icon: '🔨', job: 'builder', slots: 4,
               desc: 'Builders make every building and upgrade cheaper (4% per builder, up to 30%).' },
  granary:   { name: 'Granary', size: [2, 2], cost: { gold: 120, wood: 100, stone: 40 }, unlock: 2, max: 3, icon: '🧺', foodBonus: 0.1,
               desc: 'Stores grain safely. +10% food from all workers per granary level.' },
  barracks:  { name: 'Barracks', size: [3, 3], cost: { gold: 200, wood: 120, stone: 100 }, unlock: 1, max: 3, icon: '🗡️', job: 'soldier', slots: 6, trains: 'sword',
               desc: 'Trains Swordsmen. Villager soldiers here make your whole army stronger.' },
  archery:   { name: 'Archery Range', size: [3, 3], cost: { gold: 220, wood: 160, stone: 40 }, unlock: 2, max: 3, icon: '🏹', job: 'soldier', slots: 4, trains: 'archer',
               desc: 'Trains Archers.' },
  stables:   { name: 'Royal Stables', size: [3, 3], cost: { gold: 300, wood: 180, stone: 80 }, unlock: 3, max: 3, icon: '🐎', job: 'soldier', slots: 4, trains: 'knight',
               desc: 'Trains Knights on horses.' },
  siege:     { name: 'Siege Workshop', size: [3, 3], cost: { gold: 400, wood: 260, stone: 120, iron: 40 }, unlock: 4, max: 3, icon: '🎯', job: 'soldier', slots: 4, trains: 'catapult',
               desc: 'Builds Catapults.' },
  watchtower:{ name: 'Watchtower', size: [1, 1], cost: { gold: 80, wood: 60, stone: 40 }, unlock: 2, max: 3, icon: '🗼', defense: 60,
               desc: 'Guards the village. Makes your castle much harder to capture.' },
  garden:    { name: 'Flower Garden', size: [1, 1], cost: { gold: 20, wood: 5 }, unlock: 1, max: 1, icon: '🌷', happy: 1,
               desc: 'Pretty flowers. A little happiness for everyone.' },
  oak:       { name: 'Plant a Tree', size: [1, 1], cost: { gold: 5 }, unlock: 1, max: 1, icon: '🌳', tree: true,
               desc: 'Plant a beautiful tree.' },
  statue:    { name: 'Royal Statue', size: [1, 1], cost: { gold: 600, stone: 200 }, unlock: 5, max: 1, icon: '🗿', happy: 5,
               desc: 'A statue of you, my King! Villagers are proud.' },
  path:      { name: 'Dirt Path', size: [1, 1], cost: { stone: 2 }, unlock: 1, max: 1, icon: '🟫', path: true,
               desc: 'Lay a path. Villagers walk faster on paths.' },
};

export const BUILD_ORDER = ['cottage', 'farm', 'fishery', 'lumber', 'quarry', 'forge', 'market', 'well', 'windmill', 'tavern', 'chapel',
  'workshop', 'barracks', 'garden', 'oak', 'path', 'watermill', 'mine', 'granary', 'archery', 'watchtower', 'bakery', 'stables', 'siege', 'statue'];

export function castleUpgradeCost(level) {
  return { gold: 1200 * level, wood: 250 * level, stone: 350 * level, iron: 40 * level };
}
export function upgradeCost(type, level) {
  const c = BUILDINGS[type].cost || {};
  const out = {};
  for (const k in c) out[k] = Math.round(c[k] * (0.8 + level * 0.9));
  return out;
}

// --- Jobs ------------------------------------------------------------------
// prod: resources per real minute per worker at a level-1 workplace.
export const JOBS = {
  none:       { name: 'Idle', icon: '💤', place: [], prod: {}, tunic: '#8c8c8c' },
  retired:    { name: 'Retired', icon: '🪑', place: [], prod: {}, tunic: '#7a6a8a' },
  farmer:     { name: 'Farmer', icon: '🌾', place: ['farm'], prod: { food: 9 }, tunic: '#9a7b3a' },
  fisherman:  { name: 'Fisherman', icon: '🎣', place: ['fishery'], prod: { food: 8 }, tunic: '#3d6f8f' },
  woodcutter: { name: 'Woodcutter', icon: '🪓', place: ['lumber'], prod: { wood: 12 }, tunic: '#4f7a3a' },
  stonemason: { name: 'Stonemason', icon: '🧱', place: ['quarry'], prod: { stone: 10 }, tunic: '#7d7d86' },
  miner:      { name: 'Miner', icon: '⛏️', place: ['mine'], prod: { iron: 5, stone: 3 }, tunic: '#5a4a3a' },
  blacksmith: { name: 'Blacksmith', icon: '⚒️', place: ['forge'], prod: { iron: 2, gold: 8 }, tunic: '#3a3a3a' },
  merchant:   { name: 'Merchant', icon: '💰', place: ['market'], prod: { gold: 12 }, tunic: '#a0402f' },
  miller:     { name: 'Miller', icon: '🌬️', place: ['windmill', 'watermill'], prod: { food: 9 }, tunic: '#d8cfb8' },
  baker:      { name: 'Baker', icon: '🥖', place: ['bakery'], prod: { food: 12 }, tunic: '#e8dcc0' },
  innkeeper:  { name: 'Innkeeper', icon: '🍺', place: ['tavern'], prod: { gold: 8 }, tunic: '#7a3f6a' },
  priest:     { name: 'Priest', icon: '🙏', place: ['chapel'], prod: {}, tunic: '#2b2b40' },
  builder:    { name: 'Builder', icon: '🔨', place: ['workshop'], prod: { wood: 3, stone: 3 }, tunic: '#b07a3a' },
  soldier:    { name: 'Soldier', icon: '🛡️', place: ['barracks', 'archery', 'stables', 'siege'], prod: {}, tunic: '#2f5fa8' },
};
export const JOB_ORDER = ['farmer', 'fisherman', 'woodcutter', 'stonemason', 'miner', 'blacksmith', 'merchant', 'miller', 'baker',
  'innkeeper', 'priest', 'builder', 'soldier', 'retired', 'none'];

// --- Soldiers --------------------------------------------------------------
export const UNITS = {
  sword:    { name: 'Swordsmen', one: 'Swordsman', icon: '🗡️', power: 1, cost: { gold: 20, food: 10, iron: 2 }, building: 'barracks' },
  archer:   { name: 'Archers', one: 'Archer', icon: '🏹', power: 1.2, cost: { gold: 25, food: 10, wood: 4 }, building: 'archery' },
  knight:   { name: 'Knights', one: 'Knight', icon: '🐎', power: 3, cost: { gold: 60, food: 20, iron: 6 }, building: 'stables' },
  catapult: { name: 'Catapults', one: 'Catapult', icon: '🎯', power: 7, cost: { gold: 120, wood: 40, stone: 20 }, building: 'siege' },
};
export const UNIT_ORDER = ['sword', 'archer', 'knight', 'catapult'];

// --- Commanders ------------------------------------------------------------
export const COMMANDERS = [
  { id: 'c0', name: 'Lord Edmund Ashford', title: 'Lord Marshal', role: 'marshal', units: ['sword', 'knight'], unlock: 1,
    start: { sword: 12, knight: 8 }, look: { hair: '#6b6b6b', beard: true, helm: false, cape: '#7a1f2b' } },
  { id: 'c1', name: 'Sir Gareth Stonehelm', title: 'Captain of Swords', role: 'sword', units: ['sword'], unlock: 1,
    start: { sword: 30 }, look: { hair: '#4a3020', beard: true, helm: true, cape: '#2f5fa8' } },
  { id: 'c2', name: 'Sir Alaric Fletcher', title: 'Master of Bows', role: 'archer', units: ['archer'], unlock: 1,
    start: { archer: 24 }, look: { hair: '#c08a3a', beard: false, helm: false, cape: '#3f7a35' } },
  { id: 'c3', name: 'Sir Roland', title: 'Master of Horse', role: 'knight', units: ['knight'], unlock: 1,
    start: { knight: 12 }, look: { hair: '#2a1d14', beard: true, helm: true, cape: '#a0402f' } },
  { id: 'c4', name: 'Sir Bartholomew Hale', title: 'Master of Siege', role: 'catapult', units: ['catapult'], unlock: 1,
    start: { catapult: 3 }, look: { hair: '#8a5a2a', beard: true, helm: false, cape: '#6b4c2a' } },
  { id: 'c5', name: 'Sir Percival Vane', title: 'Captain of Swords', role: 'sword', units: ['sword'], unlock: 2,
    start: { sword: 20 }, look: { hair: '#d9b36a', beard: false, helm: true, cape: '#2f5fa8' } },
  { id: 'c6', name: 'Lady Elinor Rook', title: 'Master of Bows', role: 'archer', units: ['archer'], unlock: 3, female: true,
    start: { archer: 20 }, look: { hair: '#2a1d14', beard: false, helm: false, cape: '#3f7a35' } },
  { id: 'c7', name: 'Sir Tristan Blackwood', title: 'Master of Horse', role: 'knight', units: ['knight'], unlock: 4,
    start: { knight: 10 }, look: { hair: '#111', beard: true, helm: true, cape: '#a0402f' } },
  { id: 'c8', name: 'Sir Godwin Marsh', title: 'Master of Siege', role: 'catapult', units: ['catapult'], unlock: 5,
    start: { catapult: 2 }, look: { hair: '#9a9a9a', beard: true, helm: false, cape: '#6b4c2a' } },
  { id: 'c9', name: 'Sir Hugh Brandon', title: 'Captain of Swords', role: 'sword', units: ['sword', 'archer'], unlock: 6,
    start: { sword: 25 }, look: { hair: '#7a3a1a', beard: true, helm: true, cape: '#2f5fa8' } },
];
export const troopCap = (castleLevel) => 60 + castleLevel * 25;

// --- Rival kingdoms ---------------------------------------------------------
export const PLAYER_COLOR = '#2f6fd1';
export const RIVALS = [
  { id: 'north', name: 'Northmere', king: 'Lord Aldric the Grim', short: 'Lord Aldric', color: '#2a8f80', x: 1180, y: 300 },
  { id: 'east',  name: 'Eastwold',  king: 'King Godfrey the Proud', short: 'King Godfrey', color: '#c0392b', x: 2060, y: 820 },
  { id: 'west',  name: 'Westmarch', king: 'Duke Bertram the Cunning', short: 'Duke Bertram', color: '#7d4fa8', x: 360, y: 760 },
];
export const HOME_POS = { x: 1180, y: 1090 };
export const WORLD_W = 2400, WORLD_H = 1600;

// --- Names ------------------------------------------------------------------
export const MALE = ['Tom', 'William', 'John', 'Richard', 'Henry', 'Walter', 'Hugh', 'Robert', 'Geoffrey', 'Roger', 'Edmund', 'Thomas',
  'Simon', 'Ralph', 'Gilbert', 'Alan', 'Peter', 'Adam', 'Nicholas', 'Stephen', 'Baldwin', 'Osric', 'Wat', 'Ned', 'Godric', 'Cedric',
  'Edwin', 'Oswin', 'Martin', 'Bernard', 'Giles', 'Jasper', 'Miles', 'Rowan', 'Aldous', 'Benedict', 'Elias', 'Felix', 'Harold', 'Jack'];
export const FEMALE = ['Alice', 'Matilda', 'Agnes', 'Joan', 'Isabel', 'Emma', 'Margery', 'Beatrice', 'Cecily', 'Edith', 'Mabel', 'Rose',
  'Avice', 'Eleanor', 'Juliana', 'Maud', 'Sybil', 'Elena', 'Gwen', 'Hilda', 'Ida', 'Lettice', 'Rosamund', 'Winifred', 'Amice',
  'Clemence', 'Dulcie', 'Ellen', 'Florence', 'Helena', 'Joanna', 'Lucy', 'Marion', 'Nell', 'Philippa', 'Sabine', 'Tilda', 'Wenna'];
export const SURNAMES = ['Miller', 'Smith', 'Fletcher', 'Thatcher', 'Cooper', 'Baker', 'Fisher', 'Wood', 'Hill', 'Brook', 'Shepherd',
  'Carter', 'Mason', 'Ward', 'Tanner', 'Turner', 'Weaver', 'Ashby', 'Thorne', 'Greenwood', 'Fairfax', 'Hayward', 'Underwood', 'Webb'];

export const STAGES = ['Baby', 'Child', 'Adult', 'Elder'];
// Age in years shown for each stage (start, end)
export const STAGE_YEARS = [[0, 4], [5, 15], [16, 59], [60, 80]];
