// Writes a loop with a fixed pass count out as copies in its caller, when they're small.
import type { ASTNode, FunctionNode } from "../../ir/node";
import type { CodegenContext } from "../../ir/commandhandler";
import {
  commitLines,
  generateSingleNodeLine,
  renderLines,
} from "../../ir/generate";
import { IfElseNode } from "../if";
import { toChains } from "../if/normalize";
import { scoreLitNode } from "../scoreboard";
import type { LoopNode, Unroll } from "./node";

// ponytail: one flat line budget for every unroll; tune it if packs want bigger copies.
/** Most lines an unrolled loop may write into its caller. */
const BUDGET = 64;

/** Emits `node` as copies and returns true, or returns false to leave it a loop. */
export function emitUnrolled(node: LoopNode, codegen: CodegenContext): boolean {
  const unroll = node.unroll!;
  const pass = node.step.thenBody;
  // A skipped copy only stays skipped when nothing moves between copies and nothing runs after.
  if (
    unroll.kind === "max" &&
    (node.advanced || node.step.elseBody || toChains(unroll.condition).length !== 1)
  )
    return false;
  return withNodes(pass, pass.nodes.slice(0, node.bodyEnd), () => {
    const body = renderLines(pass, codegen.datapack, codegen.dispatcher);
    // A `return` would leave the caller, not the loop; macro and native lines need their own file.
    if (
      body.externalLines.size ||
      body.lines.some((line) => line.startsWith("$") || /\breturn\b/.test(line))
    )
      return false;
    return unroll.kind === "count"
      ? counted(unroll, pass, body, codegen)
      : guarded(unroll, pass, codegen);
  });
}

/** `repeat` copies: `set i k` (only if the body may read it), then the body or a call to it. */
function counted(
  { n, i }: Extract<Unroll, { kind: "count" }>,
  pass: FunctionNode,
  body: CodegenContext,
  codegen: CodegenContext,
): boolean {
  const set = (index: number) =>
    generateSingleNodeLine(
      scoreLitNode("set", i, index),
      codegen.datapack,
      codegen.dispatcher,
    );
  const holder = set(0).cmd.split(" ").slice(3, 5).join(" ");
  // A called function may read `i` too.
  const readsI =
    body.lines.some((line) => line.includes(holder)) ||
    body.infos.some((x) => x.calls.length);
  const copy = body.lines.length + (readsI ? 1 : 0);
  let emitBody: () => void;
  if (n * copy <= BUDGET) {
    emitBody = () => body.lines.forEach((line, j) => replay(codegen, line, body, j));
  } else if (n * (readsI ? 2 : 1) <= BUDGET) {
    const call = commitLines(pass.name, codegen.datapack, body);
    emitBody = () => codegen.emit(call.cmd, call.info);
  } else return false;
  for (let index = 0; index < n; index++) {
    if (readsI) {
      const setter = set(index);
      codegen.emit(setter.cmd, setter.info);
    }
    emitBody();
  }
  return true;
}

/** `while` + `max` copies: `execute if <cond> run <body>`, the `if` handler choosing inline or call. */
function guarded(
  { n, condition }: Extract<Unroll, { kind: "max" }>,
  pass: FunctionNode,
  codegen: CodegenContext,
): boolean {
  if (n > BUDGET) return false;
  for (let index = 0; index < n; index++)
    codegen.dispatcher.dispatch(new IfElseNode(condition, pass), codegen);
  return true;
}

/** Emits line `j` of a rendered `body` into `ctx` under its own source. */
function replay(
  codegen: CodegenContext,
  line: string,
  body: CodegenContext,
  j: number,
): void {
  const current = codegen.current;
  codegen.current = body.sources[j];
  codegen.emit(line, body.infos[j]);
  codegen.current = current;
}

/** Runs `f` with `fn` holding only `nodes`, so the body renders without the count and recursion. */
export function withNodes<T>(
  fn: FunctionNode,
  nodes: ASTNode[],
  build: () => T,
): T {
  const all = fn.nodes;
  fn.nodes = nodes;
  try {
    return build();
  } finally {
    fn.nodes = all;
  }
}
