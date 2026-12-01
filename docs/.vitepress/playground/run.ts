// The in-browser compile core - the client-side twin of the build-time
// `compile-helix.mjs` plugin. It bundles the user's files with esbuild-wasm
// (see bundle.mjs), runs them against `helix/browser` (the disk-free entry) and
// returns the emitted datapack files. Code that works on a docs page works here
// unchanged.
import * as esbuild from "esbuild-wasm";
// Vite resolves this to the shipped wasm binary's URL.
import wasmURL from "esbuild-wasm/esbuild.wasm?url";
import * as helix from "@helix-mc/helix/browser";
import type { RawProfile, VersionProfile } from "@helix-mc/helix/browser";
import { bundle, evaluate } from "./bundle.mjs";
import { VERSION_FILES, VERSIONS } from "./versions";
import { mapSourceComments } from "./source-lines";

const BASE = import.meta.env.BASE_URL; // honours a deployed sub-path base

let esbuildReady: Promise<void> | null = null;
function initEsbuild(): Promise<void> {
  if (!esbuildReady)
    esbuildReady = esbuild.initialize({ wasmURL, worker: true });
  return esbuildReady;
}

const profileCache = new Map<string, VersionProfile>();
async function loadProfile(name: string): Promise<VersionProfile> {
  const cached = profileCache.get(name);
  if (cached) return cached;
  const res = await fetch(
    `${BASE}versions/${VERSION_FILES[name as keyof typeof VERSION_FILES]}`,
  );
  if (!res.ok) throw new Error(`could not load version data for ${name}`);
  // Bracket access (not `helix.profileFromRaw`): helix's dist is CommonJS, and a
  // dotted read on a namespace import of a CJS module trips a Rollup
  // "not exported" false-positive.
  const profileFromRaw = (helix as Record<string, unknown>)[
    "profileFromRaw"
  ] as (raw: RawProfile) => VersionProfile;
  const profile = profileFromRaw((await res.json()) as RawProfile);
  profileCache.set(name, profile);
  return profile;
}

export interface CompileOk {
  ok: true;
  files: [string, string][];
}
export interface CompileErr {
  ok: false;
  error: string;
}
export type CompileResult = CompileOk | CompileErr;

export interface BuildFlags {
  /** helix `optimize` passes to override, e.g. `{ group: false }`; these win over any the code sets. */
  optimize?: Record<string, boolean>;
  /** `debug.comments`: `# <file>.ts:<line>` above each command. */
  comments?: boolean;
}

const H = helix as Record<string, any>;
let framesIgnored = false;

/**
 * Bundles and runs `sources` (file name to TypeScript), returning the emitted
 * `[path, contents]` files or a readable error. `main.ts` must leave a top-level `dp`.
 */
export async function compile(
  sources: Record<string, string>,
  flags: BuildFlags = {},
): Promise<CompileResult> {
  try {
    await initEsbuild();
    const { code, map } = await bundle(esbuild, sources, {
      sourcemap: flags.comments,
    });

    // Fetch only the version profiles the code actually names.
    const all = Object.values(sources).join("\n");
    const needed = VERSIONS.filter((v) => new RegExp(`\\b${v}\\b`).test(all));
    const profiles = Object.fromEntries(
      await Promise.all(
        needed.map(async (v) => [v, await loadProfile(v)] as const),
      ),
    );

    // CJS interop adds `default`/`__esModule`; neither is a name the code means.
    const api: Record<string, unknown> = { ...profiles };
    for (const k of Object.keys(helix))
      if (/^[A-Za-z_$][\w$]*$/.test(k) && k !== "default" && k !== "__esModule")
        api[k] = H[k];

    if (flags.comments) {
      // Every served script is helix or the runner; only the eval'd user code counts as author.
      if (!framesIgnored) H["ignoreSourceFrames"](`${location.origin}/`);
      framesIgnored = true;
      // Hand the code a Datapack that turns comments on, since tracking must start at construction.
      const Base = H["Datapack"];
      api.Datapack = class extends Base {
        constructor(
          name: string,
          version: unknown,
          target?: unknown,
          opts: any = {},
        ) {
          super(name, version, target, {
            ...opts,
            debug: { ...opts.debug, comments: true },
          });
        }
      };
    }

    const require = (id: string) => {
      // Bare "helix" keeps share links from before the @helix-mc rename working.
      if (/^(@helix-mc\/)?helix(\/browser)?$/.test(id)) return api;
      throw new Error(`Only helix can be imported here, not "${id}".`);
    };
    // helix's exports are also free names, so code without imports still runs.
    const dp = evaluate(code, require, api) as any;
    // Playground toggles win over any `optimize` the code passed; all are read at build time.
    dp.optimize = { ...dp.optimize, ...flags.optimize };
    const files = [...H["buildDatapack"](dp)] as [string, string][];
    return {
      ok: true,
      files: flags.comments && map ? mapSourceComments(files, map) : files,
    };
  } catch (err) {
    return { ok: false, error: errorText(err) };
  }
}

/** esbuild's errors carry file and line; others are just their message. */
function errorText(err: unknown): string {
  const errors = (
    err as {
      errors?: { text: string; location?: { file: string; line: number } }[];
    }
  )?.errors;
  // HelixBuildError has `errors` too, but no `text`; its message already lists them.
  if (errors?.length && errors.every((e) => typeof e.text === "string"))
    return errors
      .map(
        (e) =>
          (e.location
            ? `${e.location.file.replace(/^pg:/, "")}:${e.location.line}: `
            : "") + e.text,
      )
      .join("\n");
  return err instanceof Error ? err.message : String(err);
}
