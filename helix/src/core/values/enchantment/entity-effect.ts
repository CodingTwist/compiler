import type { FunctionRef } from "../../function_ref";
import type { Block } from "../block";
import type { GameEvent } from "../game-event";
import { jsonKind, type Gate, type JsonValue } from "../json-value";
import {
  Particle,
  type DamageType,
  type EntityType,
  type MobEffect,
} from "../resource.generated";
import { SoundEvent } from "../sound";
import {
  stateProvider,
  type BlockStateProvider,
} from "../worldgen/block-state-provider";
import type { BlockPredicate } from "../worldgen/block-predicate";
import type { FloatProvider } from "../worldgen/float-provider";
import type { LevelBased } from "./level-based";

/** Acts on an entity, run as it and at it: the enchanted one, a victim, or a projectile. */
export type EntityEffect = JsonValue<"entity_effect">;

/** A sound, optionally heard only within `range` blocks. */
export type SoundRef =
  | SoundEvent
  | { readonly soundId: SoundEvent; readonly range?: number };

type Xyz = readonly [number, number, number];

/** What breaking blocks an explosion does: each but `NONE` and `TRIGGER` drops items under its own game rule. */
export const BlockInteraction = {
  NONE: "none",
  BLOCK: "block",
  MOB: "mob",
  TNT: "tnt",
  /** Presses buttons and the like, breaking nothing. */
  TRIGGER: "trigger",
} as const;
export type BlockInteraction =
  (typeof BlockInteraction)[keyof typeof BlockInteraction];

/** An explosion, such as the Wind Burst on a mace. Particles and sound default to a normal explosion's. */
export interface Explosion {
  readonly radius: LevelBased;
  readonly blockInteraction: BlockInteraction;
  /** Credits the enchanted item's user with the explosion. */
  readonly attributeToUser?: boolean;
  /** No damage without one. */
  readonly damageType?: DamageType;
  /** Blocks, or a tag, that stop the explosion. */
  readonly immuneBlocks?: Block | readonly Block[];
  /** Defaults to 1. */
  readonly knockbackMultiplier?: LevelBased;
  readonly offset?: Xyz;
  /** Places fire in the radius. */
  readonly createFire?: boolean;
  readonly smallParticle?: Particle;
  readonly largeParticle?: Particle;
  /** 1.21.9+. Particles from the blocks it hits, picked by weight. */
  readonly blockParticles?: readonly {
    weight: number;
    particle: Particle;
    scaling?: number;
    speed?: number;
  }[];
  readonly sound?: SoundRef;
}

/** Where particles start on one axis: at the entity, or anywhere in its hitbox, scaled and offset. */
export interface ParticlePosition {
  readonly type: "entity_position" | "in_bounding_box";
  readonly offset?: number;
  readonly scale?: number;
}

/** A particle's speed on one axis: `base`, plus the entity's own speed times `movementScale`. */
export interface ParticleVelocity {
  readonly base?: number;
  readonly movementScale?: number;
}

/** Places a block, optionally only where `predicate` matches. */
export interface ReplaceBlock {
  readonly blockState: BlockStateProvider;
  readonly offset?: Xyz;
  readonly predicate?: BlockPredicate;
  readonly triggerGameEvent?: GameEvent;
}

const make = jsonKind<"entity_effect">();
const since1_21_11: Gate = { since: "1.21.11" };
const ids = <T extends { render(): string }>(x: T | readonly T[]) =>
  Array.isArray(x) ? x.map((value) => value.render()) : (x as T).render();

/**
 * Each of vanilla's entity effects. Pass them to an enchantment's `hitBlock`, `postAttack`,
 * `tick`, `projectileSpawned`... Every one also works as a {@link LocationEffect}.
 */
export const EntityEffect = {
  /** Runs each in order. */
  allOf: (effects: readonly EntityEffect[]) => make("all_of", { effects }),
  /** One of `toApply`, picked at random, for a random duration (seconds) and amplifier in range. */
  applyMobEffect: (fields: {
    toApply: MobEffect | readonly MobEffect[];
    minDuration: LevelBased;
    maxDuration: LevelBased;
    minAmplifier: LevelBased;
    maxAmplifier: LevelBased;
  }) => make("apply_mob_effect", { ...fields, toApply: ids(fields.toApply) }),
  /** Damage between `minDamage` and `maxDamage`. */
  damageEntity: (fields: {
    damageType: DamageType;
    minDamage: LevelBased;
    maxDamage: LevelBased;
  }) => make("damage_entity", fields),
  /** Damages the enchanted item; negative repairs it. Not in creative. */
  changeItemDamage: (amount: LevelBased) =>
    make("change_item_damage", { amount }, { since: "1.21.2" }),
  /** Damages the enchanted item, before 1.21.2 renamed it `changeItemDamage`. */
  damageItem: (amount: LevelBased) =>
    make("damage_item", { amount }, { until: "1.21.2" }),
  explode: (x: Explosion) =>
    make(
      "explode",
      {
        ...x,
        immuneBlocks:
          x.immuneBlocks &&
          (Array.isArray(x.immuneBlocks)
            ? x.immuneBlocks.map((asCaller) => asCaller.baseId())
            : (x.immuneBlocks as Block).baseId()),
        smallParticle: x.smallParticle ?? Particle.EXPLOSION,
        largeParticle: x.largeParticle ?? Particle.EXPLOSION_EMITTER,
        sound: x.sound ?? SoundEvent.ENTITY_GENERIC_EXPLODE,
      },
      x.blockParticles ? { since: "1.21.9" } : {},
    ),
  /** Sets it on fire for `duration` seconds. Flame uses 100. */
  ignite: (duration: LevelBased) => make("ignite", { duration }),
  /** One sound, or from 1.21.11 one picked at random from a list. */
  playSound: (fields: {
    sound: SoundRef | readonly SoundRef[];
    volume: FloatProvider;
    pitch: FloatProvider;
  }) =>
    make("play_sound", fields, Array.isArray(fields.sound) ? { since: "1.21.11" } : {}),
  replaceBlock: (fields: ReplaceBlock) =>
    make("replace_block", { ...fields, blockState: stateProvider(fields.blockState) }),
  /** Places blocks in a cylinder `radius` wide and `height` tall. */
  replaceDisk: (fields: ReplaceBlock & { radius: LevelBased; height: LevelBased }) =>
    make("replace_disk", { ...fields, blockState: stateProvider(fields.blockState) }),
  /** Runs a function as it, at it. Fine for events; too costly to run every tick. */
  runFunction: (fn: FunctionRef) => make("run_function", { function: fn }),
  /** Sets block-state properties on the block at it, e.g. `{ lit: "true" }`. */
  setBlockProperties: (fields: {
    properties: Readonly<Record<string, string>>;
    offset?: Xyz;
    triggerGameEvent?: GameEvent;
  }) => make("set_block_properties", fields),
  spawnParticles: (fields: {
    particle: Particle;
    horizontalPosition: ParticlePosition;
    verticalPosition: ParticlePosition;
    horizontalVelocity: ParticleVelocity;
    verticalVelocity: ParticleVelocity;
    speed?: number;
  }) => make("spawn_particles", fields),
  /** Spawns an entity at it: one type, or one picked at random from a list or tag. */
  summonEntity: (fields: {
    entity: EntityType | readonly EntityType[];
    joinTeam?: boolean;
  }) => make("summon_entity", { ...fields, entity: ids(fields.entity) }),
  /** Pushes it along `direction` (left, up, forward), scaled per world axis, times `magnitude`. */
  applyImpulse: (fields: {
    direction: Xyz;
    coordinateScale: Xyz;
    magnitude: LevelBased;
  }) => make("apply_impulse", fields, since1_21_11),
  /** Adds hunger exhaustion to a player. */
  applyExhaustion: (amount: LevelBased) =>
    make("apply_exhaustion", { amount }, since1_21_11),
};
