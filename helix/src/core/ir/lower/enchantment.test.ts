import { describe, expect, it } from "vitest";
import { buildDatapack } from "../../codegen/codegen";
import { Datapack } from "../datapack";
import { v1_21_4, v26_3 } from "../../../versions/profiles";
import { Block } from "../../values/block";
import { Item } from "../../values/item";
import { Direction } from "../../values/enums";
import { Fluid } from "../../values/fluid";
import { GameEvent } from "../../values/game-event";
import { Id } from "../../values/id";
import { Dust } from "../../values/particle";
import { Predicate } from "../../values/predicate";
import {
  Attribute,
  DamageType,
  Enchantment,
  EntityType,
  MobEffect,
  Particle,
} from "../../values/resource.generated";
import { SoundEvent } from "../../values/sound";
import {
  EntityEffect,
  LevelBased,
  LocationEffect,
  ValueEffect,
} from "../../values/enchantment";
import {
  BlockPredicate,
  BlockStateProvider,
  FloatProvider,
  IntProvider,
  Noise,
  VerticalAnchor,
} from "../../values/worldgen";
import { dataJson } from "./data-json";

const json = (x: unknown) => dataJson(x, v26_3);

describe("enchantment values", () => {
  it.each<[string, unknown, unknown]>([
    [
      "level-based",
      LevelBased.linear(1, 0.5),
      { type: "minecraft:linear", base: 1, per_level_above_first: 0.5 },
    ],
    [
      "nested level-based",
      LevelBased.clamped(LevelBased.levelsSquared(1), 0, 9),
      {
        type: "minecraft:clamped",
        value: { type: "minecraft:levels_squared", added: 1 },
        min: 0,
        max: 9,
      },
    ],
    [
      "multiply's factor",
      ValueEffect.multiply(1.5),
      { type: "minecraft:multiply", factor: 1.5 },
    ],
    [
      "remove_binomial",
      ValueEffect.removeBinomial(0.5),
      { type: "minecraft:remove_binomial", chance: 0.5 },
    ],
    [
      "all_of",
      ValueEffect.allOf([
        ValueEffect.add(1),
        ValueEffect.set(LevelBased.lookup([1, 2], 3)),
      ]),
      {
        type: "minecraft:all_of",
        effects: [
          { type: "minecraft:add", value: 1 },
          {
            type: "minecraft:set",
            value: { type: "minecraft:lookup", values: [1, 2], fallback: 3 },
          },
        ],
      },
    ],
    [
      "summon_entity",
      EntityEffect.summonEntity({
        entity: [EntityType.PIG, EntityType.COW],
        joinTeam: true,
      }),
      {
        type: "minecraft:summon_entity",
        entity: ["minecraft:pig", "minecraft:cow"],
        join_team: true,
      },
    ],
    [
      "apply_mob_effect",
      EntityEffect.applyMobEffect({
        toApply: MobEffect.SLOWNESS,
        minDuration: 1,
        maxDuration: 3,
        minAmplifier: 0,
        maxAmplifier: 1,
      }),
      {
        type: "minecraft:apply_mob_effect",
        to_apply: "minecraft:slowness",
        min_duration: 1,
        max_duration: 3,
        min_amplifier: 0,
        max_amplifier: 1,
      },
    ],
    [
      "damage_entity",
      EntityEffect.damageEntity({
        damageType: DamageType.MAGIC,
        minDamage: 1,
        maxDamage: 2,
      }),
      {
        type: "minecraft:damage_entity",
        damage_type: "minecraft:magic",
        min_damage: 1,
        max_damage: 2,
      },
    ],
    [
      "play_sound with providers",
      EntityEffect.playSound({
        sound: { soundId: SoundEvent.ENTITY_PIG_AMBIENT, range: 8 },
        volume: 1,
        pitch: FloatProvider.uniform(0.8, 1.2),
      }),
      {
        type: "minecraft:play_sound",
        sound: { sound_id: "minecraft:entity.pig.ambient", range: 8 },
        volume: 1,
        pitch: {
          type: "minecraft:uniform",
          min_inclusive: 0.8,
          max_exclusive: 1.2,
        },
      },
    ],
    [
      "replace_disk with a block and a predicate",
      EntityEffect.replaceDisk({
        blockState: Block.FROSTED_ICE,
        predicate: BlockPredicate.allOf([
          BlockPredicate.matchingFluids({ fluids: Fluid.WATER }),
          BlockPredicate.matchingBlockTag({
            tag: Block.tag("minecraft:ice"),
            offset: [0, 1, 0],
          }),
        ]),
        radius: LevelBased.clamped(LevelBased.linear(3, 1), 0, 16),
        height: 1,
        triggerGameEvent: GameEvent.BLOCK_PLACE,
      }),
      {
        type: "minecraft:replace_disk",
        block_state: {
          type: "minecraft:simple",
          state: { id: "minecraft:frosted_ice" },
        },
        predicate: {
          type: "minecraft:all_of",
          predicates: [
            { type: "minecraft:matching_fluids", fluids: "minecraft:water" },
            {
              type: "minecraft:matching_block_tag",
              tag: "minecraft:ice",
              offset: [0, 1, 0],
            },
          ],
        },
        radius: {
          type: "minecraft:clamped",
          value: {
            type: "minecraft:linear",
            base: 3,
            per_level_above_first: 1,
          },
          min: 0,
          max: 16,
        },
        height: 1,
        trigger_game_event: "minecraft:block_place",
      },
    ],
    [
      "spawn_particles with options",
      EntityEffect.spawnParticles({
        particle: Dust(0xff0000, 2),
        horizontalPosition: { type: "in_bounding_box" },
        verticalPosition: { type: "entity_position", offset: 0.5 },
        horizontalVelocity: { movementScale: -1 },
        verticalVelocity: {},
      }),
      {
        type: "minecraft:spawn_particles",
        particle: { type: "minecraft:dust", color: [1, 0, 0], scale: 2 },
        horizontal_position: { type: "in_bounding_box" },
        vertical_position: { type: "entity_position", offset: 0.5 },
        horizontal_velocity: { movement_scale: -1 },
        vertical_velocity: {},
      },
    ],
    [
      "explode fills in vanilla's particles and sound",
      EntityEffect.explode({
        radius: 2,
        blockInteraction: "none",
        immuneBlocks: Block.OBSIDIAN,
      }),
      {
        type: "minecraft:explode",
        radius: 2,
        block_interaction: "none",
        immune_blocks: "minecraft:obsidian",
        small_particle: { type: "minecraft:explosion" },
        large_particle: { type: "minecraft:explosion_emitter" },
        sound: "minecraft:entity.generic.explode",
      },
    ],
    [
      "location attribute",
      LocationEffect.attribute({
        attribute: Attribute.MOVEMENT_SPEED,
        id: Id("test:boost"),
        amount: 0.1,
        operation: "add_multiplied_base",
      }),
      {
        type: "minecraft:attribute",
        attribute: "minecraft:movement_speed",
        id: "test:boost",
        amount: 0.1,
        operation: "add_multiplied_base",
      },
    ],
    [
      "weighted provider and int provider",
      BlockStateProvider.randomizedInt({
        property: "age",
        values: IntProvider.uniform(0, 3),
        source: Block.WHEAT,
      }),
      {
        type: "minecraft:randomized_int",
        property: "age",
        values: {
          type: "minecraft:uniform",
          min_inclusive: 0,
          max_inclusive: 3,
        },
        source: { type: "minecraft:simple", state: { id: "minecraft:wheat" } },
      },
    ],
    [
      "height range",
      BlockPredicate.heightRange({
        minInclusive: VerticalAnchor.aboveBottom(4),
        maxInclusive: VerticalAnchor.absolute(64),
      }),
      {
        type: "minecraft:height_range",
        min_inclusive: { above_bottom: 4 },
        max_inclusive: { absolute: 64 },
      },
    ],
    [
      "rotated provider takes a direction on 26.3",
      BlockStateProvider.rotated(Block.OAK_LOG, Direction.UP),
      {
        type: "minecraft:rotated",
        state: { type: "minecraft:simple", state: { id: "minecraft:oak_log" } },
        direction: "up",
      },
    ],
  ])("%s", (_, value, expected) => expect(json(value)).toEqual(expected));

  it("keeps the old noise format's camelCase keys", () => {
    expect(dataJson(Noise.legacy(-7, [1, 1]), v1_21_4)).toEqual({
      firstOctave: -7,
      amplitudes: [1, 1],
    });
    expect(json(Noise.of({ baseOctave: -7, octaveCount: 2 }))).toEqual({
      base_octave: -7,
      octave_count: 2,
    });
  });

  it.each<[string, unknown]>([
    ["exponential", ValueEffect.exponential(2, 2)],
    [
      "apply_impulse",
      EntityEffect.applyImpulse({
        direction: [0, 1, 0],
        coordinateScale: [1, 1, 1],
        magnitude: 1,
      }),
    ],
    [
      "a list of sounds",
      EntityEffect.playSound({
        sound: [SoundEvent.ENTITY_PIG_AMBIENT],
        volume: 1,
        pitch: 1,
      }),
    ],
    ["the 26.3 noise format", Noise.of({ baseOctave: 0 })],
    [
      "a rotated provider with a direction",
      BlockStateProvider.rotated(Block.OAK_LOG, Direction.UP),
    ],
  ])("throws for %s on a version without it", (_, value) =>
    expect(() => dataJson(value, v1_21_4)).toThrow(/1\.21\.11|26\.3/),
  );

  it("names block-state providers as each version does", () => {
    expect(
      dataJson(
        BlockStateProvider.weighted([{ weight: 1, data: Block.STONE }]),
        v1_21_4,
      ),
    ).toMatchObject({ type: "minecraft:weighted_state_provider" });
    expect(
      json(BlockStateProvider.weighted([{ weight: 1, data: Block.STONE }])),
    ).toMatchObject({ type: "minecraft:weighted" });
  });

  it("throws for an effect vanilla removed", () => {
    expect(() => dataJson(EntityEffect.damageItem(1), v26_3)).toThrow(
      /gone from 1\.21\.2/,
    );
  });
});

describe("enchantment files", () => {
  const emitted = (dp: Datapack, name: string) =>
    JSON.parse(
      buildDatapack(dp).get(`data/testpack/enchantment/${name}.json`)!,
    );

  it("writes every field and component in vanilla's form", () => {
    const dp = new Datapack("testpack", v26_3);
    const spent = dp.createFunction("spent").build((asCaller) => asCaller.say("hi"));
    const id = dp.enchantment("scope", {
      description: "Scope",
      supportedItems: [Item.CROSSBOW, Item.BOW],
      primaryItems: Item.CROSSBOW,
      exclusiveSet: Enchantment("#minecraft:exclusive_set/damage"),
      slots: ["mainhand", "offhand"],
      maxCost: { base: 10, perLevelAboveFirst: 5 },
      effects: {
        damage: [
          {
            effect: ValueEffect.add(2),
            requirements: Predicate.randomChance(0.5),
          },
        ],
        crossbowChargeTime: ValueEffect.set(3600),
        hitBlock: [{ effect: EntityEffect.runFunction(spent) }],
        postAttack: [
          {
            enchanted: "attacker",
            affected: "victim",
            effect: EntityEffect.ignite(5),
          },
        ],
        damageImmunity: [{ requirements: Predicate.randomChance(1) }],
        preventEquipmentDrop: true,
        tridentSound: [SoundEvent.ITEM_TRIDENT_THROW],
        postPiercingAttack: [{ effect: EntityEffect.applyExhaustion(1) }],
      },
    });
    expect(id.render()).toBe("testpack:scope");
    expect(emitted(dp, "scope")).toEqual({
      description: "Scope",
      supported_items: ["minecraft:crossbow", "minecraft:bow"],
      primary_items: "minecraft:crossbow",
      exclusive_set: "#minecraft:exclusive_set/damage",
      weight: 1,
      max_level: 1,
      min_cost: { base: 1, per_level_above_first: 0 },
      max_cost: { base: 10, per_level_above_first: 5 },
      anvil_cost: 1,
      slots: ["mainhand", "offhand"],
      effects: {
        "minecraft:damage": [
          {
            effect: { type: "minecraft:add", value: 2 },
            requirements: { type: "minecraft:random_chance", chance: 0.5 },
          },
        ],
        "minecraft:crossbow_charge_time": {
          type: "minecraft:set",
          value: 3600,
        },
        "minecraft:hit_block": [
          {
            effect: {
              type: "minecraft:run_function",
              function: spent.render(),
            },
          },
        ],
        "minecraft:post_attack": [
          {
            enchanted: "attacker",
            affected: "victim",
            effect: { type: "minecraft:ignite", duration: 5 },
          },
        ],
        "minecraft:damage_immunity": [
          {
            requirements: { type: "minecraft:random_chance", chance: 1 },
            effect: {},
          },
        ],
        "minecraft:prevent_equipment_drop": {},
        "minecraft:trident_sound": ["minecraft:item.trident.throw"],
        "minecraft:post_piercing_attack": [
          { effect: { type: "minecraft:apply_exhaustion", amount: 1 } },
        ],
      },
    });
  });

  it("throws for a component the version lacks", () => {
    const dp = new Datapack("testpack", v1_21_4);
    dp.enchantment("x", {
      description: "X",
      supportedItems: Item.TRIDENT,
      slots: ["mainhand"],
      effects: { postPiercingAttack: [] },
    });
    expect(() => buildDatapack(dp)).toThrow(
      /postPiercingAttack isn't supported until Minecraft 1\.21\.11/,
    );
  });

  it("uses a particle id as a {type} object", () => {
    expect(json(Particle.FLAME)).toEqual({ type: "minecraft:flame" });
  });
});
