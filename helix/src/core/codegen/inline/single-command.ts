// Inlines private helper functions that render to a single command into their call sites.
import type { Datapack } from "../../ir/datapack";
import { FORKS, runClause } from "../../ir/generate";
import { spliceCall, UNKNOWN_LINE, type LineInfo } from "../../ir/line-info";
import { dropFunction, keepsFile, referenceCounts } from "./rules";

/** A one-command function body: the command and its line info. */
interface Body {
  cmd: string;
  info: LineInfo;
}

/**
 * A call line this pass rewrites: `function`, `execute ... run function` or `return run function`.
 * `store` reads the call's result, which a function without `return` doesn't have.
 */
const CALL = /^(execute (?!.*\bstore\b).*? run )?(return run )?function (\S+)$/;

/**
 * Replaces calls to single-command private functions with the command, and drops the
 * function once nothing else names it.
 *
 * `store`, `if function`, `schedule`, tags and macro calls depend on the call itself, so they
 * keep the file. Functions that must keep their file (public, kept, allowed) are left alone.
 * `otherFiles` are the pack's JSON outputs, which may name functions too.
 */
export function inlineSingleCommandFunctions(
  dp: Datapack,
  otherFiles: Iterable<string>,
): void {
  // Only functions that lost a call are dropped; an uncalled one may be run by hand.
  const replaced = new Set<string>();
  // An inlined command can itself be a call to another one-command function.
  for (let changed = true; changed; ) {
    changed = false;
    const bodies = soleBodies(dp);
    for (const [name, text] of dp.files) {
      const lines = text.split("\n");
      const infos = dp.lineInfo.get(name);
      let edited = false;
      for (let i = 0; i < lines.length; i++) {
        const done = inlineCall(dp, lines[i], name, bodies);
        if (!done) continue;
        lines[i] = done.line;
        if (infos)
          infos[i] = spliceCall(
            infos[i],
            done.callee,
            bodies.get(done.callee)!.info,
            done.returns,
          );
        replaced.add(done.callee);
        edited = true;
      }
      if (edited) {
        dp.files.set(name, lines.join("\n"));
        changed = true;
      }
    }
  }

  // Names still mentioned anywhere (tags, schedules, `if function`, ...) keep their file.
  const refs = referenceCounts(dp, otherFiles);
  for (const name of replaced) if (!refs.has(name)) dropFunction(dp, name);
}

/** Every function that may be inlined and is one command that doesn't call itself. */
function soleBodies(dp: Datapack): Map<string, Body> {
  const keeps = keepsFile(dp);
  const bodies = new Map<string, Body>();
  for (const [name, text] of dp.files) {
    if (keeps(name)) continue;
    const sole = soleCommand(text);
    if (!sole || sole.cmd.split(" ").includes(`${dp.name}:${name}`)) continue;
    bodies.set(name, {
      cmd: sole.cmd,
      info: dp.lineInfo.get(name)?.[sole.index] ?? UNKNOWN_LINE,
    });
  }
  return bodies;
}

/** The lone command of `text` and its line index, or `undefined` if it has more, none, or can't be inlined. */
function soleCommand(text: string): { cmd: string; index: number } | undefined {
  const lines = text.split("\n");
  const indices = lines.flatMap((line, i) =>
    line.trim() && !line.startsWith("#") ? [i] : [],
  );
  if (indices.length !== 1) return undefined;
  const cmd = lines[indices[0]];
  // A macro line needs its own function, and `return` would exit the caller instead.
  if (cmd.startsWith("$") || /\breturn\b/.test(cmd)) return undefined;
  return { cmd, index: indices[0] };
}

/** `line` in `caller` with its call to a one-command body replaced by the command, or undefined. */
function inlineCall(
  dp: Datapack,
  line: string,
  caller: string,
  bodies: Map<string, Body>,
): { line: string; callee: string; returns: boolean } | undefined {
  const match = CALL.exec(line);
  const prefix = `${dp.name}:`;
  if (!match || !match[3].startsWith(prefix)) return undefined;
  const [, exec, ret, ref] = match;
  const callee = ref.slice(prefix.length);
  const body = bodies.get(callee)?.cmd;
  // `return run` would stop a forking command after its first entity.
  if (body === undefined || callee === caller || (ret && FORKS.test(body)))
    return undefined;
  const rewritten = ret
    ? `${exec ?? ""}return run ${body}`
    : exec
      ? `${exec.slice(0, -" run ".length)} ${runClause(body)}`
      : body;
  return { line: rewritten, callee, returns: !!ret };
}
