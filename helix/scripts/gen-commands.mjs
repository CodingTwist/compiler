/**
 * Generate one fluent command file per Minecraft command from a version's
 * Brigadier command tree.
 *
 * For each command `C` it writes src/core/commands/<c>.ts containing:
 *   - <C>Node      a typed AST node (`type = "<c>"`, carries CommandPart[])
 *   - <C>Builder   a fluent builder: one method per literal sub-command branch,
 *                  each mutating the node by reference (no terminal call)
 *   - <C>Handler   a per-command handler that validates/renders the node's parts
 *                  against whatever version the datapack targets
 *   - prototype augmentation installing `ctx.<c>()` on FunctionContext
 *
 * and rewrites src/core/commands/index.ts to import every command (running its
 * augmentation) and collect the handlers.
 *
 *   node scripts/gen-commands.mjs            # use newest fetched data
 *   node scripts/gen-commands.mjs 26_2.json  # use a specific data file
 *
 * Per-version correctness comes from the command tree at codegen time, not from
 * this script -- the generated builders are just authoring convenience. Commands
 * with bespoke frontends elsewhere (say, give, execute, ...) are skipped, and
 * commands hand-refined inside src/core/commands are preserved (not overwritten).
 */
import fs from "fs";
import path from "path";
import { CONCEPT_REGISTRIES, idsConstName } from "./concept-registries.mjs";
import { COMMAND_SUMMARIES } from "./command-summaries.mjs";

const DATA_DIR = path.join("src", "versions", "data");
const OUT_DIR = path.join("src", "core", "commands");
const VALUES_DIR = path.join("src", "core", "values");

// Commands with a bespoke, hand-written frontend OUTSIDE src/core/commands
// (their own ctx.<method> on the context chain). Don't generate or barrel these.
const HAND_WRITTEN_ELSEWHERE = new Set([
  "say",
  "tellraw",
  "give",
  "clear",
  "trigger",
  "random",
  "function",
  "execute",
  "scoreboard",
  // Selector handles: sel.tags, sel.effects, sel.gamemode, sel.recipes, sel.xp, sel.rotation,
  // sel.pos, sel.vehicle, sel.health, sel.kill.
  "tag",
  "effect",
  "gamemode",
  "recipe",
  "experience",
  "rotate",
  "teleport",
  "ride",
  "damage",
  "kill",
]);

// Server-console commands: legal in a function, but nothing a datapack can
// usefully do with them (moderation, save/publish control, profiling, chat).
// Generating them cost ~1100 lines of surface nobody calls, so they're skipped.
const CONSOLE_ONLY = new Set([
  "ban",
  "ban-ip",
  "banlist",
  "pardon",
  "pardon-ip",
  "op",
  "deop",
  "kick",
  "whitelist",
  "publish",
  "unpublish",
  "save-all",
  "save-off",
  "save-on",
  "stop",
  "seed",
  "list",
  "help",
  "jfr",
  "perf",
  "debug",
  "transfer",
  "setidletimeout",
  "spectate",
  "me",
  "msg",
  "teammsg",
]);

// Commands whose src/core/commands/<c>.ts (or <c>/ folder) is hand-refined: keep it as-is
// (don't overwrite) but still import/register it in the barrel.
const HAND_REFINED = new Set([
  "setblock",
  "data",
  "stopsound",
  "summon",
  "particle",
  "playsound",
]);

// What each generated command can do to entities (an \`Effect\` member), which output
// passes such as execute grouping rely on. Generation fails for a command missing here, so
// a new one gets classified. When unsure, pick MOVES: it only costs an optimisation.
const EFFECTS = {
  NONE: [
    "bossbar",
    "compute",
    "dialog",
    "fetchprofile",
    "locate",
    "particle",
    "playsound",
    "posteffect",
    "return",
    "schedule",
    "stopwatch",
    "time",
    "title",
    "weather",
  ],
  EDITS: [
    "attribute",
    "clear",
    "clone",
    "defaultgamemode",
    "enchant",
    "experience",
    "fill",
    "fillbiome",
    "forceload",
    "gamemode",
    "gamerule",
    "item",
    "loot",
    "place",
    "recipe",
    "setworldspawn",
    "spawnpoint",
    "swing",
    "tag",
    "team",
    "tick",
    "waypoint",
    "worldborder",
  ],
  MOVES: [
    // Runs reward functions straight away.
    "advancement",
    // Can kill: instant damage, damage, or peaceful removing hostile mobs.
    "effect",
    "damage",
    "difficulty",
    // Reload or run arbitrary functions and tests.
    "datapack",
    "reload",
    "test",
    "kill",
    "ride",
    "rotate",
    "spreadplayers",
    "teleport",
  ],
};
const EFFECT_OF = new Map(
  Object.entries(EFFECTS).flatMap(([effect, cmds]) =>
    cmds.map((c) => [c, effect]),
  ),
);

// Commands that return from their function.
const EXITS = new Set(["return"]);

// Commands that act only on the entities and blocks their arguments name, so they're local
// when every argument is `@s`. Leave out anything with output or shared state.
const LOCAL = new Set([
  "attribute",
  "clear",
  "enchant",
  "experience",
  "item",
  "tag",
]);

// Commands that change nothing but blocks at their position arguments (or nothing at all),
// so they're placed when every position is relative.
const PLACED = new Set(["fill", "particle", "playsound"]);

/** The \`new TreeCommandNode(...)\` arguments for \`cmd\`. */
function nodeArgs(cmd) {
  const effect = EFFECT_OF.get(cmd);
  if (!effect) throw new Error(`gen-commands: add "${cmd}" to EFFECTS`);
  const flags = `${EXITS.has(cmd) ? ", exits: true" : ""}${LOCAL.has(cmd) ? ", local: true" : ""}${PLACED.has(cmd) ? ", placed: true" : ""}`;
  return `"${cmd}", { effect: Effect.${effect}${flags} }`;
}

// Hand-refined files that register their own handler (their node isn't a plain
// TreeCommandNode, so the shared tree handler can't render it).
const HAND_REFINED_HANDLERS = ["data", "setblock"];

// Hand-written sugar/semantic handlers that live in src/core/commands but are
// NOT generated from the command tree (their nodes are emitted by the frontend,
// not 1:1 vanilla commands). The barrel imports + registers them; it never
// generates or overwrites these files.
const EXTRA_HANDLERS = [
  { module: "saycommand", cls: "SayCommand" },
  { module: "scoreboard", cls: "ScoreboardCommand" },
  { module: "score-expr", cls: "ScoreExprCommand" },
  { module: "tellraw", cls: "TellrawCommand" },
  { module: "give", cls: "PlayerGiveCommand" },
  { module: "trigger", cls: "TriggerCommand" },
  { module: "random", cls: "RandomCommand" },
  { module: "function", cls: "FunctionCommand" },
  { module: "function", cls: "FunctionTagCallCommand" },
  { module: "macro", cls: "MacroCallCommand" },
  { module: "selector", cls: "SelectorCommand" },
  { module: "data_op", cls: "DataOpCommand" },
  { module: "if", cls: "IfHandler" },
  { module: "execute_as", cls: "ExecuteAsHandler" },
  { module: "execute", cls: "ExecuteHandler" },
  { module: "execute", cls: "ReturnRunHandler" },
  { module: "entity_guard", cls: "EntityGuardHandler" },
  { module: "near_guard", cls: "NearGuardHandler" },
  { module: "native", cls: "NativeCallHandler" },
  { module: "loop", cls: "LoopHandler" },
  { module: "wait", cls: "WaitHandler" },
];

// Hand-written modules that install `ctx.<method>` augmentations but register no
// handler of their own (their nodes are plain TreeCommandNodes). The barrel only
// has to re-export them so the augmentation reaches consumers' .d.ts.
const AUGMENT_ONLY = ["allow", "local", "ref"];

// FunctionContext members a generated `ctx.<method>()` must never shadow.
const RESERVED_ENTRY = new Set([
  "version",
  "emit",
  "call",
  "createChildFunction",
  "newChild",
  "if",
  "ref",
  "setModifier",
  "say",
  "tellraw",
  "give",
  "trigger",
  "random",
  "objective",
  "scoreInit",
  "scoreSet",
  "scoreAdd",
  "scoreSetScore",
  "scoreEnable",
]);

// Brigadier parser id -> the concept type a builder argument MUST accept.
// `ident` is the type name to import (null = a built-in primitive, no import);
// `source` is which module exports it. `type` is the full annotation written.
// Concept slots are OBJECT-ONLY by design (see PHILOSOPHY.md, Principle 1): no
// `| string` / `| number` escape hatch - the author must pass the real concept
// so the compiler can render it version-aware. Only genuine brigadier
// primitives (bool/number/string) stay primitive.
const V = (ident) => ({ ident, source: "values", type: ident });
const F = (ident) => ({ ident, source: "frontend", type: ident });
const P = (type) => ({ ident: null, source: null, type });
// A registry-backed resource concept: a named, branded `ResourceId<registry>`
// (e.g. `Biome`, `Enchantment`). `registry` is recorded so the named type +
// factory get generated into values/resource.generated.ts.
const R = (ident, registry) => ({
  ident,
  source: "values",
  type: ident,
  registry,
});

// PascalCase the leaf of a registry id: "minecraft:worldgen/biome" -> "Biome",
// "minecraft:mob_effect" -> "MobEffect".
const deriveResourceType = (registry) =>
  registry
    .replace(/^minecraft:/, "")
    .replace(/^.*\//, "")
    .split(/[_/]/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join("");

// Resource-family parsers: the concept is "an entry of some registry". WHICH
// registry (and thus the TS type) comes from the arg's `properties.registry`.
// Without a registry they fall back to the generic `Id`.
const RESOURCE_PARSERS = new Set([
  "minecraft:resource",
  "minecraft:resource_key",
  "minecraft:resource_or_tag",
  "minecraft:resource_or_tag_key",
  "minecraft:resource_selector",
]);

// Every named resource type used, collected during rendering -> emitted as
// `export type X = ResourceId<"registry">` + factory in resource.generated.ts.
const RESOURCE_TYPES = new Map(); // ident -> registry id

// Resource types that must exist even when no GENERATED command argument names
// their registry - because a HAND_REFINED / HAND_WRITTEN_ELSEWHERE file (or the
// value layer) imports them. Without this they silently vanish from
// resource.generated.ts on the next run: `summon` is hand-refined, so nothing
// generated mentions minecraft:entity_type, and `EntityType` - used by
// selector.type(), biome spawners and entity-nbt - disappears from the public API.
const EXTRA_RESOURCE_TYPES = {
  EntityType: "minecraft:entity_type",
  // `particle` is hand-refined.
  Particle: "minecraft:particle_type",
  // `recipe` is hand-refined.
  Recipe: "minecraft:recipe",
  // `effect` is hand-written as sel.effects.
  MobEffect: "minecraft:mob_effect",
  // Typed NBT fields and item components take these; no command does.
  VillagerProfession: "minecraft:villager_profession",
  VillagerType: "minecraft:villager_type",
  // Not `Potion`: that's the thrown-potion entity factory.
  PotionType: "minecraft:potion",
  PaintingVariant: "minecraft:painting_variant",
  DataComponentType: "minecraft:data_component_type",
  LootTable: "minecraft:loot_table",
};

// Pick the concept type for an argument, considering registry properties.
const argType = (parser, properties) => {
  if (RESOURCE_PARSERS.has(parser) && properties?.registry) {
    const ident = deriveResourceType(properties.registry);
    return {
      ident,
      source: "values",
      type: ident,
      registry: properties.registry,
    };
  }
  const t = PARSERS[parser] ?? P("string");
  return t;
};

const PARSERS = {
  "brigadier:bool": P("boolean"),
  "brigadier:integer": P("number"),
  "brigadier:long": P("number"),
  "brigadier:float": P("number"),
  "brigadier:double": P("number"),
  "brigadier:string": P("string"),

  "minecraft:block_pos": V("Pos"),
  "minecraft:vec3": V("Pos"),
  "minecraft:vec2": V("Pos"),
  "minecraft:column_pos": V("Pos"),
  "minecraft:rotation": V("Pos"),

  "minecraft:block_state": V("Block"),
  "minecraft:block_predicate": V("Block"),

  "minecraft:item_stack": V("ItemLike"),
  "minecraft:item_predicate": V("ItemLike"),

  "minecraft:entity": F("Selector"),
  "minecraft:game_profile": F("Selector"),
  "minecraft:score_holder": F("Selector"),

  // Generic / registry-family fallbacks (used only when no properties.registry).
  "minecraft:resource_location": V("Id"),
  "minecraft:resource": V("Id"),
  "minecraft:resource_key": V("Id"),
  "minecraft:resource_or_tag": V("Id"),
  "minecraft:resource_or_tag_key": V("Id"),
  "minecraft:resource_selector": V("Id"),
  // Dedicated id parsers -> their own named, branded resource types.
  "minecraft:dimension": R("Dimension", "minecraft:dimension"),
  "minecraft:particle": R("Particle", "minecraft:particle_type"),
  "minecraft:loot_table": R("LootTable", "minecraft:loot_table"),
  "minecraft:loot_modifier": R("LootModifier", "minecraft:loot_modifier"),
  "minecraft:loot_predicate": R("LootPredicate", "minecraft:predicate"),
  // A FunctionRef renders as its id, so commands take one directly.
  "minecraft:function": {
    ...R("FunctionId", "minecraft:function"),
    type: "FunctionId | FunctionRef",
    ref: true,
  },
  "minecraft:dialog": R("Dialog", "minecraft:dialog"),
  "minecraft:heightmap": R("Heightmap", "minecraft:heightmap"),

  "minecraft:int_range": V("NumRange"),
  "minecraft:float_range": V("NumRange"),

  "minecraft:nbt_tag": V("Nbt"),
  "minecraft:nbt_compound_tag": V("Nbt"),
  "minecraft:nbt_path": V("NbtPath"),

  "minecraft:time": V("Time"),
  "minecraft:component": V("Component"),
  "minecraft:style": V("Component"),

  "minecraft:gamemode": V("Gamemode"),
  "minecraft:entity_anchor": V("EntityAnchor"),
  "minecraft:operation": V("ScoreboardOperation"),
  "minecraft:template_rotation": V("TemplateRotation"),
  "minecraft:template_mirror": V("TemplateMirror"),
  "minecraft:message": V("Message"),
  "minecraft:swizzle": V("Swizzle"),
  "minecraft:item_slot": V("ItemSlot"),
  "minecraft:item_slots": V("ItemSlot"),
  "minecraft:scoreboard_slot": V("ScoreboardSlot"),
  "minecraft:objective": V("Objective"),
  "minecraft:objective_criteria": V("ObjectiveCriteria"),
  "minecraft:team": V("Team"),
  "minecraft:team_color": V("TeamColor"),
  "minecraft:hex_color": V("HexColor"),
  "minecraft:uuid": V("Uuid"),

  // 26.3 renamed/split several parsers. Without these they fall back to `string`
  // and a typed slot silently becomes a stringly one (and `ConfiguredFeature`
  // vanishes from resource.generated.ts, since nothing else names that registry).
  "minecraft:feature": R(
    "ConfiguredFeature",
    "minecraft:worldgen/configured_feature",
  ),
  "minecraft:slot_source": V("ItemSlot"), // successor to `item_slot`/`item_slots`
  "minecraft:swing_animation": V("SwingAnimation"),

  // 26.3+ `/compute`: a recursive expression tree, not a number. Named for the
  // `context_*_provider` registry it comes from - the sibling `int_provider_type`
  // registry (loot-function.ts's NumberProvider) is a DIFFERENT vocabulary.
  "minecraft:context_int_provider": V("ContextIntProvider"),
  "minecraft:context_float_provider": V("ContextFloatProvider"),
};

// Per-command argument overrides, keyed "<command>.<argName>". The command tree
// types these slots as a bare resource_location, but helix has a branded type for
// the registry they actually name - so `playsound` takes `SoundEvent.ENTITY_...`
// and a typo fails to compile, the same as every other concept slot.
const ARG_OVERRIDES = {
  "playsound.sound": V("SoundEvent"),
  "place.template": V("Template"),
  "posteffect.posteffect": V("PostEffect"),
  // (`stopsound` and `playsound` are HAND_REFINED, so their own files carry the same type.)
};

const RESERVED = new Set([
  "break",
  "case",
  "catch",
  "class",
  "const",
  "continue",
  "debugger",
  "default",
  "delete",
  "do",
  "else",
  "enum",
  "export",
  "extends",
  "false",
  "finally",
  "for",
  "function",
  "if",
  "import",
  "in",
  "instanceof",
  "new",
  "null",
  "return",
  "super",
  "switch",
  "this",
  "throw",
  "true",
  "try",
  "typeof",
  "var",
  "void",
  "while",
  "with",
  "yield",
  "let",
  "static",
]);

function pickDataFile(arg) {
  if (arg) return path.join(DATA_DIR, arg);
  const files = fs
    .readdirSync(DATA_DIR)
    .filter((f) => f.endsWith(".json"))
    .map((f) => {
      const d = JSON.parse(fs.readFileSync(path.join(DATA_DIR, f), "utf-8"));
      return { f, dataVersion: d.dataVersion ?? 0 };
    })
    .sort((a, b) => b.dataVersion - a.dataVersion);
  if (files.length === 0) {
    throw new Error(
      `No data in ${DATA_DIR}; run "node scripts/versions.mjs sync" first.`,
    );
  }
  return path.join(DATA_DIR, files[0].f);
}

const cap = (w) => w[0].toUpperCase() + w.slice(1);

/** lower-camelCase from a list of raw parts (used for method names). */
function camel(parts) {
  const words = parts
    .join("_")
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .split("_")
    .filter(Boolean);
  let name = words.map((w, i) => (i === 0 ? w : cap(w))).join("");
  if (/^[0-9]/.test(name)) name = "_" + name;
  if (RESERVED.has(name)) name = name + "_";
  return name;
}

/** PascalCase type prefix from a command name. */
const pascal = (cmd) =>
  cmd
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .split("_")
    .filter(Boolean)
    .map(cap)
    .join("");

function paramIdent(name, used) {
  let id = name.replace(/[^a-zA-Z0-9_$]/g, "_");
  if (/^[0-9]/.test(id)) id = "_" + id;
  if (RESERVED.has(id)) id = id + "_";
  let candidate = id;
  let n = 2;
  while (used.has(candidate)) candidate = `${id}${n++}`;
  used.add(candidate);
  return candidate;
}

/** Collect every executable root->node template (ordered literal/arg segments). */
function collectEndpoints(node, initial) {
  const endpoints = [];
  const walk = (n, segs) => {
    if (n.executable) endpoints.push(segs);
    for (const [key, child] of Object.entries(n.children ?? {})) {
      const seg =
        child.type === "literal"
          ? { kind: "lit", value: key }
          : {
              kind: "arg",
              name: key,
              parser: child.parser,
              properties: child.properties,
            };
      walk(child, segs.concat(seg));
    }
  };
  walk(node, initial);
  return endpoints;
}

/**
 * Group endpoints by their literal sequence; within a group trailing args
 * become optional. Returns { litSuffix: string[], args: {name,optional}[] }.
 * `litSuffix` excludes the leading command literal.
 */
function groupMethods(endpoints, cmd) {
  const groups = new Map();
  for (const segs of endpoints) {
    const lits = segs.filter((s) => s.kind === "lit").map((s) => s.value);
    const key = lits.join(" ");
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(segs);
  }

  const out = [];
  for (const [, members] of groups) {
    const canonical = members.reduce((a, b) => (b.length > a.length ? b : a));
    const requiredArgs = Math.min(
      ...members.map((m) => m.filter((s) => s.kind === "arg").length),
    );
    // Keep the canonical segment ORDER (literals and args can interleave, e.g.
    // `setblock <pos> <block> keep` puts the mode literal AFTER the args). Args
    // beyond the shortest member's count are optional (always trailing).
    let i = 0;
    const segments = canonical.map((s) =>
      s.kind === "lit"
        ? { kind: "lit", value: s.value }
        : {
            kind: "arg",
            name: s.name,
            parser: s.parser,
            properties: s.properties,
            optional: i++ >= requiredArgs,
          },
    );
    const litSuffix = segments
      .filter((s) => s.kind === "lit")
      .map((s) => s.value)
      .slice(1); // drop the leading command literal
    out.push({ litSuffix, segments });
  }
  return out;
}

/**
 * Walk a group's ordered segments, assigning a param to each arg and a part
 * expression to each segment. Required parts (literals + required args) keep
 * their position; optional args are always trailing, so they're appended after.
 */
function planSegments(cmd, segments, forceOptional, imports) {
  const used = new Set();
  const params = [];
  const typed = []; // { id, type, optional }, for the `@s` default below
  const requiredParts = []; // part expressions, in order
  const optionalArgs = []; // { id, part } appended (guarded) after the required parts
  for (const seg of segments) {
    if (seg.kind === "lit") {
      requiredParts.push(`litPart(${JSON.stringify(seg.value)})`);
      continue;
    }
    const id = paramIdent(seg.name, used);
    const optional = forceOptional || seg.optional;
    const t =
      ARG_OVERRIDES[`${cmd}.${seg.name}`] ??
      argType(seg.parser, seg.properties);
    if (t.ident && t.source) imports[t.source].add(t.ident);
    if (t.ref) imports.frontend.add("FunctionRef");
    if (t.registry) RESOURCE_TYPES.set(t.ident, t.registry);
    params.push(`${id}${optional ? "?" : ""}: ${t.type}`);
    typed.push({ id, type: t.type, optional });
    // A multi-target selector here fails to parse and breaks the whole function.
    const oneEntity =
      seg.parser === "minecraft:entity" && seg.properties?.amount === "single";
    if (oneEntity) imports.frontend.add("single");
    // An item predicate keeps its sub-predicates, which a plain item drops as a stack.
    const isPredicate = seg.parser === "minecraft:item_predicate";
    if (isPredicate) imports.values.add("ItemPredicateArg").add("asItem");
    const part = oneEntity
      ? `argPart(single(${id}, ${JSON.stringify(cmd)}))`
      : isPredicate
        ? `argPart(new ItemPredicateArg(asItem(${id})))`
        : `argPart(${id})`;
    if (optional) optionalArgs.push({ id, part });
    else requiredParts.push(part);
  }
  return { params: params.join(", "), typed, requiredParts, optionalArgs };
}

/**
 * Whether the leading target can be left out to mean `@s`.
 * Not when the next arg is also a selector, since one selector would be ambiguous.
 */
const selfDefault = (typed) =>
  typed[0]?.type === "Selector" &&
  !typed[0].optional &&
  typed[1]?.type !== "Selector";

/** Every supported version's command tree, oldest first, for the hovers' version notes. */
const VERSION_TREES = fs
  .readdirSync(DATA_DIR)
  .filter((f) => f.endsWith(".json"))
  .map((f) => JSON.parse(fs.readFileSync(path.join(DATA_DIR, f), "utf-8")))
  .sort((a, b) => a.dataVersion - b.dataVersion)
  .map((d) => ({ id: d.id, root: d.commands }));

/** Whether `segs` is a path in `node`; args match any argument child, since names drift. */
function hasPath(node, segs, i = 0) {
  if (i === segs.length) return true;
  const s = segs[i];
  if (s.kind === "lit") {
    const c = node.children?.[s.value];
    return c?.type === "literal" && hasPath(c, segs, i + 1);
  }
  return Object.values(node.children ?? {}).some(
    (c) => c.type === "argument" && hasPath(c, segs, i + 1),
  );
}

/** "Not in 1.20.1, 1.20.4." for a path some supported version lacks, else "". */
function availability(segs) {
  const missing = VERSION_TREES.filter((v) => !hasPath(v.root, segs)).map(
    (v) => v.id,
  );
  return missing.length ? `Not in ${missing.join(", ")}.` : "";
}

/** The vanilla syntax line, e.g. `effect give <targets> <effect> [seconds]`. */
const syntax = (segs, forceOptional) =>
  segs
    .map((s) =>
      s.kind === "lit"
        ? s.value
        : forceOptional || s.optional
          ? `[${s.name}]`
          : `<${s.name}>`,
    )
    .join(" ");

/** A doc comment from its lines, indented by `pad`. */
const doc = (pad, lines) =>
  lines.length === 1
    ? `${pad}/** ${lines[0]} */`
    : [
        `${pad}/**`,
        ...lines.map((l) => (l ? `${pad} * ${l}` : `${pad} *`)),
        `${pad} */`,
      ].join("\n");

function renderMethod(cmd, group, forceOptional) {
  const name = camel(group.litSuffix);
  if (name === "") return null;
  // Collect this method's imports locally; the caller merges them only if the
  // method survives dedup, so a dropped duplicate leaves no orphaned import.
  const imports = { values: new Set(), frontend: new Set() };
  const { params, typed, requiredParts, optionalArgs } = planSegments(
    cmd,
    group.segments,
    forceOptional,
    imports,
  );

  const note = availability(group.segments);
  const summary = `\`${syntax(group.segments, forceOptional)}\`${note ? " " + note : ""}`;
  const lines = [];
  if (selfDefault(typed)) {
    const rest = typed
      .slice(1)
      .map((t) => `${t.id}${t.optional ? "?" : ""}: ${t.type}`)
      .join(", ");
    const tuple = typed
      .map((t) => `${t.type}${t.optional ? "?" : ""}`)
      .join(", ");
    lines.push(
      doc("  ", [
        summary,
        "",
        `Leave out \`${typed[0].id}\` to target \`@s\`.`,
      ]),
      `  ${name}(${rest}): this;`,
      `  ${name}(${params}): this;`,
      `  ${name}(...args: unknown[]): this {`,
      `    const [${typed.map((t) => t.id).join(", ")}] = (args[0] instanceof Selector ? args : [Selector.self(), ...args]) as [${tuple}];`,
    );
  } else {
    lines.push(doc("  ", [summary]), `  ${name}(${params}): this {`);
  }
  lines.push(`    this.$set(${requiredParts.join(", ")});`);
  for (const { id, part } of optionalArgs) {
    lines.push(`    if (${id} !== undefined) this.$append(${part});`);
  }
  lines.push(`    return this;`, `  }`);
  return { name, code: lines.join("\n"), imports };
}

function renderEntry(
  cmd,
  methodName,
  Cmd,
  emptyGroup,
  hasOtherGroups,
  imports,
) {
  // If the command is also continued via a builder method, don't force the
  // bare args to be supplied at the entry call. The empty group has no interior
  // literals, so all its args are trailing and safe to make optional.
  const segments = emptyGroup
    ? emptyGroup.segments
    : [{ kind: "lit", value: cmd }];
  const { params, requiredParts, optionalArgs } = planSegments(
    cmd,
    segments,
    hasOtherGroups,
    imports,
  );

  const lines = [
    `FunctionContext.prototype.${methodName} = function (this: FunctionContext${params ? ", " + params : ""}) {`,
    `  const node = new TreeCommandNode(${nodeArgs(cmd)});`,
    `  this.emit(node);`,
    `  const parts: CommandPart[] = [${requiredParts.join(", ")}];`,
  ];
  for (const { id, part } of optionalArgs) {
    lines.push(`  if (${id} !== undefined) parts.push(${part});`);
  }
  lines.push(
    `  node.parts = parts;`,
    `  return new ${Cmd}Builder(node);`,
    `};`,
  );

  return { body: lines.join("\n"), ifaceParams: params, segments };
}

function renderFile(cmd, groups) {
  const Cmd = pascal(cmd);
  const methodName = camel([cmd]); // JS-safe entry name; the raw `cmd` is the literal
  const emptyGroup = groups.find((g) => g.litSuffix.length === 0);
  const otherGroups = groups.filter((g) => g.litSuffix.length > 0);

  const imports = { values: new Set(), frontend: new Set() };

  const seen = new Set();
  const methodResults = otherGroups
    .map((g) => renderMethod(cmd, g, false))
    .filter((m) => m && !seen.has(m.name) && seen.add(m.name))
    .sort((a, b) => a.name.localeCompare(b.name));
  // Register imports only for the methods that survive the dedup above -
  // renderMethod builds its own import set, so a dropped duplicate (e.g. a second
  // `give` group whose id arg is replaced by a `*` literal) no longer leaves an
  // orphaned, unused import behind.
  for (const m of methodResults) {
    m.imports.values.forEach((v) => imports.values.add(v));
    m.imports.frontend.forEach((v) => imports.frontend.add(v));
  }
  const methods = methodResults.map((m) => m.code);
  const subcommands = methodResults.map((m) => `\`.${m.name}()\``);

  const entry = renderEntry(
    cmd,
    methodName,
    Cmd,
    emptyGroup,
    otherGroups.length > 0,
    imports,
  );

  // Only import what the generated body actually uses (the project errors on
  // unused imports). `argPart` is only needed when some call takes args.
  const hasArg = (g) => g.segments.some((s) => s.kind === "arg");
  const anyArgs =
    (emptyGroup && hasArg(emptyGroup)) || otherGroups.some(hasArg);
  const baseImports = anyArgs
    ? `CommandBuilder, litPart, argPart${imports.frontend.has("single") ? ", single" : ""}`
    : "CommandBuilder, litPart";

  const conceptLines = [];
  if (imports.values.size > 0) {
    conceptLines.push(
      `import { ${[...imports.values].sort().join(", ")} } from "../values";`,
    );
  }
  if (imports.frontend.has("Selector")) {
    conceptLines.push(`import { Selector } from "../frontend/nodes/selector";`);
  }
  if (imports.frontend.has("FunctionRef")) {
    // Type-only, so it can't pull the frontend in before the commands it needs.
    conceptLines.push(`import type { FunctionRef } from "../function_ref";`);
  }
  const conceptImports = conceptLines.length
    ? "\n" + conceptLines.join("\n")
    : "";

  return `// GENERATED by scripts/gen-commands.mjs -- do not edit by hand.
import { CommandPart, TreeCommandNode } from "../ir/node";
import { Effect } from "../ir/line-info";
import { FunctionContext } from "../frontend/context";
import { ${baseImports} } from "./base";${conceptImports}

/** The \`${cmd}\` subcommands; get one from \`ctx.${methodName}()\`. */
export class ${Cmd}Builder extends CommandBuilder<TreeCommandNode> {
${methods.join("\n\n")}
}

declare module "../frontend/context" {
  interface FunctionContext {
${doc("    ", [
  COMMAND_SUMMARIES[cmd] ?? `\`${cmd}\``,
  ...(emptyGroup
    ? ["", `\`${syntax(entry.segments, otherGroups.length > 0)}\``]
    : []),
  ...(subcommands.length ? ["", `Then one of ${subcommands.join(", ")}.`] : []),
  ...(availability([{ kind: "lit", value: cmd }])
    ? ["", availability([{ kind: "lit", value: cmd }])]
    : []),
])}
    ${methodName}(${entry.ifaceParams}): ${Cmd}Builder;
  }
}

${entry.body}
`;
}

function main() {
  const file = pickDataFile(process.argv[2]);
  const data = JSON.parse(fs.readFileSync(file, "utf-8"));
  const root = data.commands;

  const commands = Object.keys(root.children ?? {})
    .filter((c) => !HAND_WRITTEN_ELSEWHERE.has(c))
    .filter((c) => !CONSOLE_ONLY.has(c))
    .filter((c) => !RESERVED_ENTRY.has(camel([c]))) // would shadow a context member
    .sort();

  const generated = [];
  for (const cmd of commands) {
    if (HAND_REFINED.has(cmd)) {
      generated.push(cmd); // keep existing file, just barrel it
      continue;
    }
    const endpoints = collectEndpoints(root.children[cmd], [
      { kind: "lit", value: cmd },
    ]);
    if (endpoints.length === 0) continue; // pure redirect/alias, nothing to call
    fs.writeFileSync(
      path.join(OUT_DIR, `${cmd}.ts`),
      renderFile(cmd, groupMethods(endpoints, cmd)),
    );
    generated.push(cmd);
  }

  generated.sort();
  const barrel = `// Command barrel. Importing each file installs its \`ctx.<cmd>()\`.
// Mostly GENERATED by scripts/gen-commands.mjs; add hand-written commands to HAND_REFINED
// there.
import { CommandHandler } from "../ir/commandhandler";
${EXTRA_HANDLERS.map((e) => `import { ${e.cls} } from "./${e.module}";`).join("\n")}
${HAND_REFINED_HANDLERS.map((c) => `import { ${pascal(c)}Handler } from "./${c}";`).join("\n")}

${generated.map((c) => `export * from "./${c}";`).join("\n")}
// Re-export the sugar command modules. Without this, their \`declare module\` augmentations
// (ctx.if, ctx.whenEntity, score ops...) drop out of the .d.ts and other packages can't see
// them.
${[...new Set([...EXTRA_HANDLERS.map((e) => e.module), ...AUGMENT_ONLY])].map((m) => `export * from "./${m}";`).join("\n")}

/**
 * Handlers for nodes that need custom lowering. Generated commands all use
 * \`TreeCommandHandler\`.
 *
 * A function, not a top-level array, because some handlers import codegen, which imports
 * this
 * barrel; building them at load time hits the cycle.
 */
export function createCommandHandlers(): CommandHandler[] {
  return [
${EXTRA_HANDLERS.map((e) => `    new ${e.cls}(),`).join("\n")}
${HAND_REFINED_HANDLERS.map((c) => `    new ${pascal(c)}Handler(),`).join("\n")}
  ];
}
`;
  fs.writeFileSync(path.join(OUT_DIR, "index.ts"), barrel);

  // Named, branded resource types collected while rendering command args.
  // Those whose registry has enumerable vanilla contents (CONCEPT_REGISTRIES)
  // also gain typed member accessors (`Enchantment.SHARPNESS`), wired to the
  // generated `<X>_IDS` maps in versions/data/ids.ts.
  for (const [ident, registry] of Object.entries(EXTRA_RESOURCE_TYPES)) {
    if (!RESOURCE_TYPES.has(ident)) RESOURCE_TYPES.set(ident, registry);
  }
  const resourceNames = [...RESOURCE_TYPES.keys()].sort();
  const concept = new Set(CONCEPT_REGISTRIES);
  const idsImports = resourceNames
    .filter((name) => concept.has(RESOURCE_TYPES.get(name)))
    .map((name) => idsConstName(RESOURCE_TYPES.get(name)));
  const resourceFile = `// GENERATED by scripts/gen-commands.mjs -- do not edit by hand.
// One named, branded resource type per registry referenced by a command arg.
// See values/resource.ts for the \`ResourceId<R>\` base and the rationale.
// Registries with enumerable contents also expose typed members (e.g.
// \`Enchantment.SHARPNESS\`); custom / tagged ids still use the call form.
import { ResourceId } from "./resource";
import { withMembers, withTag } from "./members";
${idsImports.length ? `import { ${idsImports.sort().join(", ")} } from "../../versions/data/ids";\n` : ""}
${resourceNames
  .map((name) => {
    const reg = JSON.stringify(RESOURCE_TYPES.get(name));
    const type = `export type ${name} = ResourceId<${reg}>;`;
    const make = `(id: string): ${name} => new ResourceId(id, ${reg})`;
    if (concept.has(RESOURCE_TYPES.get(name))) {
      const ids = idsConstName(RESOURCE_TYPES.get(name));
      return `${type}\nexport const ${name} = withTag(\n  withMembers(\n    ${make},\n    ${ids},\n    (id) => new ResourceId(id, ${reg}),\n  ),\n);`;
    }
    return `${type}\nexport const ${name} = withTag(${make});`;
  })
  .join("\n\n")}
`;
  fs.writeFileSync(
    path.join(VALUES_DIR, "resource.generated.ts"),
    resourceFile,
  );

  console.error(
    `wrote ${generated.length} command files to ${OUT_DIR} + ${resourceNames.length} resource types (from ${path.basename(file)})`,
  );
}

main();
