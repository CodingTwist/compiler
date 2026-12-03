// The `execute` command: context changes, conditions and stores, then `run`.
import { CommandError } from "./compute";
import { holders, one, parsePos, runCommand } from "./commands";
import { getPath, setPath } from "./nbt";
import { select } from "./selector";
import type { Sim } from "./sim";
import { parseRange } from "./tokens";
import type { SimSource } from "./types";

type Store = (result: number, success: boolean) => void;

/** Runs the subcommands in `t` (everything after `execute`). Returns the last branch's result. */
export function execute(
  sim: Sim,
  words: string[],
  src: SimSource,
  stores: Store[] = [],
  charged = new Set<number>(),
): number {
  // The game charges each clause once, however many sources it forks into.
  if (words.length > 0 && words[0] !== "run" && !charged.has(words.length)) {
    charged.add(words.length);
    sim.charge();
  }
  const next = (skip: number, source: SimSource = src) =>
    execute(sim, words.slice(skip), source, stores, charged);
  const finish = (result: number, success: boolean) => {
    for (const store of stores) store(result, success);
    return result;
  };
  if (words.length === 0) return finish(1, true); // every condition passed
  switch (words[0]) {
    case "run":
      try {
        return finish(runCommand(sim, words.slice(1).join(" "), src), true);
      } catch (error) {
        if (!(error instanceof CommandError)) throw error;
        sim.errors.push(`${words.slice(1).join(" ")}: ${error.message}`);
        return finish(0, false);
      }
    case "as": {
      let last = 0;
      for (const entity of select(sim.entities, words[1], src))
        last = next(2, { ...src, self: entity });
      return last;
    }
    case "at": {
      let last = 0;
      for (const entity of select(sim.entities, words[1], src))
        last = next(2, {
          ...src,
          at: [...(entity.nbt.Pos as [number, number, number])],
          rot: entity.nbt.Rotation as [number, number] | undefined,
        });
      return last;
    }
    case "anchored":
      return next(2, { ...src, eyes: words[1] === "eyes" });
    case "positioned":
      if (words[1] === "as") {
        let last = 0;
        for (const entity of select(sim.entities, words[2], src))
          last = next(3, {
            ...src,
            at: [...(entity.nbt.Pos as [number, number, number])],
          });
        return last;
      }
      return next(4, {
        ...src,
        at: parsePos(words.slice(1, 4), src.at, src),
        eyes: false,
      });
    case "summon":
      return next(2, { ...src, self: sim.summon(words[1], [...src.at]) });
    case "align":
      return next(2, {
        ...src,
        at: src.at.map((coord, i) =>
          words[1].includes("xyz"[i]) ? Math.floor(coord) : coord,
        ) as typeof src.at,
      });
    case "if":
    case "unless": {
      const [ok, used] = condition(sim, words, src);
      if (ok !== (words[0] === "if")) return finish(0, false);
      return next(used);
    }
    case "store": {
      const [kind, into] = [words[1], words[2]];
      const pick = (result: number, success: boolean) => (kind === "success" ? +success : result);
      if (into === "score") {
        const targets = holders(sim, words[3], src);
        const store: Store = (result, success) =>
          targets.forEach((holder) => sim.setScore(holder, words[4], pick(result, success)));
        return execute(sim, words.slice(5), src, [...stores, store], charged);
      }
      if (into === "storage" || into === "entity") {
        const root =
          into === "storage" ? sim.storage(words[3]) : one(sim, words[3], src).nbt;
        const [path, type, scale] = [words[4], words[5], +words[6]];
        const store: Store = (result, success) => {
          const value = pick(result, success) * scale;
          setPath(
            root,
            path,
            type === "float"
              ? Math.fround(value)
              : type === "double"
                ? value
                : Math.trunc(value),
          );
        };
        return execute(sim, words.slice(7), src, [...stores, store], charged);
      }
      if (into === "bossbar")
        return execute(sim, words.slice(5), src, stores, charged);
      throw new Error(`unsupported store ${into}`);
    }
    default:
      throw new Error(`unsupported execute subcommand ${words[0]}`);
  }
}

/** Tests an `if`/`unless` clause. Returns whether it holds and how many tokens it used. */
function condition(sim: Sim, words: string[], src: SimSource): [boolean, number] {
  switch (words[1]) {
    case "score": {
      const holder = (arg: string) =>
        arg.startsWith("@") ? one(sim, arg, src).uuid : arg;
      const left = sim.score(holder(words[2]), words[3]);
      if (words[4] === "matches")
        return [left !== undefined && parseRange(words[5])(left), 6];
      const right = sim.score(holder(words[5]), words[6]);
      if (left === undefined || right === undefined) return [false, 7];
      const cmp: Record<string, boolean> = {
        "<": left < right,
        "<=": left <= right,
        "=": left === right,
        ">=": left >= right,
        ">": left > right,
      };
      return [cmp[words[4]], 7];
    }
    case "entity":
      return [select(sim.entities, words[2], src).length > 0, 3];
    case "block":
      return [sim.blockIs(parsePos(words.slice(2, 5), src.at), words[5]), 6];
    case "data": {
      const root =
        words[2] === "storage" ? sim.storage(words[3]) : one(sim, words[3], src).nbt;
      return [getPath(root, words[4]) !== undefined, 5];
    }
    default:
      throw new Error(`unsupported condition ${words[1]}`);
  }
}
