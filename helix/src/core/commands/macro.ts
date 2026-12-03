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
import { Nbt, NbtValue, type NbtInput } from "../values/nbt";
import { NbtPath } from "../values/nbt/path";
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

  generate(node: MacroCallNode, codegen: CodegenContext): void {
    const version = codegen.version;
    if (!atLeast(version, "1.20.2"))
      unsupported(`Macro function ${node.name}`, "1.20.2", version);
    const src = node.source;
    codegen.emit(
      buildTokens(version, [
        lit("function"),
        arg(`${codegen.datapack.name}:${node.name}`),
        ...(src instanceof NbtRef
          ? [
              lit("with"),
              lit(src.target.kind),
              arg(renderArg(src.target.locator, version)),
              ...(src.path ? [arg(renderArg(src.path, version))] : []),
            ]
          : [arg(renderValue(src, version))]),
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
     * `ctx.invoke(fn, sel.data.at())`.
     */
    invoke<A extends object>(fn: MacroFn<A>, source: NbtRef): void;
  }
}

const isScore = (x: unknown): x is Score =>
  (x as { type?: unknown } | null)?.type === "score";

/** The macro half of `ctx.invoke`; `function.ts` routes object args here. */
export function invokeMacro(
  asCaller: FunctionContext,
  fn: MacroFn,
  args: Record<string, unknown> | NbtRef,
): void {
  const name = fn.getName();
  if (args instanceof NbtRef) {
    asCaller.emit(new MacroCallNode(name, args));
    return;
  }
  const missing = [...fn.params].filter((param) => !(param in args));
  if (missing.length)
    throw new Error(`${name} needs args: ${missing.join(", ")}`);

  const scores = Object.entries(args).filter(([, x]) => isScore(x));
  const consts = Object.fromEntries(
    Object.entries(args).filter(([, x]) => !isScore(x)),
  ) as Record<string, NbtInput>;
  if (!scores.length) {
    asCaller.emit(new MacroCallNode(name, Nbt(consts)));
    return;
  }

  const staging = asCaller.storage(STAGING);
  staging.set(NbtPath("args"), Nbt(consts));
  for (const [key, score] of scores as [string, Score][]) {
    // A scaled score goes in as its real value.
    asCaller
      .execute()
      .storeResultStorage(
        STAGING,
        NbtPath(`args.${key}`),
        score.scale === 1 ? "int" : "double",
        1 / score.scale,
      )
      .run((asCallerStoring) => void score.get(asCallerStoring));
  }
  asCaller.emit(new MacroCallNode(name, staging.atPath(NbtPath("args"))));
}
