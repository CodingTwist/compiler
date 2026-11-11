import type { Datapack } from "./datapack";
import { ASTNode, TreeCommandNode } from "./node";
import { Token, lit, arg, buildTokens, renderArg } from "./command-builder";
import type { SourceLoc } from "../debug/sources";
import { PosValue } from "../values/pos";
import {
  commandLine,
  onlySelf,
  UNKNOWN_LINE,
  type LineInfo,
} from "./line-info";

let macroParams: ReadonlySet<string> | undefined;

/**
 * Runs `body` with `fn`'s macro args as the ones {@link CodegenContext.emit} looks for.
 * `inherit` keeps the caller's args when `fn` has none, for a body inlined into its line.
 */
export function withMacroParams<T>(
  fn: { root: { macroParams?: ReadonlySet<string> } },
  body: () => T,
  inherit = false,
): T {
  const outer = macroParams;
  macroParams = fn.root.macroParams ?? (inherit ? outer : undefined);
  try {
    return body();
  } finally {
    macroParams = outer;
  }
}

export abstract class CommandHandler<N extends ASTNode = ASTNode> {
  abstract readonly type: N["type"];
  abstract generate(node: N, ctx: CodegenContext): void;
}

export class CodegenContext {
  public lines: string[] = [];
  /** What each of {@link lines} is, for output passes. */
  public infos: LineInfo[] = [];

  /**
   * Indices of lines that aren't vanilla commands (native plugin calls) and skip
   * validation.
   */
  public externalLines = new Set<number>();

  /** The author line behind each of {@link lines} (debug source tracking). */
  public sources: (SourceLoc | undefined)[] = [];
  /** Source of the node being dispatched; every line it emits takes it. */
  public current: SourceLoc | undefined;

  constructor(
    public datapack: Datapack,
    public dispatcher: Dispatcher,
  ) {}

  /** Emits a line. Without `info` nothing is known about it, so no pass may move it. */
  emit(line: string, info: LineInfo = UNKNOWN_LINE) {
    // Lines that read a macro arg need a leading `$`; added here for every handler. Only
    // the generating function's own args count, so a literal "$(" in text stays literal.
    const text = line.toString();
    const macro = [...(macroParams ?? [])].some((p) =>
      text.includes(`$(${p})`),
    );
    this.lines.push(macro ? `$${text}` : text);
    // A macro line's text isn't known until it runs, so nothing may be shared from it.
    this.infos.push(
      macro
        ? { ...info, clauses: [], open: false, local: false, placed: false }
        : info,
    );
    this.sources.push(this.current);
  }

  /** Emits a non-vanilla line (a native plugin call), exempt from validation. */
  emitExternal(line: string) {
    this.externalLines.add(this.lines.length);
    this.lines.push(line.toString());
    this.infos.push(UNKNOWN_LINE);
    this.sources.push(this.current);
  }

  get version() {
    return this.datapack.version;
  }

  get target() {
    return this.datapack.target;
  }
}

/**
 * The handler for every generated command: renders its parts, validated against the tree.
 * {@link Dispatcher} uses it for any node without its own handler.
 */
export class TreeCommandHandler extends CommandHandler<TreeCommandNode> {
  readonly type = "tree-command";

  generate(node: TreeCommandNode, ctx: CodegenContext): void {
    const tokens: Token[] = node.parts.map((p) =>
      p.kind === "literal"
        ? lit(p.value)
        : arg(renderArg(p.value, ctx.version, ctx), p.value),
    );
    const {
      effect,
      exits = false,
      local = false,
      placed = false,
    } = node.traits;
    const args = node.parts.flatMap((p) => (p.kind === "arg" ? [p.value] : []));
    const onSelf = local && onlySelf(args);
    // `destroy` drops items, which are entities.
    const inPlace =
      placed &&
      args.every((a) => !(a instanceof PosValue) || a.isRelative()) &&
      !node.parts.some((p) => p.kind === "literal" && p.value === "destroy");
    ctx.emit(
      buildTokens(ctx.version, tokens),
      commandLine(effect, { exits, local: onSelf, placed: inPlace }),
    );
  }
}

const TREE_HANDLER = new TreeCommandHandler();

export class Dispatcher {
  constructor(private handlers: Map<ASTNode["type"], CommandHandler>) {}

  dispatch(node: ASTNode, ctx: CodegenContext) {
    // Registered handlers first, else the shared tree handler.
    const handler = this.handlers.get(node.type);
    if (handler) return handler.generate(node, ctx);
    if (node instanceof TreeCommandNode) {
      return TREE_HANDLER.generate(node, ctx);
    }
    throw new Error(`No handler for node type '${node.type}'`);
  }
}
