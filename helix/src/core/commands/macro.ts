// Calling `dp.macro` functions: `ctx.invoke(fn, { name: value })`.
import { Storage } from "../values/storage";
import { unsupported } from "../../versions/registry";
import { renderValue } from "../ir/lower/render";
import { atLeast } from "../ir/lower/since";
import { ASTNode } from "../ir/node";
import { CodegenContext, CommandHandler } from "../ir/commandhandler";
import { buildTokens, lit, arg, renderArg } from "../ir/command-builder";
import { callLine } from "../ir/line-info";
import { FunctionContext } from "../frontend/context";
import { Nbt, NbtPath, NbtValue, type NbtInput } from "../values/nbt";
import { NbtRef } from "../frontend/nodes/nbt_ref";
// Type-only, or it would close the command-file import cycle.
import type { MacroFn } from "../function_ref";
import type { Score } from "../frontend/nodes/score";

/** Where score args are staged; read by the call straight after, so one slot is enough. */
const STAGING = new Storage("helix:macro");

/** `function <ns>:<name> <args>`: calls a macro function with arguments. */
export class MacroCallNode extends ASTNode {
  readonly type = "macro_call";
  constructor(
    public readonly name: string,
    public readonly source: NbtValue | NbtRef,
  ) {
    super();
  }
}

export class MacroCallCommand extends CommandHandler<MacroCallNode> {
  readonly type: MacroCallNode["type"] = "macro_call";

  generate(node: MacroCallNode, ctx: CodegenContext): void {
    const v = ctx.version;
    if (!atLeast(v, "1.20.2"))
      unsupported(`Macro function ${node.name}`, "1.20.2", v);
    const src = node.source;
    ctx.emit(
      buildTokens(v, [
        lit("function"),
        arg(`${ctx.datapack.name}:${node.name}`),
        ...(src instanceof NbtRef
          ? [
              lit("with"),
              lit(src.target.kind),
              arg(renderArg(src.target.locator, v)),
              ...(src.path ? [arg(renderArg(src.path, v))] : []),
            ]
          : [arg(renderValue(src, v))]),
      ]),
      callLine(node.name),
    );
  }
}

/** What `ctx.invoke` takes for a macro's args: their declared type, or a score for a number. */
export type MacroArgs<A> = {
  [K in keyof A]: A[K] extends number ? number | Score : A[K];
};

declare module "../frontend/context" {
  interface FunctionContext {
    /**
     * Calls a `dp.macro` function with `args`.
     *
     * Score args are copied into storage first, so the call reads their current values.
     */
    invoke<A extends object>(fn: MacroFn<A>, args: MacroArgs<A>): void;
    /**
     * Calls a `dp.macro` function with its args read from NBT (`function ... with ...`), e.g.
     * `ctx.invoke(fn, ctx.entity(sel).at())`.
     */
    invoke<A extends object>(fn: MacroFn<A>, source: NbtRef): void;
  }
}

const isScore = (x: unknown): x is Score =>
  (x as { type?: unknown } | null)?.type === "score";

/** The macro half of `ctx.invoke`; `function.ts` routes object args here. */
export function invokeMacro(
  ctx: FunctionContext,
  fn: MacroFn,
  args: Record<string, unknown> | NbtRef,
): void {
  const name = fn.getName();
  if (args instanceof NbtRef) {
    ctx.emit(new MacroCallNode(name, args));
    return;
  }
  const missing = [...fn.params].filter((k) => !(k in args));
  if (missing.length)
    throw new Error(`${name} needs args: ${missing.join(", ")}`);

  const scores = Object.entries(args).filter(([, x]) => isScore(x));
  const consts = Object.fromEntries(
    Object.entries(args).filter(([, x]) => !isScore(x)),
  ) as Record<string, NbtInput>;
  if (!scores.length) {
    ctx.emit(new MacroCallNode(name, Nbt(consts)));
    return;
  }

  const staging = ctx.storage(STAGING);
  staging.set(NbtPath("args"), Nbt(consts));
  for (const [key, s] of scores as [string, Score][]) {
    // A scaled score goes in as its real value.
    ctx
      .execute()
      .storeResultStorage(
        STAGING,
        NbtPath(`args.${key}`),
        s.scale === 1 ? "int" : "double",
        1 / s.scale,
      )
      .run((c) => void s.get(c));
  }
  ctx.emit(new MacroCallNode(name, staging.at(NbtPath("args"))));
}
