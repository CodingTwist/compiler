import { ASTNode, Range } from "../ir/node";
import type { Objective } from "../frontend/nodes/objective";
import type { SelectorVolume } from "../frontend/nodes/selector";
import type { Nbt } from "../values/nbt";
import { CodegenContext, CommandHandler } from "../ir/commandhandler";
import { renderSelector } from "../ir/lower/selector";
import { LoweredValue } from "../values/value";
import { Sort } from "../values/enums";

/** Selector target variables. A base may also be a player name or UUID. */
export const SelectorBase = {
  ALL_PLAYERS: "@a",
  ALL_ENTITIES: "@e",
  NEAREST_PLAYER: "@p",
  RANDOM_PLAYER: "@r",
  SELF: "@s",
} as const;
export type SelectorBase =
  | (typeof SelectorBase)[keyof typeof SelectorBase]
  | string;

export class SelectorNode extends ASTNode {
  type = "selector" as const;
  constructor(
    public readonly base: SelectorBase,
    public readonly scores: Map<Objective, Range> = new Map(),
    public readonly tags: string[] = [],
    public readonly limit?: number,
    public readonly sort?: Sort,
    public readonly team?: string,
    public readonly playerName?: string,
    public readonly volume?: SelectorVolume,
    public readonly distance?: Range,
    public readonly nbt?: Nbt,
    public readonly predicates: string[] = [],
    public readonly xRotation?: Range,
    public readonly yRotation?: Range,
    public readonly gamemode?: string,
    public readonly entityType?: string,
    public readonly yBand?: { y: number; dy: number },
    public readonly notGamemodes: string[] = [],
    public readonly origin?: readonly [number, number, number],
    public readonly advancements: ReadonlyMap<string, boolean> = new Map(),
  ) {
    super();
  }

  /** Whether it picks at most one entity. */
  picksOne(): boolean {
    if (this.limit !== undefined) return this.limit === 1;
    return (
      this.base !== SelectorBase.ALL_PLAYERS &&
      this.base !== SelectorBase.ALL_ENTITIES
    );
  }

  /**
   * Whether a players-only argument (`give`, `clear`) accepts it.
   * The game refuses to load a function that passes `@e`/`@n` without `type=player`; `@s` is checked when it runs.
   */
  picksOnlyPlayers(): boolean {
    if (this.base !== SelectorBase.ALL_ENTITIES && this.base !== "@n")
      return true;
    return this.entityType === "minecraft:player";
  }

  /** Whether it can pick a different entity each time it runs, all else equal. */
  picksRandomly(): boolean {
    return (
      this.base === SelectorBase.RANDOM_PLAYER || this.sort === Sort.RANDOM
    );
  }

  /** Whether it tests scores, NBT or predicates. */
  readsState(): boolean {
    return (
      this.scores.size > 0 ||
      this.nbt !== undefined ||
      this.predicates.length > 0
    );
  }

  /** Whether it is plain `@s` with no filters, so it always picks the executor. */
  isBareSelf(): boolean {
    return (
      this.base === SelectorBase.SELF &&
      this.scores.size === 0 &&
      this.tags.length === 0 &&
      this.limit === undefined &&
      this.sort === undefined &&
      this.team === undefined &&
      this.playerName === undefined &&
      this.volume === undefined &&
      this.distance === undefined &&
      this.nbt === undefined &&
      this.predicates.length === 0 &&
      this.xRotation === undefined &&
      this.yRotation === undefined &&
      this.gamemode === undefined &&
      this.entityType === undefined &&
      this.yBand === undefined &&
      this.notGamemodes.length === 0 &&
      this.origin === undefined
    );
  }

  /** Whether resolving it searches entities, rather than naming the executor, a player or a UUID. */
  scans(): boolean {
    return (
      Object.values(SelectorBase).some((base) => base === this.base) &&
      this.base !== SelectorBase.SELF
    );
  }
}

/** A value the IR renders as a selector; `Selector` is the one authors use. */
export abstract class SelectorSource extends LoweredValue {
  /** @internal */
  abstract build(): SelectorNode;
}

export class SelectorCommand extends CommandHandler<SelectorNode> {
  readonly type: SelectorNode["type"] = "selector";

  generate(node: SelectorNode, codegen: CodegenContext): void {
    codegen.emit(renderSelector(node, codegen.version));
  }

  resolve(node: SelectorNode): string {
    return renderSelector(node);
  }
}
