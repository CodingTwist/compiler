// The mob a builder compiles to. Wiring only: each job lives in its own file.
import { Mob as MobNbt, Range, ScoreTarget } from "@helix-mc/helix";
import { rig } from "../../rig";
import { renderValue } from "@helix-mc/helix/internal";
import { hashOf } from "../../../hash";
import type {
  Datapack,
  FunctionContext,
  FunctionRef,
  Selector,
} from "@helix-mc/helix";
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
  private readonly parts: MobParts<S>;

  constructor(def: MobDef<S>) {
    this.parts = new MobParts(def);
  }

  /** The mob's name: its tag and function folder. */
  get name(): string {
    return this.parts.name;
  }

  /** The generated function `short`. Throws before {@link register}. */
  fnRef(short: string): FunctionRef {
    return this.parts.fnRef(short);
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
      this.parts.def.gestures.map((gesture) => [
        gesture.name,
        this.fnRef(gesture.name),
      ]),
    );
  }
  /** Each state's enter function, by name - call it *as* the mob. */
  get states(): Record<string, FunctionRef> {
    return Object.fromEntries(
      [...this.parts.def.states.keys()].map((state) => [
        state,
        this.fnRef(`enter/${state}`),
      ]),
    );
  }

  /** The model and gesture timelines as plain data - what `writeMobPreview` renders. */
  preview(): MobPreview {
    const { model, gestures, tickEvery } = this.parts.def;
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
    const parts = this.parts;
    parts.dp = dp;
    parts.onSummon = onSummon;
    parts.fn =
      fn ??
      ((name, body, opts) => {
        const ref = opts?.public ? dp.public(name) : dp.createFunction(name);
        ref.build(body);
        return ref;
      });
    const { model, gestures, states } = parts.def;
    parts.rig = rig(dp, { name: parts.name, model, fn: parts.fn });

    // Before any author body is built: they all take the switch.
    if (states.size) {
      parts.stateObj = dp.objective(`${parts.name}.state`);
      parts.stateClockObj = dp.objective(`${parts.name}.state_t`);
      for (const state of states.keys())
        parts.add(`enter/${state}`, dp.createFunction(`enter/${state}`));
    }
    parts.handle = stateHandle(parts);

    parts.awakeObj = dp.objective(`${parts.name}.awake`);
    parts.verObj = dp.objective("mob.ver");
    parts.version = hashOf(
      [parts.def.nbt.entity, parts.def.nbt, model.toNbt()]
        .map((x) => renderValue(x as never, dp.version))
        .join("\n"),
    );
    registerSummon(parts);
    for (const gesture of gestures) registerGesture(parts, dp, gesture);
    if (parts.def.tick) {
      const body = parts.def.tick;
      parts.add(
        "on_tick",
        parts.fn("on_tick", (asMob) => body(asMob, dp, parts.handle)),
      );
    }
    registerStates(parts, dp);

    parts.add(
      "wake",
      parts.fn("wake", (asMob) => wakeBody(parts, asMob)),
    );
    parts.add(
      "tick_one",
      parts.internal("tick_one", (asMob) => tickOneBody(parts, asMob)),
    );
  }

  /** The per-tick poll. While no mob is near a player this costs a score check; scans run in {@link wake}. */
  tick(asServer: FunctionContext): void {
    const parts = this.parts;
    asServer
      .execute()
      .ifScoreMatches(
        parts.awakeObj.score(ScoreTarget("#awake")),
        Range.atLeast(1),
      )
      .as(parts.mobs.tag(parts.awakeTag))
      .at(asServer.self)
      .run(() => parts.fnRef("tick_one").run());
  }

  /**
   * Turns off every loaded mob's AI, so it stands still while its tick is off. Undo with {@link thaw}.
   *
   * `who` narrows it to some of the mobs; it is a factory because selectors mutate in place.
   */
  freeze(
    asCaller: FunctionContext,
    who: () => Selector = () => this.parts.mobs,
  ): void {
    // Tag the mobs already without AI (e.g. a state that set NoAI) so thaw leaves them alone.
    who()
      .nbt(MobNbt({ noAI: true }))
      .forEach((asMob) => asMob.self.tags.add(this.noAiTag), { at: false });
    who().forEach((asMob) => asMob.self.data.mergeAll(MobNbt({ noAI: true })), {
      at: false,
    });
  }

  /** Gives back the AI {@link freeze} took. */
  thaw(asCaller: FunctionContext): void {
    const parts = this.parts;
    parts.mobs
      .notTag(this.noAiTag)
      .forEach((asMob) => asMob.self.data.mergeAll(MobNbt({ noAI: false })), {
        at: false,
      });
    parts.mobs.forEach((asMob) => asMob.self.tags.remove(this.noAiTag), {
      at: false,
    });
  }

  private get noAiTag(): string {
    return `${this.parts.name}.no_ai`;
  }
}
