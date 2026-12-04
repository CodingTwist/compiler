// Loads a pack from `helix.config.ts` and creates one Datapack per target. Needs a TS
// loader (tsx or vitest).
import fs from "fs";
import path from "path";
import { pathToFileURL } from "url";
import { Datapack } from "@helix-mc/helix";
import type {
  BuildMode,
  DebugOptions,
  HelixConfig,
  OptimizeOptions,
  PackEntry,
  RuntimeTarget,
  VersionProfile,
} from "@helix-mc/helix";
import { hasAssets } from "@helix-mc/helix/internal";
import {
  minecraftTarget,
  resolveOut,
  type MinecraftTarget,
} from "./minecraft.js";

export const CONFIG_FILE = "helix.config.ts";

export interface LoadedPack {
  /** The pack's name: `config.name`, or an extra pack's. */
  name: string;
  target: RuntimeTarget;
  dp: Datapack;
  /** Absolute output folders for this target. */
  out: { datapack: string; resourcePack?: string };
}

export interface LoadResult {
  config: HelixConfig;
  root: string;
  packs: LoadedPack[];
  /** The instance and world from `minecraft.dir`, if set. */
  minecraft?: MinecraftTarget;
}

/** A module's default export, unwrapping any CJS interop `default` layers. */
async function importDefault<T>(file: string): Promise<T> {
  let mod = (await import(pathToFileURL(file).href)) as { default?: unknown };
  while (mod && typeof mod === "object" && "default" in mod)
    mod = mod.default as typeof mod;
  return mod as T;
}

export async function loadPack(opts: {
  root?: string;
  mode: BuildMode;
  target?: RuntimeTarget;
  /** Overrides `config.debug`, in any mode. */
  debug?: DebugOptions;
  /** Overrides the config/entry version, e.g. from `--version`. */
  version?: VersionProfile;
  /** Merged over `config.optimize`, e.g. from `--no-inline`/`--no-group`/`--no-unroll`. */
  optimize?: OptimizeOptions;
  /** Passed to the entry as `build.only`, e.g. from `--only`. */
  only?: string[];
  /** Builds only these packs, by name, e.g. from `--pack`. */
  pack?: string[];
  /** Overrides every output folder, e.g. from `--out` in CI. */
  out?: string;
  /** Overrides `minecraft.world`, e.g. from `--world`. */
  world?: string;
}): Promise<LoadResult> {
  const root = path.resolve(opts.root ?? process.cwd());
  const configFile = path.join(root, CONFIG_FILE);
  if (!fs.existsSync(configFile))
    throw new Error(`helix: no ${CONFIG_FILE} in ${root}`);
  const envFile = path.join(root, ".env");
  if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

  const config = await importDefault<HelixConfig>(configFile);
  const minecraft = minecraftTarget(config, root, opts.world);
  const mainOut = resolveOut(config, root, minecraft, opts.out);
  const extras = config.packs ?? [];
  const names = [config.name, ...extras.map((extra) => extra.name)];
  const duplicate = names.find((name, i) => names.indexOf(name) !== i);
  if (duplicate)
    throw new Error(`helix: two packs are named "${duplicate}" - the name is the namespace`);
  for (const name of opts.pack ?? []) {
    if (!names.includes(name))
      throw new Error(`helix: unknown --pack "${name}" - packs: ${names.join(", ")}`);
  }

  const selected = [
    { ...config, out: undefined, dev: false },
    ...extras.map((extra) => ({ ...config, out: undefined, ...extra })),
  ].filter(
    (pack) =>
      !(pack.dev && opts.mode === "prod") &&
      (!opts.pack || opts.pack.includes(pack.name)),
  );
  // --out names one folder; with several packs each gets a subfolder of it.
  const outFlag = (name: string) =>
    opts.out && selected.length > 1 ? path.join(opts.out, name) : opts.out;

  const targets = opts.target ? [opts.target] : (config.targets ?? ["vanilla"]);
  const packs: LoadedPack[] = [];
  for (const pack of selected) {
    const isMain = pack.name === config.name;
    const entry = await importDefault<PackEntry>(path.resolve(root, pack.entry));
    if (typeof entry !== "function") {
      throw new Error(
        `helix: ${pack.entry} must default-export a pack function (dp, build) => void`,
      );
    }
    if (entry.version && config.version) {
      throw new Error(
        `helix: version is set in both ${CONFIG_FILE} and ${pack.entry} - keep one`,
      );
    }
    const version = opts.version ?? entry.version ?? config.version;
    if (!version)
      throw new Error(
        `helix: no version - set it in ${CONFIG_FILE} or definePack({ version }, ...)`,
      );

    const out = isMain
      ? resolveOut(config, root, minecraft, outFlag(pack.name))
      : {
          ...resolveOut(pack, root, minecraft, outFlag(pack.name)),
          // Extra packs sit beside the main one and carry no resource pack.
          ...(!opts.out && !minecraft && {
            datapack: pack.out?.datapack
              ? path.resolve(root, pack.out.datapack)
              : path.join(path.dirname(mainOut.datapack), pack.name),
          }),
          resourcePack: undefined,
          resourcePackIfAssets: undefined,
        };
    for (const target of targets) {
      const suffix = target === "vanilla" ? "" : `-${target}`;
      const dp = new Datapack(pack.name, version, target, {
        debug: opts.debug ?? (opts.mode === "dev" ? config.debug : undefined),
        optimize: { ...config.optimize, ...opts.optimize },
        layout: config.layout,
      });
      await entry(dp, { mode: opts.mode, target, only: opts.only });
      packs.push({
        name: pack.name,
        target,
        dp,
        out: {
          datapack: out.datapack + suffix,
          // The resource pack is client assets, identical across targets.
          resourcePack:
            out.resourcePackIfAssets && !hasAssets(dp)
              ? undefined
              : out.resourcePack,
        },
      });
    }
  }
  return { config, root, packs, minecraft };
}

/**
 * Where `helix profile` looks for dumps: the minecraft world, else `config.world`, else
 * two above the datapack.
 */
export function worldDir({
  config,
  root,
  minecraft,
  packs,
}: LoadResult): string {
  if (minecraft) return minecraft.world;
  return config.world
    ? path.resolve(root, config.world)
    : path.resolve(packs[0].out.datapack, "../..");
}
