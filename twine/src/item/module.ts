import {
  Objective,
  Range,
  Selector,
  Trigger,
  holdingPredicate,
  usedStatCriteria,
} from "helix";
import type {
  Datapack,
  FunctionContext,
  FunctionRef,
  HoldingOptions,
  Item,
} from "helix";
import type {
  ConfiguredModule,
  DatapackModule,
} from "../core/module.interface";
import { defineModule } from "../core/module.decorator";
import { defineMods, type Mods } from "spool/plugins/mods";
import { registerTapAndBench, type ItemMods } from "./mods";

/** A behaviour body: commands emitted into a generated function. */
export type ItemBehaviour = (ctx: FunctionContext) => void;

/** The opt-in behaviours an {@link ItemModule} materialises (set by the builder). */
export interface ItemOpts {
  give: boolean;
  exact: boolean;
  held?: ItemBehaviour;
  attack?: ItemBehaviour;
  use?: ItemBehaviour;
  rightClick?: ItemBehaviour;
  mods?: ItemMods;
  tap?: ItemBehaviour;
}

/** Filesystem-safe slug for an item's base id, e.g. `minecraft:soul_lantern` -> `soul_lantern`. */
export function itemSlug(item: Item): string {
  return item
    .baseId()
    .replace(/^minecraft:/, "")
    .replace(/[^a-z0-9_]+/gi, "_")
    .toLowerCase();
}

/**
 * Returns an `@a` selector for players holding `item`, registering its predicate once.
 *
 * Shares the predicate file with spool's `holding` plugin if both are used.
 */
export function itemHolderSelector(
  dp: Datapack,
  item: Item,
  opts?: HoldingOptions,
): Selector {
  return Selector.allPlayers().predicate(holdingPredicate(dp, item, opts));
}

/** Emit (once) the give function granting `item` to `@s`; idempotent across calls/bubbles. */
export function itemGiveFunction(
  dp: Datapack,
  item: Item,
  slug: string,
): FunctionRef {
  // Public, so it can be run by hand; shared by every module that asks for this item.
  const group = dp.root.group(`item/${slug}`);
  const existing = dp.functionRef(group.functionName("give", { public: true }));
  if (existing) return existing;
  const fn = group.public("give");
  fn.build((ctx) => ctx.playerGive(ctx.self, item));
  return fn;
}

/** The module an `ItemBuilder` compiles to. Only attached behaviours emit anything. */
export class ItemModule implements DatapackModule {
  private heldSelector?: Selector;
  /** Set once registered, so behaviour bodies can check for mods. */
  mods?: Mods;

  constructor(
    private readonly item: Item,
    private readonly slug: string,
    private readonly opts: ItemOpts,
  ) {}

  /** Compile to a drop-in {@link ConfiguredModule} (name = module/scoreboard id). */
  toConfigured(name: string): ConfiguredModule {
    return defineModule({ name }, this);
  }

  register(dp: Datapack): void {
    const group = dp.root.group(`item/${this.slug}`);

    if (this.opts.give) itemGiveFunction(dp, this.item, this.slug);
    // Before the behaviours, whose bodies may ask which mods are fitted. Named after the item.
    const modSpec = this.opts.mods?.spec;
    this.mods = modSpec && defineMods(group, { prefix: this.slug, ...modSpec, base: this.item });
    registerTapAndBench(group, this.item, this.slug, this.opts, this.mods);

    if (this.opts.attack) {
      group.event(
        "on_attack",
        Trigger.playerHurtEntity(this.item),
        this.opts.attack,
      );
    }
    if (this.opts.use) {
      group.event("on_use", Trigger.usingItem(this.item), this.opts.use);
    }
    if (this.opts.rightClick) {
      this.rightClick(group, this.opts.rightClick);
    }
    if (this.opts.held) {
      this.heldSelector = itemHolderSelector(dp, this.item, {
        exact: this.opts.exact,
      });
    }
  }

  onTick(ctx: FunctionContext): void {
    const held = this.opts.held;
    if (!held || !this.heldSelector) return;
    // Run the held body as each holder, at them.
    this.heldSelector.run((as) => as.atEntity(as.self, held, "xyz"))(
      ctx,
    );
  }

  /**
   * Wires right-click detection with the `used:<item>` statistic (the carrot-on-a-stick trick).
   *
   * Each tick, resets every player whose count went up and runs the body for those holding the
   * item, so plain items don't fire. One `@a` scan, and the reset comes first so a `return` in the
   * body can't skip it. Makes its own load and tick functions; idempotent per item.
   */
  private rightClick(dp: Datapack, body: ItemBehaviour): void {
    if (dp.functionRef(dp.functionName("rc_tick"))) return;

    const rc = new Objective(`rc_${this.slug}`, usedStatCriteria(this.item));
    const holder = holdingPredicate(dp, this.item, { exact: this.opts.exact });

    dp.createFunction("rc_load", "load").build(() => rc.init());
    dp.createFunction("rc_tick", "tick").build((ctx) => {
      ctx
        .execute()
        .as(Selector.allPlayers().score(rc, Range.atLeast(1)))
        .at(ctx.self)
        .run((b) => {
          rc.score(b.self).set(0);
          b.execute()
            .ifPredicate(holder)
            .run((h) => body(h));
        });
    });
  }
}
