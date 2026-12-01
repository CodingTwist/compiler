// Base of `Datapack`: identity, build options, finalizers and shipped structures.
// Split across files for size only; it's one class to authors.
import { Objective } from "../../frontend";
import { FunctionNode } from "../node";
import { allocLocal } from "../../commands/local";
import { toChains } from "../../commands/if/normalize";
import { supportsCommand } from "../../../versions/capabilities";
import { VersionProfile } from "../../../versions/profile";
import type { ClearFill } from "../../codegen/structure";
import { Template } from "../../values/template";
import { Storage } from "../../values/storage";
import { ScoreboardTiming } from "../../timing/scoreboard-timing";
import { DEFAULT_TARGET, RuntimeTarget } from "../target";
import type { LineInfo } from "../line-info";
import {
  enableSourceTracking,
  noteDefSource,
  type DebugOptions,
  type SourceLoc,
} from "../../debug/sources";
import {
  PLUGIN_ROOT,
  privateName,
  type FunctionLayout,
} from "../../private-fn";
import { groupView } from "./group";

export type FunctionTag = "load" | "tick";

/** Output optimization passes. Each is on unless set to `false`. */
export interface OptimizeOptions {
  /** Fold one-command private functions into their callers. */
  inline?: boolean;
  /** Move runs of lines with the same `execute` prefix into one function call. */
  group?: boolean;
  /**
   * Let grouping run a forked `execute` prefix's lines whole per entity even when they reach
   * past `@s`, assuming no entity depends on another's order.
   */
  reorderForks?: boolean;
  /** Add `type=` to `@e`/`@n` selectors whose tags the pack only gives one entity type. */
  inferTypes?: boolean;
  /** Write each `/compute` score read used more than once as a registered provider's id. */
  internReads?: boolean;
  /** Write fixed-count loops (`repeat`, `while` with `max`) out in place when the copies are small. */
  unroll?: boolean;
  /** Merge private functions with identical bodies into one file. */
  dedupe?: boolean;
  /**
   * Turn an if/elif chain of 16+ branches on one score into a binary search over its ranges,
   * so a late branch costs a few checks instead of one per branch before it.
   */
  splitChains?: boolean;
}

export class DatapackCore {
  name: string;
  readonly version: VersionProfile;
  /**
   * The runtime this build targets. Only `ctx.native(...)` depends on it. See
   * {@link useTarget}.
   */
  target: RuntimeTarget;
  /** @internal */
  functions: Map<string, FunctionNode> = new Map();
  protected objectives = new Map<string, Objective>();
  /** @internal */
  public files = new Map<string, string>();
  /**
   * Private functions folded into their callers; must not be regenerated on a rebuild.
   * @internal
   */
  readonly inlined = new Set<string>();
  public tags = new Map<FunctionTag, Set<string>>();
  /** Debug-only build settings (source tracking); all off by default. */
  readonly debug: DebugOptions;
  /** Which output optimization passes run; all on by default. */
  readonly optimize: OptimizeOptions;
  /**
   * Where private functions go in the output. Default `split`.
   * @internal
   */
  readonly layout: FunctionLayout;
  /** This view's group path; empty on the pack itself. See {@link group}. */
  readonly path: string = "";
  private readonly groups = new Map<string, this>();
  /** Called with the name each time {@link plugin} is asked for a plugin's home, e.g. to see who uses it. */
  onPluginUse?: (name: string) => void;
  /**
   * Functions created with `public`, so the inliner keeps public plugin functions.
   * @internal
   */
  readonly publicNames = new Set<string>();
  /**
   * Functions `keep` marked, which the inliner leaves alone.
   * @internal
   */
  readonly keptNames = new Set<string>();
  /**
   * With `debug.sources`: the author line behind each rendered line (`undefined` for
   * comment lines).
   * @internal
   */
  readonly sourceMap = new Map<string, (SourceLoc | undefined)[]>();
  /**
   * What each line of each function file is, indexed like the file. For output passes.
   * @internal
   */
  readonly lineInfo = new Map<string, LineInfo[]>();

  /** How run-for-a-duration / periodic timing compiles. */
  readonly timing = new ScoreboardTiming();
  private finalizers: (() => void)[] = [];
  private finalizersRun = false;
  private structureDirs: string[] = [];
  // `_clear` structure variants to derive, keyed by structure path, with their fill block.
  private clearVariants = new Map<string, ClearFill>();
  private templates = new Set<string>();

  constructor(
    name: string,
    version: VersionProfile,
    target: RuntimeTarget = DEFAULT_TARGET,
    opts: {
      debug?: DebugOptions;
      optimize?: OptimizeOptions;
      layout?: FunctionLayout;
    } = {},
  ) {
    this.name = name.toLowerCase();
    this.version = version;
    this.target = target;
    this.debug = opts.debug ?? {};
    this.optimize = opts.optimize ?? {};
    this.layout = opts.layout ?? "split";
    // Capture has to be on before authoring starts - nodes are attributed as they're pushed.
    if (this.debug.sources || this.debug.comments) enableSourceTracking();
  }

  /** The pack itself, from any group view. */
  get root(): this {
    return this;
  }

  /**
   * A view of this pack whose functions are created under `name`: `dp.group("door").group("lobby")`
   * creates `door/lobby/<fn>`.
   *
   * Pass it wherever a `Datapack` goes, so plugins called with it nest their output there too.
   * The same path always returns the same view.
   */
  group(name: string): this {
    const path = this.path ? `${this.path}/${name}` : name;
    const root = this.root;
    let view = root.groups.get(path);
    if (!view) {
      view = groupView(root, path);
      root.groups.set(path, view);
    }
    return view;
  }

  /**
   * The shared home of plugin `name`: its functions go in `zzzplugin/<name>/`, public or not.
   *
   * Keeps plugin code out of the pack's own `zzzprivate/` tree.
   */
  plugin(name: string): this {
    this.root.onPluginUse?.(name);
    return this.root.group(`${PLUGIN_ROOT}/${name}`);
  }

  /**
   * The output name of function `name` in this group. Private unless `public`.
   *
   * `load` and `tick` at the top are always public, since their tags name them.
   */
  functionName(name: string, opts: { public?: boolean } = {}): string {
    const full = this.path ? `${this.path}/${name}` : name;
    if (opts.public || full === "load" || full === "tick") return full;
    return privateName(full, this.layout);
  }

  /**
   * Ships every `.nbt` under `dir` into the pack's structure folder. `cog.nbt` becomes
   * `<ns>:cog`.
   * Copied when the datapack is written.
   */
  addStructures(dir: string): this {
    this.structureDirs.push(dir);
    return this;
  }

  /**
   * A structure template for `ctx.place().template(...)`: `dp.template("cog")` is `<ns>:cog`.
   * When the pack ships structures, writing it fails if a template in its own namespace isn't
   * among them (or a requested `_clear` variant), so a typo fails the build.
   */
  template(name: string): Template {
    const id = name.includes(":") ? name : `${this.name}:${name}`;
    this.templates.add(id);
    return new Template(id);
  }

  /** A command storage: `dp.storage("state")` is `<ns>:state`. */
  storage(name: string): Storage {
    return new Storage(name.includes(":") ? name : `${this.name}:${name}`);
  }

  /**
   * Templates requested via {@link template}, for the datapack writer.
   * @internal
   */
  get templateIds(): ReadonlySet<string> {
    return this.templates;
  }

  /**
   * Source directories registered via {@link addStructures}, for codegen.
   * @internal
   */
  get structureSources(): readonly string[] {
    return this.structureDirs;
  }

  /**
   * Requests a `_clear` variant of a shipped structure, with `fill` replacing its solid
   * cells.
   * A conflicting fill for the same structure throws.
   */
  requestClearVariant(structureId: string, fill: ClearFill): void {
    const key = structureId.includes(":")
      ? structureId.slice(structureId.indexOf(":") + 1)
      : structureId;
    const existing = this.clearVariants.get(key);
    if (existing && existing.baseId() !== fill.baseId()) {
      throw new Error(
        `Structure "${key}" already has a _clear fill of ${existing.baseId()}; ` +
          `cannot also clear it with ${fill.baseId()}.`,
      );
    }
    this.clearVariants.set(key, fill);
  }

  /**
   * Requested `_clear` variants (path -> fill block), for codegen.
   * @internal
   */
  get clearStructureVariants(): ReadonlyMap<string, ClearFill> {
    return this.clearVariants;
  }

  /** Sets the runtime target (default `"vanilla"`). */
  useTarget(target: RuntimeTarget): this {
    this.target = target;
    return this;
  }

  /**
   * Registers work to run once before codegen, after authoring, so chained settings are
   * final.
   */
  onFinalize(fn: () => void) {
    this.finalizers.push(fn);
  }

  /**
   * Run all registered finalizers exactly once (idempotent).
   * @internal
   */
  runFinalizers() {
    if (this.finalizersRun) return;
    this.finalizersRun = true;
    for (const fn of this.finalizers) fn();
    this.allocBranchRecords();
  }

  /** Without `return run`, an or() or elif/else records the branch that ran in a local. */
  private allocBranchRecords() {
    if (supportsCommand(this.version, ["return", "run"])) return;
    const roots = new Set([...this.functions.values()].map((fn) => fn.root));
    for (const root of roots)
      for (const node of root.branchRecords)
        if (
          node.elifs.length ||
          node.elseBody ||
          toChains(node.condition).length > 1
        )
          node.taken ??= allocLocal(root);
  }

  /** Registers `def` under `name`. The same object twice is fine; a different one throws. */
  protected registerDef<T>(
    map: Map<string, T>,
    kind: string,
    name: string,
    def: T,
  ): void {
    const existing = map.get(name);
    if (existing && existing !== def) {
      throw new Error(
        `${kind} "${name}" already registered with a different definition`,
      );
    }
    map.set(name, def);
    if (typeof def === "object" && def) noteDefSource(def);
  }
}
