// Points the CLI at a `.minecraft` folder: output paths, its worlds, and datapack errors in
// its log.
//
//   minecraft: { dir: process.env.MINECRAFT_DIR, world: "Test" }   // helix.config.ts
//   helix build --world Other      helix worlds      helix log      helix build --out dist/pack.zip
import fs from "fs";
import os from "os";
import path from "path";
import type { HelixConfig } from "@helix-mc/helix";

/** The resolved instance: its `.minecraft` folder and the world save to use. */
export interface MinecraftTarget {
  dir: string;
  world: string;
}

const expandHome = (file: string) =>
  file === "~" || file.startsWith("~/") ? path.join(os.homedir(), file.slice(1)) : file;

/** The `.minecraft` folder from the config, or undefined when unset (e.g. in CI). */
export function minecraftDir(
  config: HelixConfig,
  root: string,
): string | undefined {
  const dir = config.minecraft?.dir;
  if (!dir) return undefined;
  const abs = path.resolve(root, expandHome(dir));
  // Fail loudly: a typo must not silently write the pack somewhere else.
  if (!fs.existsSync(path.join(abs, "saves")))
    throw new Error(`helix: minecraft.dir ${abs} has no saves/ folder`);
  return abs;
}

/** The instance and world to build into, or undefined without `minecraft.dir`. */
export function minecraftTarget(
  config: HelixConfig,
  root: string,
  worldFlag?: string,
): MinecraftTarget | undefined {
  const dir = minecraftDir(config, root);
  if (!dir) {
    if (worldFlag)
      throw new Error("helix: --world needs minecraft.dir in the config");
    return undefined;
  }
  const name = worldFlag ?? config.minecraft?.world;
  const world = name && path.join(dir, "saves", name);
  if (!world || !fs.existsSync(world)) {
    const known = listWorlds(dir)
      .map((found) => found.name)
      .join(", ");
    throw new Error(
      `helix: ${name ? `no world "${name}"` : "no world set (minecraft.world or --world)"} - worlds: ${known}`,
    );
  }
  return { dir, world };
}

/**
 * Output folders: `--out`, else the minecraft world (and `resourcepacks/`), else `config.out`.
 *
 * `resourcePackIfAssets` marks a derived resource pack, written only when the pack has assets.
 */
export function resolveOut(
  config: HelixConfig,
  root: string,
  mc: MinecraftTarget | undefined,
  outFlag?: string,
): { datapack: string; resourcePack?: string; resourcePackIfAssets?: boolean } {
  const rp =
    config.out?.resourcePack && path.resolve(root, config.out.resourcePack);
  if (outFlag) return { datapack: path.resolve(outFlag), resourcePack: rp };
  if (mc)
    return {
      datapack: path.join(mc.world, "datapacks", config.name),
      resourcePack: path.join(mc.dir, "resourcepacks", config.name),
      resourcePackIfAssets: true,
    };
  return {
    datapack: path.resolve(root, config.out?.datapack ?? `out/${config.name}`),
    resourcePack: rp,
  };
}

/** The instance's world saves, most recently played first. */
export function listWorlds(
  dir: string,
): { name: string; playedMs: number; datapacks: string[] }[] {
  const saves = path.join(dir, "saves");
  if (!fs.existsSync(saves)) return [];
  return fs
    .readdirSync(saves)
    .filter((folder) => fs.existsSync(path.join(saves, folder, "level.dat")))
    .map((name) => {
      const packs = path.join(saves, name, "datapacks");
      return {
        name,
        playedMs: fs.statSync(path.join(saves, name, "level.dat")).mtimeMs,
        datapacks: fs.existsSync(packs) ? fs.readdirSync(packs) : [],
      };
    })
    .sort((left, right) => right.playedMs - left.playedMs);
}

/** One datapack load error from the game log. */
export interface LogError {
  time: string;
  /** The function that failed to load, and the 1-based line in it, when the game says. */
  fn?: string;
  line?: number;
  message: string;
}

const ENTRY = /^\[([\d:]+)\] \[[^\]]+\/(?:ERROR|WARN)\]: (.*)$/;
const PACK_ERROR =
  /^(Failed to load function|Registry loading errors|Failed to load builder|Failed to load level data or datapacks)/;
// The server's data reload ends with this; the client's own advancement sync logs it on the Render thread.
const RELOAD =
  /^\[[\d:]+\] \[Worker-ResourceReload-\d+\/INFO\]: Loaded \d+ advancements/;

/**
 * Datapack errors in a `latest.log`, from the last data load only unless `all`.
 *
 * Function errors are logged just after a load's reload marker, registry and recipe errors
 * just before it, so each is assigned to its own load.
 */
export function parseLog(text: string, { all = false } = {}): LogError[] {
  const lines = text.split(/\r?\n/);
  const found: (LogError & { load: number })[] = [];
  let loads = 0;
  for (let i = 0; i < lines.length; i++) {
    if (RELOAD.test(lines[i])) {
      loads++;
      continue;
    }
    const match = ENTRY.exec(lines[i]);
    if (!match || !PACK_ERROR.test(match[2])) continue;
    const body: string[] = [];
    for (let j = i + 1; j < lines.length && !lines[j].startsWith("["); j++) {
      const line = lines[j].trim();
      if (!line || line.startsWith("at ") || /^\.\.\. \d+ more$/.test(line)) continue;
      // `java.lang.X: msg` / `Caused by: X: msg` -> msg
      const msg = line.replace(
        /^(Caused by: )?(([\w$]+\.)+[\w$]+(Exception|Error): )+/,
        "",
      );
      if (!body.includes(msg)) body.push(msg);
    }
    const fn = /^Failed to load function (\S+)/.exec(match[2])?.[1];
    const parsed = /Whilst parsing command on line (\d+): (.*)$/.exec(
      body.join("\n"),
    );
    found.push({
      load: fn ? loads : loads + 1,
      time: match[1],
      ...(fn && { fn }),
      ...(parsed && { line: Number(parsed[1]) }),
      message: parsed ? parsed[2] : [match[2], ...body].join("\n"),
    });
  }
  // A clean last reload hides older errors; a failed one (no marker yet) counts as newer.
  const last = Math.max(loads, ...found.map((entry) => entry.load));
  return found
    .filter((entry) => all || entry.load === last)
    .map(({ load: _, ...e }) => e);
}
