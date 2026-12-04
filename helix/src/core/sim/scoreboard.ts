// The `scoreboard players` command. Objectives aren't tracked, so any name works.
import { fail, holders } from "./commands";
import type { Sim } from "./sim";
import type { SimSource } from "./types";

/** Runs `scoreboard ...` (tokens `t`) and returns its result. */
export function scoreboard(sim: Sim, words: string[], src: SimSource): number {
  if (words[1] === "objectives") return 0; // objectives aren't tracked: any name works
  const [verb, holder, objective] = [words[2], words[3], words[4]];
  // The game refuses to load a function with this, so it's a pack bug, not a failed command.
  if ((verb === "add" || verb === "remove") && +words[5] < 0)
    throw new Error(`negative amount won't parse: ${words.join(" ")}`);
  const targets = holders(sim, holder, src);
  const int = (value: number) => value | 0;
  let last = 0;
  for (const target of targets) {
    const cur = sim.score(target, objective) ?? 0;
    switch (verb) {
      case "set":
        sim.setScore(target, objective, (last = +words[5]));
        break;
      case "add":
        sim.setScore(target, objective, (last = int(cur + +words[5])));
        break;
      case "remove":
        sim.setScore(target, objective, (last = int(cur - +words[5])));
        break;
      case "reset":
        sim.resetScore(target, objective);
        break;
      case "enable":
        // The game creates the score at 0 when it unlocks it; which players may /trigger isn't modelled.
        if (sim.score(target, objective) === undefined)
          sim.setScore(target, objective, 0);
        break;
      case "get":
        return (
          sim.score(target, objective) ??
          fail(`no score ${objective} for ${holder}`)
        );
      case "operation":
        for (const source of holders(sim, words[6], src)) {
          const left = sim.score(target, objective) ?? 0;
          const right = sim.score(source, words[7]) ?? 0;
          const ops: Record<string, () => number | undefined> = {
            "=": () => right,
            "+=": () => int(left + right),
            "-=": () => int(left - right),
            "*=": () => Math.imul(left, right),
            "/=": () =>
              right === 0 ? undefined : int(Math.floor(left / right)),
            "%=": () =>
              right === 0 ? undefined : left - Math.floor(left / right) * right,
            "<": () => Math.min(left, right),
            ">": () => Math.max(left, right),
            "><": () => (sim.setScore(source, words[7], left), right),
          };
          if (!ops[words[5]])
            throw new Error(`unsupported operation ${words[5]}`);
          const result = ops[words[5]]() ?? left;
          sim.setScore(target, objective, (last = result));
        }
        break;
      default:
        throw new Error(`unsupported: ${words.join(" ")}`);
    }
  }
  return last;
}
