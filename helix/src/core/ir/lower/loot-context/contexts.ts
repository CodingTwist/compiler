// Loot-context params each command context allows, from the 26.4 `loot_context_requirements.json`
// report. mcmeta doesn't ship that report, so it is copied here; refresh it on each Minecraft update.
import type { LootParam } from "./params";

/** Allowed params per command context. */
export const COMMAND_CONTEXTS = {
  "minecraft:command_compute_default": ["origin", "this_entity"],
  "minecraft:command_compute_entity": [
    "origin",
    "this_entity",
    "target_entity",
  ],
  "minecraft:command_compute_position": [
    "origin",
    "block_entity",
    "this_entity",
    "block_state",
  ],
  "minecraft:command_modifier": ["origin", "this_entity"],
  "minecraft:command_predicate": ["origin", "this_entity"],
  "minecraft:command_slot_source": ["origin", "this_entity", "container"],
} as const satisfies Record<string, readonly LootParam[]>;

/** A command context id with known params. */
export type CommandContext = keyof typeof COMMAND_CONTEXTS;
