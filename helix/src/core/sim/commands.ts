// Runs one command line against the simulator. Returns the command's result value.
import { CommandError, evalFloat, evalInt, parseProvider } from "./compute";
import { execute } from "./execute";
import { data, dataTarget } from "./data";
import { scoreboard } from "./scoreboard";
import { getPath, parseSnbt, type Compound } from "./nbt";
import { select } from "./selector";
import type { Sim } from "./sim";
import { splitArgs } from "./tokens";
import type { SimEntity, SimSource, V3 } from "./types";

/** Thrown by `return` to end the running function with a value. */
export class Return {
  constructor(readonly value: number) {}
}

export const fail = (why: string): never => {
  throw new CommandError(why);
};

/** Reads `~ ~1 5` relative to the source position, or `^ ^ ^2` along the source's rotation. */
export function parsePos(
  words: string[],
  at: V3,
  src?: Pick<SimSource, "rot" | "eyes">,
): V3 {
  if (words[0].startsWith("^")) {
    const [left, up, forward] = words.map((word) => +(word.slice(1) || 0));
    const [yaw, pitch] = (src?.rot ?? [0, 0]).map((degrees) => (degrees * Math.PI) / 180);
    const forwardAxis = [
      -Math.sin(yaw) * Math.cos(pitch),
      -Math.sin(pitch),
      Math.cos(yaw) * Math.cos(pitch),
    ];
    const upAxis = [
      -Math.sin(yaw) * Math.sin(pitch),
      Math.cos(pitch),
      Math.cos(yaw) * Math.sin(pitch),
    ];
    const leftAxis = [Math.cos(yaw), 0, Math.sin(yaw)];
    // Players' eyes; other entities' eye heights aren't modelled.
    const base = src?.eyes ? [at[0], at[1] + 1.62, at[2]] : at;
    return [0, 1, 2].map(
      (i) => base[i] + leftAxis[i] * left + upAxis[i] * up + forwardAxis[i] * forward,
    ) as V3;
  }
  return [0, 1, 2].map((i) =>
    words[i].startsWith("~") ? at[i] + +(words[i].slice(1) || 0) : +words[i],
  ) as V3;
}

/** The score holders a holder argument names: `@s`, a selector, or a fake player. */
export function holders(sim: Sim, arg: string, src: SimSource): string[] {
  return arg.startsWith("@")
    ? select(sim.entities, arg, src).map((entity) => entity.uuid)
    : [arg];
}

/** The one entity a target argument must pick. */
export function one(sim: Sim, arg: string, src: SimSource): SimEntity {
  const found = select(sim.entities, arg, src);
  return found.length === 1
    ? found[0]
    : fail(`expected one entity for ${arg}, got ${found.length}`);
}

export function runCommand(sim: Sim, line: string, src: SimSource): number {
  const words = splitArgs(line);
  // As in game: `execute` is charged per clause, `function` as the call it makes, and `return run` not at all.
  if (
    words[0] !== "execute" &&
    words[0] !== "function" &&
    !(words[0] === "return" && words[1] === "run")
  )
    sim.charge();
  switch (words[0]) {
    case "function": {
      if (words[2] === undefined) return sim.call(words[1], src);
      const args =
        words[2] === "with"
          ? getPath(dataTarget(sim, words[3], words[4], src), words[5] ?? "{}")
          : parseSnbt(words[2]);
      if (args === undefined || typeof args !== "object" || Array.isArray(args))
        return fail(`no macro arguments for ${line}`);
      return sim.call(words[1], src, args);
    }
    case "return":
      if (words[1] === "run")
        throw new Return(runCommand(sim, words.slice(2).join(" "), src));
      if (words[1] === "fail") throw new Return(0);
      throw new Return(+words[1]);
    case "execute":
      return execute(sim, words.slice(1), src);
    case "scoreboard":
      return scoreboard(sim, words, src);
    case "tag": {
      const targets = select(sim.entities, words[1], src);
      for (const entity of targets) {
        if (words[2] === "add") entity.tags.add(words[3]);
        else entity.tags.delete(words[3]);
      }
      return targets.length;
    }
    case "data":
      return data(sim, words, src);
    case "summon": {
      const pos = words.length > 2 ? parsePos(words.slice(2, 5), src.at) : src.at;
      sim.summon(words[1], pos, words[5] ? (parseSnbt(words[5]) as Compound) : {});
      return 1;
    }
    case "kill": {
      const targets = select(sim.entities, words[1] ?? "@s", src);
      targets.forEach((entity) => sim.kill(entity));
      return targets.length;
    }
    case "compute": {
      if (words[1] !== "default") throw new Error(`unsupported: ${line}`);
      const source = computeSource(sim, src);
      if (words[2] === "integer") return evalInt(parseProvider(words[3]), source);
      const value =
        evalFloat(parseProvider(words[3]), source) *
        Math.fround(words[4] === undefined ? 1 : +words[4]);
      return Number.isFinite(value)
        ? Math.floor(Math.fround(value))
        : fail(`not finite: ${value}`);
    }
    case "teleport":
    case "tp": {
      // Rotation (`facing ...`, yaw pitch) isn't tracked, except copied by a teleport onto an entity.
      if (words.length === 3) {
        const [destination] = select(sim.entities, words[2], src);
        if (!destination) return 0;
        const movers = select(sim.entities, words[1], src);
        for (const entity of movers) {
          entity.nbt.Pos = [...(destination.nbt.Pos as number[])];
          if (destination.nbt.Rotation) entity.nbt.Rotation = [...(destination.nbt.Rotation as number[])];
        }
        return movers.length;
      }
      const own = words.length === 4;
      const targets = own
        ? src.self
          ? [src.self]
          : []
        : select(sim.entities, words[1], src);
      const pos = parsePos(own ? words.slice(1, 4) : words.slice(2, 5), src.at);
      for (const entity of targets) entity.nbt.Pos = [...pos];
      return targets.length;
    }
    case "setblock":
      if (words[5] && words[5] !== "replace") throw new Error(`unsupported: ${line}`);
      sim.setBlock(parsePos(words.slice(1, 4), src.at), words[4]);
      return 1;
    case "fill": {
      if (words[8] && words[8] !== "replace") throw new Error(`unsupported: ${line}`);
      const [from, to] = [
        parsePos(words.slice(1, 4), src.at),
        parsePos(words.slice(4, 7), src.at),
      ].map((corner) => corner.map(Math.floor));
      const [lo, hi] = [
        from.map((value, i) => Math.min(value, to[i])),
        from.map((value, i) => Math.max(value, to[i])),
      ];
      const count =
        (hi[0] - lo[0] + 1) * (hi[1] - lo[1] + 1) * (hi[2] - lo[2] + 1);
      if (count > 32768) fail(`too many blocks: ${count}`);
      for (let x = lo[0]; x <= hi[0]; x++)
        for (let y = lo[1]; y <= hi[1]; y++)
          for (let z = lo[2]; z <= hi[2]; z++) sim.setBlock([x, y, z], words[7]);
      return count;
    }
    case "schedule":
      return schedule(sim, words);
    case "random": {
      const [lo, hi] = (
        /^(-?\d+)\.\.(-?\d+)$/.exec(words[2] ?? "") ?? fail(`unsupported: ${line}`)
      )
        .slice(1)
        .map(Number);
      if (words[1] !== "value" || words.length > 3)
        throw new Error(`unsupported: ${line}`);
      return lo + Math.floor(Math.random() * (hi - lo + 1));
    }
    case "time":
      if (words[1] !== "query" || words[2] !== "gametime")
        throw new Error(`unsupported: ${line}`);
      return sim.gametime;
    case "stopwatch":
      return stopwatch(sim, words);
    case "say":
      sim.said.push(line.slice(4));
      return 1;
    // Output only: nothing a pack can read back.
    case "tellraw":
    case "title":
    case "particle":
    case "playsound":
    case "bossbar":
    case "advancement":
      return 1;
    // The Sim has no chunks: every position is loaded.
    case "forceload":
      return 1;
    default:
      throw new Error(`unsupported command: ${line}`);
  }
}

const TICKS: Record<string, number> = { t: 1, s: 20, d: 24000 };

/** `schedule function <id> <time> [append|replace]` and `schedule clear <id>`. */
function schedule(sim: Sim, words: string[]): number {
  if (words[1] === "clear") return sim.unschedule(words[2]);
  const [, amount, unit] =
    /^([\d.]+)([tsd]?)$/.exec(words[3]) ?? fail(`bad time: ${words[3]}`);
  const ticks = Math.round(+amount * (TICKS[unit] ?? 1));
  if (ticks < 1) fail("time must be positive");
  sim.schedule(words[2], ticks, words[4] !== "append");
  return 1;
}

const computeSource = (sim: Sim, src: SimSource) => ({
  score: (holder: string | null, objective: string) =>
    holder === null
      ? src.self
        ? sim.score(src.self.uuid, objective)
        : undefined
      : sim.score(holder, objective),
  storage: (id: string, path: string) => {
    const tag = getPath(sim.storage(id), path);
    return typeof tag === "number" ? tag : undefined;
  },
  provider: (registry: string, id: string) => {
    const [ns, path] = id.includes(":") ? id.split(":") : ["minecraft", id];
    const json = sim.files.get(`data/${ns}/${registry}/${path}.json`);
    return json === undefined
      ? fail(`no ${registry} ${id}`)
      : parseProvider(json);
  },
});

/** `stopwatch create|restart|query|remove <id> [scale]`, failing like the game on a missing or duplicate id. */
function stopwatch(sim: Sim, words: string[]): number {
  const [, action, id, scale] = words;
  const start = sim.stopwatches.get(id);
  if (action === "create") {
    if (start !== undefined) fail(`stopwatch ${id} already exists`);
    sim.stopwatches.set(id, sim.millis);
    return 1;
  }
  if (start === undefined) fail(`no stopwatch ${id}`);
  if (action === "restart") sim.stopwatches.set(id, sim.millis);
  else if (action === "remove") sim.stopwatches.delete(id);
  else if (action === "query") return Math.trunc(((sim.millis - start!) / 1000) * Number(scale ?? 1));
  else throw new Error(`unsupported: stopwatch ${action}`);
  return 1;
}
