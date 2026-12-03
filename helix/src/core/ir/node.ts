// Base AST node classes. Each command's own node lives with its handler in
// src/core/commands/.
import type { ArgInput } from "../values/value";
import type { FunctionLayout } from "../private-fn";
import { captureSource } from "../debug/sources";
import type { Effect } from "./line-info";
import type { LintRule } from "../report/cost/types";
import type { IfElseNode } from "../commands/if/nodes";

export abstract class ASTNode {
  abstract type: string;
}

export abstract class ExpressionNode extends ASTNode {
  abstract type: string;
}

export class FunctionNode extends ASTNode {
  type = "function";
  public nodes: ASTNode[] = [];
  /** The authored function this one was split from; it numbers the locals of all its parts. */
  root: FunctionNode = this;
  /** Locals allocated so far, counted on the root. */
  locals = 0;
  /** Ref tags allocated so far, counted on the root. */
  refs = 0;
  /** Scratch slots (`forEach` copies, `wait` sites) allocated so far, counted on the root. */
  scratch = 0;
  /** Objectives this function's helpers need declared at load, collected on the root. */
  readonly objectives = new Set<string>();
  /** Lint rules silenced for this function and what it calls, with why. Set on the root by `ctx.allow`. */
  readonly allows = new Map<LintRule, string>();
  /**
   * If chains under this root that record their branch in a local when the target lacks
   * `return run`. The IR allocates those locals before codegen.
   */
  readonly branchRecords: IfElseNode[] = [];
  /** Where this function's control-flow children are named; set by the pack on the root. */
  layout: FunctionLayout = "split";
  /** The `dp.macro` arg names this root's lines read; only lines using one become macro lines. */
  macroParams?: ReadonlySet<string>;
  /** The pack's namespace, set when the pack creates the function, so a ref can render its id. */
  namespace?: string;
  constructor(public name: string) {
    super();
  }

  push(node: ASTNode) {
    captureSource(this, node); // no-op unless a debug.sources pack enabled it
    this.nodes.push(node);
  }
}

/**
 * An inclusive int range for score and selector checks, e.g. `Range.atLeast(1)` (`1..`).
 * Either end left out is open, so `new Range(5)` is `5..`; use `Range.exactly(5)` for `5`.
 */
export class Range extends ASTNode {
  type = "range";

  constructor(
    public min?: number,
    public max?: number,
  ) {
    super();
  }

  // Named constructors, so call sites read as meaning rather than punctuation.

  /** `n` - exactly. */
  static exactly(value: number) {
    return new Range(value, value);
  }
  /** `n..` - at least `n`. */
  static atLeast(min: number) {
    return new Range(min, undefined);
  }
  /** `..n` - at most `n`. */
  static atMost(max: number) {
    return new Range(undefined, max);
  }
  /** `a..b` - inclusive band. */
  static between(min: number, max: number) {
    return new Range(min, max);
  }

  toString() {
    if (this.min !== undefined && this.max !== undefined)
      // An exact value is written bare (`matches 0`), not as a `0..0` range.
      return this.min === this.max ? `${this.min}` : `${this.min}..${this.max}`;
    if (this.min !== undefined) return `${this.min}..`; // min and above
    if (this.max !== undefined) return `..${this.max}`; // max and below
    return ".."; // all values
  }

  contains(value: number) {
    if (this.min !== undefined && value < this.min) return false;
    if (this.max !== undefined && value > this.max) return false;
    return true;
  }
}

/**
 * "Nearest wins" ranges for sorted `targets`: split at midpoints, open at both ends.
 * For snapping a score to the nearest value with {@link FunctionContext.dispatchScore}.
 */
export function bandsFromTargets(targets: readonly number[]): Range[] {
  const mid = (low: number, high: number) => Math.floor((low + high) / 2);
  return targets.map((target, i) => {
    const from = i === 0 ? undefined : mid(targets[i - 1], target) + 1;
    const upTo = i === targets.length - 1 ? undefined : mid(target, targets[i + 1]);
    return new Range(from, upTo);
  });
}

/** A command part: a literal token or an argument rendered later for the target version. */
export type CommandPart =
  | { kind: "literal"; value: string }
  | { kind: "arg"; value: ArgInput };

/**
 * Base for every command node. Each command has its own subclass so it can have its own
 * handler.
 */
export abstract class CommandNodeBase extends ASTNode {
  abstract type: string;
  parts: CommandPart[] = [];
}

/**
 * The node for every generated command: a name plus parts, rendered by
 * `TreeCommandHandler`.
 */
export class TreeCommandNode extends CommandNodeBase {
  constructor(
    readonly type: string,
    readonly traits: CommandTraits,
  ) {
    super();
  }
}

/** What a generated command can do, for output passes. */
export interface CommandTraits {
  /** What it can do to entities. */
  effect: Effect;
  /** It returns from its function. */
  exits?: boolean;
  /** It only acts on its entity arguments, so it's local when they're all `@s`. */
  local?: boolean;
  /** It changes nothing but blocks at its position arguments, so it's placed when they're all relative. */
  placed?: boolean;
}
