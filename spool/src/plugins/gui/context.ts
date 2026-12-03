import {
  Block,
  BLOCK_TAGS,
  EntityAnchor,
  ItemModifier,
  LootFunction,
  Objective,
  Pos,
  Range,
  Selector,
} from "@helix-mc/helix";
import type { Datapack, FunctionRef, ItemModifierRef } from "@helix-mc/helix";
import { buildEjector, type Ejector } from "./eject";
import { VIEW } from "./host";
import type { GuiHost } from "./host";

/** Shared GUI state per pack: objectives, the open check, and the functions each GUI adds to. */
export interface GuiState {
  /** `@s`'s 1 once its output holds an untaken result; `#changed` is scratch. */
  readonly work: Objective;
  /** Runs at a barrel a player just opened; each GUI adds its identity check. */
  readonly hit: FunctionRef;
  /** Runs at a barrel a player just placed; each GUI adds its identity check. */
  readonly placed: FunctionRef;
  /** Runs `placed` at every barrel within 5 blocks; call it at the player's eyes. */
  readonly scan: FunctionRef;
  /** The shared tick; each GUI adds its marker loop. */
  readonly tick: FunctionRef;
  /** Takes one item off a stack. */
  readonly consumeOne: ItemModifierRef;
  /** Sets a stack to one item. */
  readonly keepOne: ItemModifierRef;
  /** The macro that drops a copy of one of `host`'s slots, built on first use. */
  ejector(host: GuiHost): Ejector;
}

const states = new WeakMap<Datapack, GuiState>();

/** The pack's {@link GuiState}, built the first time a GUI is defined. */
export function guiState(dp: Datapack): GuiState {
  // Every call, so each module that defines a GUI counts as a user of the shared tick.
  const home = dp.root.plugin("gui");
  let state = states.get(dp.root);
  if (!state) states.set(dp.root, (state = createGuiState(home)));
  return state;
}

function createGuiState(home: Datapack): GuiState {
  // Per pack, since each pack resets it once read: shared, a second pack's GUIs never open.
  const opened = new Objective(
    `${home.root.name}.gui.opened`,
    "minecraft.custom:minecraft.open_barrel",
  );
  const work = new Objective("gui.work");
  home.createFunction("init", "load").build(() => {
    opened.init();
    work.init();
    VIEW.init();
  });

  const hit = home.createFunction("hit");
  // Grass and snow layers sit in a full cell the ray samples, though the player looks past them.
  const through = Block.tag(BLOCK_TAGS.REPLACEABLE);
  // A player reaches about 4.5 blocks, so 12 half-block steps covers it.
  const ray = home.raycast({
    name: "look",
    maxSteps: 12,
    hitOn: Block("minecraft:barrel"),
    through,
    onHit: () => hit.run(),
  });

  const open = home.createFunction("open").build((asPlayer) => {
    opened.score(Selector.self()).reset();
    // Cleared first, so opening any other container unlinks the last GUI.
    VIEW.score(Selector.self()).reset();
    asPlayer
      .execute()
      .anchored(EntityAnchor.EYES)
      .positioned(Pos.local(0, 0, 0))
      .run((asPlayerEyes) => ray.fire(asPlayerEyes));
  });

  const placed = home.createFunction("placed");
  // Every cell in reach, since a barrel placed on a slab or off the crosshair is missed by a ray.
  // Only offsets whose cell can touch a 4.5 block reach sphere: |d| < 4.5 + sqrt(3), so |d|^2 <= 38.
  // ponytail: survival reach only; raise the bounds if a pack gives players more reach.
  const scan = home.createFunction("scan").build((asPlayer) => {
    for (let x = -5; x <= 5; x++)
      for (let y = -5; y <= 5; y++)
        for (let z = -5; z <= 5; z++)
          if (x * x + y * y + z * z <= 38)
            asPlayer
              .execute()
              .positioned(Pos.rel(x, y, z))
              .ifBlock(Pos.here(), Block("minecraft:barrel"))
              .run(() => placed.run());
  });

  const tick = home.createFunction("tick", "tick").build((asServer) =>
    asServer
      .execute()
      .as(Selector.allPlayers().score(opened, Range.atLeast(1)))
      .at(Selector.self())
      .run(() => open.run()),
  );
  home.allow(
    "poll-trigger",
    tick,
    "no advancement trigger fires when a container opens",
  );

  const consumeOne = home.itemModifier(
    "consume_one",
    new ItemModifier().apply(LootFunction.setCount(-1, true)),
  );
  const keepOne = home.itemModifier(
    "keep_one",
    new ItemModifier().apply(LootFunction.setCount(1)),
  );
  const ejectors = new Map<GuiHost, Ejector>();
  const ejector = (host: GuiHost) => {
    let ejector = ejectors.get(host);
    if (!ejector) ejectors.set(host, (ejector = buildEjector(home, host)));
    return ejector;
  };
  return { work, hit, placed, scan, tick, consumeOne, keepOne, ejector };
}
