// Renders chain links as the command text that follows `execute`, and lines under them.
import { Range } from "../../ir/node";
import { VersionProfile } from "../../../versions/profile";
import { Selector } from "../../frontend/nodes/selector";
import { buildTokens, lit, raw, renderArg } from "../../ir/command-builder";
import type { CodegenContext } from "../../ir/commandhandler";
import { runClause } from "../../ir/generate";
import { chainLine, type LineInfo } from "../../ir/line-info";
import { renderExistence } from "../../ir/lower/selector";
import { clause } from "../execute/render";
import type { ChainLink } from "./links";

/** Full rendered fragment for one chain link, including its own leading keyword(s). */
export function linkText(
  link: ChainLink,
  version: VersionProfile,
  ns: string,
): string {
  if (link.kind === "entity") {
    return `${link.mode} entity ${renderExistence(link.selector, version)}`;
  }
  if (link.kind === "near") {
    return nearLinkText(link, version);
  }
  // The chain always ends in `run`, so entity tests can stop at the first match.
  return link.clauses.map((part) => clause(part, version, ns, true)).join(" ");
}

function nearLinkText(
  link: Extract<ChainLink, { kind: "near" }>,
  version: VersionProfile,
): string {
  const posStr = renderArg(link.pos, version);
  const near = Selector.allPlayers().distance(
    new Range(undefined, link.radius),
  );
  const nearStr = link.perPlayer
    ? renderArg(near, version)
    : renderExistence(near, version);
  const guard = link.unlessSelector
    ? ` unless entity ${renderExistence(link.unlessSelector, version)}`
    : "";
  const match = link.perPlayer ? `as ${nearStr}` : `if entity ${nearStr}`;
  return `positioned ${posStr} ${match}${guard}`;
}

/** A rendered line and what it does. */
export type Line = { cmd: string; info: LineInfo };

/** Emits `line` under the chain's links, or bare when they add no clauses. */
export function emitUnder(
  codegen: CodegenContext,
  chain: ChainLink[],
  line: Line,
): void {
  const links = chain
    .map((link) => linkText(link, codegen.version, codegen.datapack.name))
    .filter(Boolean);
  if (!links.length) return void codegen.emit(line.cmd, line.info);
  const text = buildTokens(codegen.version, [
    lit("execute"),
    raw(`${links.join(" ")} ${runClause(line.cmd)}`),
  ]);
  // Every chain starts with a condition, which can't be shared.
  codegen.emit(text, chainLine([undefined], line.info));
}

/** `line` behind `return run`, which ends the function it lands in. */
export const returnRun = (line: Line): Line => ({
  cmd: `return run ${line.cmd}`,
  info: { ...line.info, exits: true },
});
