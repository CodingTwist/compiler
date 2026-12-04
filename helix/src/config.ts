// The `helix.config.ts` contract: the pack describes itself, and helix creates, builds and
// writes it.
import type { Datapack } from "./core/ir/datapack";
import type { RuntimeTarget } from "./core/ir/target";
import type { DebugOptions } from "./core/debug/sources";
import type { OptimizeOptions } from "./core/ir/datapack";
import type { VersionProfile } from "./versions/profile";
import type { FunctionLayout } from "./core/private-fn";

export type BuildMode = "dev" | "prod";

export interface HelixConfig {
  name: string;
  /** Minecraft version. Set it here or in the entry's `definePack({ version }, ...)`, not both. */
  version?: VersionProfile;
  /** Module (relative to the config) whose default export is a {@link PackEntry}. */
  entry: string;
  /** Runtimes to build. Default `["vanilla"]`; others write to `<out>-<target>`. */
  targets?: RuntimeTarget[];
  /**
   * The Minecraft instance to build into. When `dir` is set, the datapack goes to
   * `<dir>/saves/<world>/datapacks/<name>`, the resource pack (if the pack has assets) to
   * `<dir>/resourcepacks/<name>`, and `helix profile`/`log`/`worlds` read from there.
   *
   * Leave `dir` unset (e.g. `process.env.MINECRAFT_DIR` in CI) to fall back to `out`;
   * `--out` overrides both and `--world` overrides `world`.
   */
  minecraft?: {
    /** The `.minecraft` folder, relative to the config; `~` is allowed. */
    dir?: string;
    /** World save folder name under `saves/`, e.g. "Test". */
    world?: string;
  };
  /**
   * Output folders, relative to the config, used when no `minecraft.dir` is set. A
   * `datapack` path ending in `.zip` is zipped. Default `out/<name>`; `resourcePack` is
   * only written when set.
   */
  out?: { datapack?: string; resourcePack?: string };
  /**
   * World save folder, where `helix profile` finds dumps, when no `minecraft.dir` is set.
   * Default: two levels above `out.datapack`.
   */
  world?: string;
  /** Debug source tracking, applied to dev builds only. */
  debug?: DebugOptions;
  /** Output optimization passes, applied in every mode. Turn one off to debug its output. */
  optimize?: OptimizeOptions;
  /** Where private functions go: one `zzzprivate/` tree (`split`, default) or `<owner>/zzz/` (`beside`). */
  layout?: FunctionLayout;
  /**
   * Extra packs built beside this one, each with its own entry and namespace. They share every
   * other setting. `dev` packs are left out of `--prod` builds, so they never ship.
   */
  packs?: ExtraPack[];
}

/** A second pack in the same project, e.g. build tools that aren't shipped. */
export interface ExtraPack {
  /** The pack's namespace and folder name; must differ from every other pack's. */
  name: string;
  /** Module (relative to the config) whose default export is a {@link PackEntry}. */
  entry: string;
  /** Skip this pack in `--prod` builds. */
  dev?: boolean;
  /** Datapack folder, relative to the config. Default: `<name>` beside the main pack's folder. */
  out?: { datapack?: string };
}

export interface BuildInfo {
  mode: BuildMode;
  target: RuntimeTarget;
  /** Names from `--only`. helix ignores them; the pack decides what they select. */
  only?: string[];
}

/** A pack's authoring body: fill `dp`, which helix created from the config. */
export type PackEntry = ((
  dp: Datapack,
  build: BuildInfo,
) => void | Promise<void>) &
  PackOptions;

/** Build settings a pack entry may declare itself instead of in `helix.config.ts`. */
export interface PackOptions {
  version?: VersionProfile;
}

/** Identity helper so `helix.config.ts` gets type checking. */
export const defineConfig = (config: HelixConfig): HelixConfig => config;

/** Types a pack entry; `definePack({ version }, entry)` also sets its version. */
export function definePack(entry: PackEntry): PackEntry;
export function definePack(options: PackOptions, entry: PackEntry): PackEntry;
export function definePack(
  first: PackOptions | PackEntry,
  entry?: PackEntry,
): PackEntry {
  if (typeof first === "function") return first;
  // A copy, so one body can be defined for several versions.
  return Object.assign(
    (dp: Datapack, build: BuildInfo) => entry!(dp, build),
    first,
  );
}
