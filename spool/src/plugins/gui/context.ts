import {
  Block,
  EntityAnchor,
  ItemModifier,
  LootFunction,
  Objective,
  Pos,
  Range,
  Selector,
} from "helix";
import type { Datapack, FunctionRef, ItemModifierRef } from "helix";
import { buildEjector, type Ejector } from "./eject";
import type { GuiHost } from "./host";

/** Shared GUI state per pack: objectives, the open check, and the functions each GUI adds to. */
export interface GuiState {
  /** `@s`'s 1 once its output holds an untaken result; `#changed` is scratch. */
  readonly work: Objective;
  /** Runs at a barrel a player just opened; each GUI adds its identity check. */
  readonly hit: FunctionRef;
  /** The shared tick; each GUI adds its marker loop. */
  readonly tick: FunctionRef;
  /** Takes one item off a stack. */
  readonly consumeOne: ItemModifierRef;
  /** The macro that drops a copy of one of `host`'s slots, built on first use. */
  ejector(host: GuiHost): Ejector;
}

const states = new WeakMap<Datapack, GuiState>();

/** The pack's {@link GuiState}, built the first time a GUI is defined. */
export function guiState(dp: Datapack): GuiState {
  let s = states.get(dp.root);
  if (!s) states.set(dp.root, (s = createGuiState(dp.root.plugin("gui"))));
  return s;
}

function createGuiState(g: Datapack): GuiState {
  const opened = new Objective("gui.opened", "minecraft.custom:minecraft.open_barrel");
  const work = new Objective("gui.work");
  g.createFunction("init", "load").build(() => {
    opened.init();
    work.init();
  });

  const hit = g.createFunction("hit");
  // A player reaches about 4.5 blocks, so 12 half-block steps covers it.
  const ray = g.raycast({
    name: "look",
    maxSteps: 12,
    hitOn: Block("minecraft:barrel"),
    onHit: (ctx) => ctx.call(hit),
  });

  const open = g.createFunction("open").build((ctx) => {
    opened.score(Selector.self()).reset();
    ctx
      .execute()
      .anchored(EntityAnchor.EYES)
      .positioned(Pos.local(0, 0, 0))
      .run((b) => ray.fire(b));
  });

  const tick = g.createFunction("tick", "tick").build((ctx) =>
    ctx
      .execute()
      .as(Selector.allPlayers().score(opened, Range.atLeast(1)))
      .at(Selector.self())
      .run((b) => b.call(open)),
  );
  g.allow("poll-trigger", tick, "no advancement trigger fires when a container opens");

  const consumeOne = g.itemModifier(
    "consume_one",
    new ItemModifier().apply(LootFunction.setCount(-1, true)),
  );
  const ejectors = new Map<GuiHost, Ejector>();
  const ejector = (host: GuiHost) => {
    let e = ejectors.get(host);
    if (!e) ejectors.set(host, (e = buildEjector(g, host)));
    return e;
  };
  return { work, hit, tick, consumeOne, ejector };
}
