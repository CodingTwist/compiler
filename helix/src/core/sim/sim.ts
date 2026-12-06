// The simulator's world: scores, storage, entities and blocks, and running functions over them.
import { CommandError } from "./compute";
import { runCommand, Return } from "./commands";
import type { Compound } from "./nbt";
import { canonicalUuid, uuidFromInts } from "./selector";
import type { SimEntity, SimSource, V3 } from "./types";

/** The world a {@link Sim} runs in. */
export interface SimOptions {
  /** The block id at a block position. Defaults to air everywhere. */
  readonly block?: (x: number, y: number, z: number) => string;
  /** Members of vanilla block tags the pack tests, e.g. `{ "minecraft:air": ["minecraft:air"] }`. */
  readonly blockTags?: Readonly<Record<string, readonly string[]>>;
  /** The game's `maxCommandChainLength`; one chain stops after this many commands. */
  readonly commandLimit?: number;
  /**
   * Milliseconds each command adds to the stopwatch clock, which also gains 50 per tick.
   * Defaults to 0, so a stopwatch only moves between ticks.
   */
  readonly msPerCommand?: number;
}

/** Thrown when a chain runs out of commands; unwinds to where the chain started. */
class ChainLimit extends Error {}

/**
 * Runs a built datapack's functions without the game, for tests. Covers the command subset
 * helix packs emit and throws on anything else.
 *
 *   const sim = new Sim(buildDatapack(dp), { block: (x, y) => (y < 64 ? "minecraft:stone" : "minecraft:air") });
 *   sim.load();
 *   sim.run("execute positioned 0 70 0 run function demo:spawn");
 *   sim.tick();
 *   expect(sim.errors).toEqual([]);
 */
export class Sim {
  /** Live entities, in summon order. */
  readonly entities: SimEntity[] = [];
  /** Commands that failed as they would in game (int overflow, missing score...), with why. */
  readonly errors: string[] = [];
  /** Text every `say` has printed, so a pack can report to its test runner. */
  readonly said: string[] = [];
  private readonly scores = new Map<string, number>();
  private readonly storages = new Map<string, Compound>();
  /** Blocks placed by `setblock`/`fill`, over `options.block`. */
  private readonly placed = new Map<string, string>();
  private nextUuid = 1;
  /** Game ticks run so far. */
  /** Game ticks run so far, as `time query gametime` reads it. */
  get gametime(): number {
    return this.time;
  }
  private time = 0;
  /** Functions waiting on `schedule`, by the tick they run at. */
  private readonly scheduled: { id: string; at: number }[] = [];
  /** Commands the running chain has left, as the game counts them; unlimited outside one. */
  private quota = Infinity;
  /** Commands charged so far, for the stopwatch clock. */
  private charged = 0;
  /** Each stopwatch's start, on the {@link millis} clock. */
  readonly stopwatches = new Map<string, number>();

  /** The clock stopwatches read, in milliseconds: 50 per tick plus `msPerCommand` per command. */
  get millis(): number {
    return this.time * 50 + this.charged * (this.options.msPerCommand ?? 0);
  }

  constructor(
    readonly files: ReadonlyMap<string, string>,
    readonly options: SimOptions = {},
  ) {}

  /** Runs the `#minecraft:load` functions. */
  load(): void {
    this.callTag("minecraft:load");
  }

  /** Runs one game tick: the `#minecraft:tick` functions, then any scheduled ones now due. */
  tick(): void {
    this.time++;
    this.callTag("minecraft:tick");
    const due = this.scheduled.filter((entry) => entry.at <= this.time);
    this.scheduled.splice(
      0,
      this.scheduled.length,
      ...this.scheduled.filter((entry) => entry.at > this.time),
    );
    for (const entry of due)
      this.chain(entry.id, () => this.callCaught(entry.id));
  }

  /** Queues `id` to run `ticks` from now; `replace` drops its earlier entries first. */
  schedule(id: string, ticks: number, replace: boolean): void {
    if (replace) this.unschedule(id);
    this.scheduled.push({ id, at: this.time + ticks });
  }

  /** Drops every queued run of `id`; returns how many there were. */
  unschedule(id: string): number {
    const before = this.scheduled.length;
    this.scheduled.splice(
      0,
      before,
      ...this.scheduled.filter((entry) => entry.id !== id),
    );
    return before - this.scheduled.length;
  }

  /** Runs one command as the server, at the world origin unless `source` says otherwise. */
  run(command: string, source: Partial<Omit<SimSource, "sim">> = {}): number {
    const src: SimSource = { sim: this, self: null, at: [0, 0, 0], ...source };
    return this.chain(command, () => {
      try {
        return runCommand(this, command, src);
      } catch (error) {
        if (error instanceof Return) return error.value;
        if (!(error instanceof CommandError)) throw error;
        this.errors.push(`${command}: ${error.message}`);
        return 0;
      }
    });
  }

  /** Calls `id` as the server, logging a failure instead of throwing, as a chain start does. */
  private callCaught(id: string): number {
    try {
      return this.call(id, { sim: this, self: null, at: [0, 0, 0] });
    } catch (error) {
      if (!(error instanceof CommandError)) throw error;
      this.errors.push(`function ${id}: ${error.message}`);
      return 0;
    }
  }

  /**
   * Counts one command against the running chain. Matches the game's charges: each command
   * run (per source), each `execute` clause, and each function call cost 1.
   */
  charge(): void {
    this.charged++;
    if (--this.quota < 0) throw new ChainLimit();
  }

  /** Runs `body` as a fresh chain; running out of commands stops it, as in game, and logs why. */
  private chain(root: string, body: () => number): number {
    const limit = this.options.commandLimit ?? 65536;
    this.quota = limit;
    try {
      return body();
    } catch (error) {
      if (!(error instanceof ChainLimit)) throw error;
      this.errors.push(
        `chain limit: stopped after ${limit} commands (${root})`,
      );
      return 0;
    } finally {
      this.quota = Infinity;
    }
  }

  /**
   * Runs a function (`ns:path`) line by line; returns its `return` value, or 0. `args` fill a
   * macro's `$(name)`s; like the game, a missing one fails the whole call.
   */
  call(id: string, src: SimSource, args?: Compound): number {
    const [ns, path] = id.split(":");
    const body = this.file(ns, ["function", "functions"], path, ".mcfunction");
    if (body === undefined) throw new Error(`no function ${id}`);
    this.charge();
    const lines = body.split("\n");
    if (lines.some((line) => line.startsWith("$"))) {
      const missing = [...body.matchAll(/\$\(([a-zA-Z0-9_]+)\)/g)].find(
        ([, key]) => args?.[key] === undefined,
      );
      if (missing) {
        this.errors.push(`${id}: missing macro argument ${missing[1]}`);
        return 0;
      }
    }
    for (let line of lines) {
      if (!line.trim() || line.startsWith("#")) continue;
      if (line.startsWith("$"))
        line = line
          .slice(1)
          .replace(/\$\(([a-zA-Z0-9_]+)\)/g, (_, key) => String(args![key]));
      try {
        runCommand(this, line, src);
      } catch (error) {
        if (error instanceof Return) return error.value;
        if (!(error instanceof CommandError)) throw error;
        this.errors.push(`${id}: ${line}: ${error.message}`);
      }
    }
    return 0;
  }

  /** A score, or undefined when it's unset. `holder` is a name or an entity's UUID. */
  score(holder: string, objective: string): number | undefined {
    return this.scores.get(`${holder} ${objective}`);
  }

  setScore(holder: string, objective: string, value: number): void {
    this.scores.set(`${holder} ${objective}`, value);
  }

  /** Un-sets `holder`'s score on `objective`, or on every objective; holder `*` means everyone. */
  resetScore(holder: string, objective?: string): void {
    for (const key of this.scores.keys()) {
      if (
        holder === "*" && objective
          ? key.endsWith(` ${objective}`)
          : objective
            ? key === `${holder} ${objective}`
            : key.startsWith(`${holder} `)
      )
        this.scores.delete(key);
    }
  }

  /** A command storage compound, created empty on first use. */
  storage(id: string): Compound {
    const key = id.includes(":") ? id : `minecraft:${id}`;
    if (!this.storages.has(key)) this.storages.set(key, {});
    return this.storages.get(key)!;
  }

  /** Adds an entity. `Tags` and `UUID` in `nbt` become its tags and UUID. */
  summon(type: string, pos: V3, nbt: Compound = {}): SimEntity {
    const ints = nbt.UUID as number[] | undefined;
    const uuid = ints
      ? uuidFromInts(ints)
      : canonicalUuid(`0-0-0-0-${(this.nextUuid++).toString(16)}`)!;
    const entity: SimEntity = {
      uuid,
      type: type.includes(":") ? type : `minecraft:${type}`,
      tags: new Set((nbt.Tags as string[] | undefined) ?? []),
      nbt: { ...structuredClone(nbt), Pos: [...pos] },
    };
    this.entities.push(entity);
    return entity;
  }

  kill(entity: SimEntity): void {
    this.entities.splice(this.entities.indexOf(entity), 1);
    this.resetScore(entity.uuid);
  }

  /** Whether the block at `pos` is `id`, or in `#tag`, with every state `id` names. */
  blockIs(pos: V3, id: string): boolean {
    const [x, y, z] = pos.map(Math.floor);
    const block = splitStates(
      this.placed.get(`${x} ${y} ${z}`) ??
        this.options.block?.(x, y, z) ??
        "minecraft:air",
    );
    const wanted = splitStates(id);
    return (
      this.tagMembers("block", wanted.name).has(block.name) &&
      wanted.states.every((state) => block.states.includes(state))
    );
  }

  /** Places `id` (block entity data dropped) at a block position. */
  setBlock(pos: V3, id: string): void {
    const block = id.split("{")[0];
    this.placed.set(
      pos.map(Math.floor).join(" "),
      block.includes(":") ? block : `minecraft:${block}`,
    );
  }

  private tagMembers(
    registry: string,
    id: string,
    seen = new Set<string>(),
  ): Set<string> {
    if (!id.startsWith("#"))
      return new Set([id.includes(":") ? id : `minecraft:${id}`]);
    const name = id.slice(1).includes(":")
      ? id.slice(1)
      : `minecraft:${id.slice(1)}`;
    const out = new Set<string>();
    if (seen.has(name)) return out;
    seen.add(name);
    const [ns, path] = name.split(":");
    const json = this.file(
      ns,
      [`tags/${registry}`, `tags/${registry}s`],
      path,
      ".json",
    );
    const given =
      registry === "block" ? this.options.blockTags?.[name] : undefined;
    if (!json && !given)
      throw new Error(
        `unknown ${registry} tag #${name}; pass block tags in SimOptions.blockTags`,
      );
    const values: unknown[] = json ? JSON.parse(json).values : given!;
    for (const value of values) {
      const member =
        typeof value === "string" ? value : (value as { id: string }).id;
      for (const nested of this.tagMembers(registry, member, seen))
        out.add(nested);
    }
    return out;
  }

  private callTag(name: string): void {
    const [ns, path] = name.split(":");
    if (!this.file(ns, ["tags/function", "tags/functions"], path, ".json"))
      return;
    // Like the game, each tag member is its own chain.
    for (const id of this.tagMembers("function", `#${name}`)) {
      this.chain(id, () => this.callCaught(id));
    }
  }

  private file(
    ns: string,
    folders: string[],
    path: string,
    ext: string,
  ): string | undefined {
    for (const folder of folders) {
      const body = this.files.get(`data/${ns}/${folder}/${path}${ext}`);
      if (body !== undefined) return body;
    }
    return undefined;
  }
}

/** Splits `id[k=v,...]` into its id and its `k=v` states. */
function splitStates(id: string): { name: string; states: string[] } {
  const [name, rest] = id.split("[");
  const states = rest ? rest.replace("]", "").split(",").filter(Boolean) : [];
  return { name, states };
}
