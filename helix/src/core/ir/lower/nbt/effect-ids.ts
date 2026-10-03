// Numeric mob effect ids, for NBT on versions before 1.20.2.

/**
 * Numeric effect ids used before 1.20.2, by effect name.
 * ponytail: 1.19 and older need a byte; add the cast if helix supports them.
 */
export const LEGACY_EFFECT_IDS: Readonly<Record<string, number>> = {
  speed: 1,
  slowness: 2,
  haste: 3,
  mining_fatigue: 4,
  strength: 5,
  instant_health: 6,
  instant_damage: 7,
  jump_boost: 8,
  nausea: 9,
  regeneration: 10,
  resistance: 11,
  fire_resistance: 12,
  water_breathing: 13,
  invisibility: 14,
  blindness: 15,
  night_vision: 16,
  hunger: 17,
  weakness: 18,
  poison: 19,
  wither: 20,
  health_boost: 21,
  absorption: 22,
  saturation: 23,
  glowing: 24,
  levitation: 25,
  luck: 26,
  unluck: 27,
  slow_falling: 28,
  conduit_power: 29,
  dolphins_grace: 30,
  bad_omen: 31,
  hero_of_the_village: 32,
  darkness: 33,
};
