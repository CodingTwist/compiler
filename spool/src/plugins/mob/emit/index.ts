// The mob a builder compiles to. Wiring only: each job lives in its own file.
import { Mob as MobNbt, Range, ScoreTarget } from "@helix-mc/helix";
import { rig } from "../../rig";
import { renderValue } from "@helix-mc/helix/internal";
import { hashOf } from "../../../hash";
import type { Datapack, FunctionContext, FunctionRef, Selector } from "@helix-mc/helix";
import { mobPreview, type MobPreview } from "../preview/rig";
import { registerGesture } from "./gestures";
import { MobParts } from "./parts";
import { registerStates, stateHandle } from "./states";
import { registerSummon } from "./summon";
import { tickOneBody } from "./tick-one";
import type { MobDef, MobFn } from "./types";
import { wakeBody } from "./wake";

export type { MobDef, MobFn, Relay } from "./types";

/**
 * A custom mob's codegen. {@link register} emits its functions; the caller runs {@link wake}
 * once a second and {@link tick} every `tickEvery` ticks.
 */
export class Mob<S extends string = string> {
  private readonly m: MobParts<S>;

  constructor(def: MobDef<S>) {
    this.m = new MobParts(def);
  }

  /** The mob's name: its tag and function folder. */
  get name(): string {
    return this.m.name;
  }

  /** The generated function `short`. Throws before {@link register}. */
  fnRef(short: string): FunctionRef {
    return this.m.fnRef(short);
  }

  /** `<name>/summon`: summons the mob wherever it is run. */
  get summon(): FunctionRef {
    return this.fnRef("summon");
  }
  /** `<name>/spawn`: summons one at the nearest player. */
  get spawn(): FunctionRef {
    return this.fnRef("spawn");
  }
  /** `<name>/on_tick`, the builder's `onTick` body. Throws if there isn't one. */
  get onTickFn(): FunctionRef {
    return this.fnRef("on_tick");
  }
  /** `<name>/wake`: finds the mobs near players and sweeps orphaned rigs. Run once a second. */
  get wake(): FunctionRef {
    return this.fnRef("wake");
  }
  /** Each gesture's raise function, by name - call it *as* the mob. */
  get gestures(): Record<string, FunctionRef> {
    return Object.fromEntries(
      this.m.def.gestures.map((g) => [g.name, this.fnRef(g.name)]),
    );
  }
  /** Each state's enter function, by name - call it *as* the mob. */
  get states(): Record<string, FunctionRef> {
    return Object.fromEntries(
      [...this.m.def.states.keys()].map((s) => [s, this.fnRef(`enter/${s}`)]),
    );
  }

  /** The model and gesture timelines as plain data - what `writeMobPreview` renders. */
  preview(): MobPreview {
    const { model, gestures, tickEvery } = this.m.def;
    return mobPreview(model, gestures, tickEvery);
  }

  /**
   * Emits the mob's functions into `dp`. Pass a group (`dp.group("sentinel")`) to keep them together.
   *
   * `fn` creates the functions called from outside the tick tree (summon, gestures, wake), so
   * a caller can wrap them, e.g. in a dimension. `onSummon` runs inside `summon` on the new mob,
   * e.g. to {@link freeze} it while the caller's mobs are switched off.
   */
  register(dp: Datapack, fn?: MobFn, onSummon?: MobParts<S>["onSummon"]): void {
    const m = this.m;
    m.dp = dp;
    m.onSummon = onSummon;
    m.fn =
      fn ??
      ((name, body, opts) => {
        const ref = opts?.public ? dp.public(name) : dp.createFunction(name);
        ref.build(body);
        return ref;
      });
    const { model, gestures, states } = m.def;
    m.rig = rig(dp, { name: m.name, model, fn: m.fn });

    // Before any author body is built: they all take the switch.
    if (states.size) {
      m.stateObj = dp.objective(`${m.name}.state`);
      m.stateClockObj = dp.objective(`${m.name}.state_t`);
      for (const s of states.keys())
        m.add(`enter/${s}`, dp.createFunction(`enter/${s}`));
    }
    m.handle = stateHandle(m);

    m.awakeObj = dp.objective(`${m.name}.awake`);
    m.verObj = dp.objective("mob.ver");
    m.version = hashOf(
      [m.def.nbt.entity, m.def.nbt, model.toNbt()]
        .map((x) => renderValue(x as never, dp.version))
        .join("\n"),
    );
    registerSummon(m);
    for (const g of gestures) registerGesture(m, dp, g);
    if (m.def.tick) {
      const body = m.def.tick;
      m.add(
        "on_tick",
        m.fn("on_tick", (ctx) => body(ctx, dp, m.handle)),
      );
    }
    registerStates(m, dp);

    m.add(
      "wake",
      m.fn("wake", (ctx) => wakeBody(m, ctx)),
    );
    m.add(
      "tick_one",
      m.internal("tick_one", (ctx) => tickOneBody(m, ctx)),
    );
  }

  /** The per-tick poll. While no mob is near a player this costs a score check; scans run in {@link wake}. */
  tick(ctx: FunctionContext): void {
    const m = this.m;
    ctx
      .execute()
      .ifScoreMatches(m.awakeObj.score(ScoreTarget("#awake")), Range.atLeast(1))
      .as(m.mobs.tag(m.awakeTag))
      .at(ctx.self)
      .run((b) => b.call(m.fnRef("tick_one")));
  }

  /**
   * Turns off every loaded mob's AI, so it stands still while its tick is off. Undo with {@link thaw}.
   *
   * `who` narrows it to some of the mobs; it is a factory because selectors mutate in place.
   */
  freeze(ctx: FunctionContext, who: () => Selector = () => this.m.mobs): void {
    // Tag the mobs already without AI (e.g. a state that set NoAI) so thaw leaves them alone.
    ctx
      .execute()
      .as(who().nbt(MobNbt({ noAI: true })))
      .run((b) => b.tag().add(b.self, this.noAiTag));
    ctx
      .execute()
      .as(who())
      .run((b) => b.entity(b.self).mergeAll(MobNbt({ noAI: true })));
  }

  /** Gives back the AI {@link freeze} took. */
  thaw(ctx: FunctionContext): void {
    const m = this.m;
    ctx
      .execute()
      .as(m.mobs.notTag(this.noAiTag))
      .run((b) => b.entity(b.self).mergeAll(MobNbt({ noAI: false })));
    ctx
      .execute()
      .as(m.mobs)
      .run((b) => b.tag().remove(b.self, this.noAiTag));
  }

  private get noAiTag(): string {
    return `${this.m.name}.no_ai`;
  }
}
