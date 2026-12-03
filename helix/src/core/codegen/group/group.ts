// Moves runs of lines that share leading `execute` clauses into one call.
import type { Datapack } from "../../ir/datapack";
import { privateChild } from "../../private-fn";
import { functionCall, underClauses, withoutClauses } from "../../ir/generate";
import { callLine, chainLine, COMMENT_LINE } from "../../ir/line-info";
import type { Line, Run } from "./types";
import { reaches } from "./reach";
import { findRuns, splitAtBlockers, worthGrouping } from "./runs";
import { clauseDeps, touches } from "./touch";
import { tagTypes } from "../infer-types";

/** Groups repeated `execute` prefixes in every function file of `dp`. */
export function groupExecutePrefixes(dp: Datapack): void {
  // Allowed functions are grouped too: an allow covers what its function calls.
  const reachOf = reaches(dp);
  const tagType = tagTypes(dp);
  const touchOf = touches(dp, tagType);
  const reorder = dp.optimize.reorderForks !== false;

  const queue = [...dp.files.keys()];
  // Group files are queued too, so a group can hold a smaller group.
  for (const name of queue) {
    const infos = dp.lineInfo.get(name);
    if (!infos) continue;
    const text = dp.files.get(name)!;
    const texts = text ? text.split("\n") : [];
    if (texts.length !== infos.length) {
      throw new Error(
        `Line info for '${name}' has ${infos.length} lines, the file ${texts.length}`,
      );
    }
    const sources = dp.sourceMap.get(name);
    const lines = texts.map(
      (lineText, i): Line => ({ text: lineText, source: sources?.[i], info: infos[i] }),
    );

    let runCount = 0;
    const call = (part: Run): Line[] => {
      const lead = part.lines.findIndex((line) => !line.info.comment);
      const body = part.lines.slice(lead);
      const source = body[0].source;
      // The comment above the run stays in the caller, so the child restates it.
      if (dp.debug.comments && source)
        body.unshift({
          text: `# ${source}`,
          source: undefined,
          info: COMMENT_LINE,
        });
      const clauses = part.shared.map((clause) => clause.text);
      let child: string;
      do child = privateChild(name, `group_${runCount++}`, dp.layout);
      while (dp.files.has(child) || dp.inlined.has(child));

      dp.files.set(
        child,
        body
          .map((line) =>
            line.info.comment ? line.text : withoutClauses(line.text, clauses),
          )
          .join("\n"),
      );
      dp.lineInfo.set(
        child,
        body.map((line) =>
          line.info.comment
            ? line.info
            : { ...line.info, clauses: line.info.clauses.slice(clauses.length) },
        ),
      );
      if (sources)
        dp.sourceMap.set(
          child,
          body.map((line) => line.source),
        );
      queue.push(child);
      const callText = underClauses(clauses, functionCall(dp, child));
      const info = chainLine(part.shared, callLine(child));
      return [...part.lines.slice(0, lead), { text: callText, source, info }];
    };

    const out: Line[] = [];
    for (const run of findRuns(lines, reachOf, reorder)) {
      const deps = clauseDeps(run.shared, tagType);
      for (const part of splitAtBlockers(run, reachOf, touchOf, deps)) {
        out.push(
          ...(worthGrouping(part)
            ? call(part)
            : part.lines.map((line) => line.original ?? line)),
        );
      }
    }
    if (out.length === lines.length && out.every((line, i) => line === lines[i]))
      continue;
    dp.files.set(name, out.map((line) => line.text).join("\n"));
    dp.lineInfo.set(
      name,
      out.map((line) => line.info),
    );
    if (sources)
      dp.sourceMap.set(
        name,
        out.map((line) => line.source),
      );
  }
}
