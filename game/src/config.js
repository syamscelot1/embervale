// EMBERVALE — Survive the Ashen Wilds. Shared tuning: world, day cycle, stats, recipes.
// One job: every number the other modules agree on lives here, so a balance tweak is one edit.
export const GAME_TITLE = 'EMBERVALE';
export const GAME_SUBTITLE = 'Survive the Ashen Wilds';

export const WORLD_SIZE = 120; // playable square, x/z in [-60, 60]
export const WORLD_HALF = WORLD_SIZE / 2;

// A full day-night cycle in real seconds. Day is long enough to gather and build;
// night is short enough to dread and long enough to survive.
export const DAY_LENGTH = 240;
export const DAY_START = 0.08; // a fresh run begins in the morning

// Sun elevation drives the light. dayTime 0 = dawn, 0.25 = noon, 0.5 = dusk, 0.75 = midnight.
export function daylightFactor(dayTime) {
  const s = Math.sin(dayTime * Math.PI * 2);
  if (s > 0.12) return 1;
  if (s < -0.12) return 0;
  return (s + 0.12) / 0.24;
}
export function isNight(dayTime) {
  return daylightFactor(dayTime) < 0.35;
}

export const PLAYER = {
  walkSpeed: 7,
  sprintSpeed: 11,
  radius: 0.6,
  maxHp: 100,
  maxHunger: 100,
  maxThirst: 100,
  maxStamina: 100,
  maxWarmth: 100,
  hungerDrainPerSec: 0.055, // ~30 min of play on a full belly
  thirstDrainPerSec: 0.075,
  staminaDrainSprintPerSec: 18,
  staminaRegenPerSec: 12,
  warmthDrainNightPerSec: 1.1,
  warmthDrainRainPerSec: 1.6,
  warmthRegenFirePerSec: 6,
  warmthRegenDayPerSec: 0.8,
  starveDamagePerSec: 2.5,
  freezeDamagePerSec: 2.0,
  thirstDamagePerSec: 2.0,
  attackRange: 3.2,
  attackArc: 1.1, // radians of facing tolerance
  attackCooldown: 0.55,
  axeDamage: 34,
  spearDamage: 55,
  chopDamage: 1, // one swing = one chop point on a tree/rock
  gatherRange: 3.4,
};

export const WOLF = {
  maxHp: 70,
  roamSpeed: 2.2,
  stalkSpeed: 3.4,
  chaseSpeed: 6.4,
  attackRange: 2.1,
  attackDamage: 12,
  attackCooldown: 1.1,
  aggroRange: 26, // at night
  dayAggroRange: 7,
  fireFearRange: 9, // wolves keep this far from a lit campfire unless starving
  meatDrop: 2,
};

export const WEATHER = {
  clearWeight: 0.55,
  rainWeight: 0.3,
  stormWeight: 0.15,
  minDurationSec: 45,
  maxDurationSec: 120,
};

export const RESOURCES = {
  treeCount: 84,
  rockCount: 42,
  bushCount: 26,
  tuftCount: 160,
  treeWood: 3, // chops to fell a tree; each chop yields wood
  rockStone: 3,
  bushBerries: 3,
  woodPerChop: 1,
  stonePerChop: 1,
};

// Crafting and building. Every recipe spends one resource to answer a danger:
// wood becomes fire, fire becomes warmth and cooked food, food becomes health.
export const RECIPES = {
  campfire: {
    name: 'Campfire', key: '1', cost: { wood: 5, stone: 3 },
    desc: 'Light + warmth. Scares wolves. Cook meat here.',
    build: 'campfire',
  },
  shelter: {
    name: 'Shelter', key: '2', cost: { wood: 8, fiber: 4 },
    desc: 'Rest under cover: health slowly returns nearby.',
    build: 'shelter',
  },
  wall: {
    name: 'Palisade Wall', key: '3', cost: { wood: 4 },
    desc: 'Blocks a wolf charge. Place it between you and them.',
    build: 'wall',
  },
  torch: {
    name: 'Torch', key: '4', cost: { wood: 2, fiber: 1 },
    desc: 'Carry light into the dark. Wolves hate the flame.',
    build: 'torch',
  },
  spear: {
    name: 'Wooden Spear', key: '5', cost: { wood: 3, stone: 2 },
    desc: 'Long reach, heavy damage. Your best answer to wolves.',
    build: 'spear',
  },
  bandage: {
    name: 'Fiber Bandage', key: '6', cost: { fiber: 2 },
    desc: 'Restore 25 health right now.',
    build: 'bandage',
  },
};

export const ITEM_NAMES = {
  wood: 'Wood', stone: 'Stone', fiber: 'Fiber',
  berry: 'Berries', meat: 'Raw Meat', cooked: 'Cooked Meat',
};

export const QUESTS = [
  { id: 'gather', text: 'Gather 10 Wood  •  chop trees with LMB', check: (g) => g.stats.gatheredWood >= 10 },
  { id: 'fire', text: 'Build a Campfire  •  press B, then 1', check: (g) => g.stats.firesBuilt >= 1 },
  { id: 'shelter', text: 'Build a Shelter  •  press B, then 2', check: (g) => g.stats.sheltersBuilt >= 1 },
  { id: 'eat', text: 'Eat Berries  •  gather from bushes, press 4 to eat', check: (g) => g.stats.mealsEaten >= 1 },
  { id: 'night', text: 'Survive the first night  •  stay near your fire', check: (g) => g.day >= 2 },
  { id: 'hunt', text: 'Drive off or slay a wolf  •  spear or axe, LMB', check: (g) => g.stats.wolvesSlain >= 1 },
  { id: 'endure', text: 'Survive 5 days to win  •  the Vale tests you', check: (g) => g.day >= 6 },
];

export const WIN_DAY = 6; // dawn of day 6 = survived 5 full days

export const COLORS = {
  skyDay: 0x7ec0ee,
  skyDusk: 0xe88a4f,
  skyNight: 0x0b1026,
  fogDay: 0x9fc8e8,
  fogNight: 0x0d1428,
  sunDay: 0xfff2cf,
  sunNight: 0x8fa8ff,
  grass: 0x5da244,
  grassDry: 0x9aa84f,
  dirt: 0x8a6b48,
  rock: 0x8d8d94,
  water: 0x2f7fb8,
  wood: 0x7a5230,
  leaf: 0x4e8f3a,
  leafAutumn: 0xd07f2e,
  berry: 0xc23b4e,
  fire: 0xff9a2e,
};
