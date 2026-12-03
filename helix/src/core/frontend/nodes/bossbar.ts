// A boss bar by id: create it, then set or read its value, max, name, colour, style and players.
//
//   const bar = Bossbar(Id("demo:hp"));
//   bar.create(Component("Boss"));
//   bar.value.set(hp);
import { TreeCommandNode, type CommandPart } from "../../ir/node";
import { Effect } from "../../ir/line-info";
import { argPart, litPart } from "../../commands/base";
import type { BossbarField } from "../../commands/execute/types";
import type { Component, Id } from "../../values";
import type { Selector } from "./selector";
import type { Score } from "./score";
import { emitInto } from "./item-slot";

/** A boss bar's colour. */
export const BossbarColor = {
  BLUE: "blue",
  GREEN: "green",
  PINK: "pink",
  PURPLE: "purple",
  RED: "red",
  WHITE: "white",
  YELLOW: "yellow",
} as const;
export type BossbarColor = (typeof BossbarColor)[keyof typeof BossbarColor];

/** A boss bar's look: one solid bar, or split into notches. */
export const BossbarStyle = {
  PROGRESS: "progress",
  NOTCHED_6: "notched_6",
  NOTCHED_10: "notched_10",
  NOTCHED_12: "notched_12",
  NOTCHED_20: "notched_20",
} as const;
export type BossbarStyle = (typeof BossbarStyle)[keyof typeof BossbarStyle];

/** `bossbar <rest>` into the ambient context. */
function bossbar(...rest: CommandPart[]): void {
  const node = new TreeCommandNode("bossbar", { effect: Effect.NONE });
  node.parts = [litPart("bossbar"), ...rest];
  emitInto(undefined, "bossbar").emit(node);
}

/** One number of a bar, its value or max, which can be set and read back. */
export class BossbarNumber {
  constructor(
    private readonly id: Id,
    private readonly field: BossbarField,
  ) {}

  /** Sets it to a whole number, or to an unscaled score. */
  set(value: number | Score): void {
    if (typeof value === "number") {
      bossbar(
        litPart("set"),
        argPart(this.id),
        litPart(this.field),
        argPart(value),
      );
      return;
    }
    // The store has no scale factor, so a scaled score would land in stored units.
    if (value.scale !== 1)
      throw new Error(
        `bossbar ${this.field}.set: the score holds scale ${value.scale}; a bar takes whole numbers, so pass score.unscaled() or convert with math\`\` first.`,
      );
    emitInto(undefined, "bossbar")
      .execute()
      .storeResultBossbar(this.id, this.field)
      .run(() => void value.get());
  }

  /** The number, in a new local score. */
  get(): Score<1> {
    const score = emitInto(undefined, "bossbar").let().unscaled();
    score.setResult(() =>
      bossbar(litPart("get"), argPart(this.id), litPart(this.field)),
    );
    return score;
  }
}

/** One setting of a bar that can only be written: `bossbar set <id> <key> <value>`. */
export class BossbarSetting<T> {
  constructor(
    private readonly id: Id,
    private readonly key: string,
    private readonly part: (value: T) => CommandPart | undefined,
  ) {}

  /** Sets it. */
  set(value: T): void {
    const rendered = this.part(value);
    bossbar(
      litPart("set"),
      argPart(this.id),
      litPart(this.key),
      ...(rendered ? [rendered] : []),
    );
  }
}

/** A boss bar; see {@link Bossbar}. */
export class BossbarRef {
  /** The filled amount, from 0 to {@link max}. */
  readonly value: BossbarNumber;
  /** The amount that fills the bar. Default 100. */
  readonly max: BossbarNumber;
  /** The title shown above it. */
  readonly name: BossbarSetting<Component>;
  readonly color: BossbarSetting<BossbarColor>;
  readonly style: BossbarSetting<BossbarStyle>;
  /** Who sees it; `set()` with no selector hides it from everyone. */
  readonly players: BossbarSetting<Selector | undefined>;
  /** Whether the players see it at all. */
  readonly visible: BossbarSetting<boolean>;

  constructor(readonly id: Id) {
    this.value = new BossbarNumber(id, "value");
    this.max = new BossbarNumber(id, "max");
    this.name = new BossbarSetting(id, "name", argPart);
    this.color = new BossbarSetting(id, "color", litPart);
    this.style = new BossbarSetting(id, "style", litPart);
    this.players = new BossbarSetting(id, "players", (sel) =>
      sel ? argPart(sel) : undefined,
    );
    this.visible = new BossbarSetting(id, "visible", argPart);
  }

  /** Adds the bar, titled `name`. */
  create(name: Component): this {
    bossbar(litPart("add"), argPart(this.id), argPart(name));
    return this;
  }

  /** Removes the bar. */
  remove(): this {
    bossbar(litPart("remove"), argPart(this.id));
    return this;
  }
}

/**
 * The boss bar `id`. Its verbs emit into the ambient context.
 *
 *   const bar = Bossbar(Id("demo:hp"));
 *   bar.create(Component("Boss"));
 *   bar.max.set(100);
 *   bar.value.set(hp);
 *   bar.players.set(Selector.allPlayers());
 */
export function Bossbar(id: Id): BossbarRef {
  return new BossbarRef(id);
}
