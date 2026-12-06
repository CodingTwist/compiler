// `helix <command>`: build, dev, report, profile or validate the pack in the working
// directory.
import fs from "fs";
import path from "path";
import { parseArgs } from "util";
import type { ProfileDump, RuntimeTarget, VersionProfile } from "@helix-mc/helix";
import {
  authorFrame,
  HelixBuildError,
  RUNTIME_TARGETS,
  versionProfiles,
  type BuildProblem,
} from "@helix-mc/helix/internal";
import { formatCostReport } from "./report/cost.js";
import { formatProfileReport } from "./report/profile.js";
import { dumpTime, latestProfile, PROFILE_DIR } from "./report/profile-file.js";
import { loadPack, worldDir, type LoadResult } from "./load.js";
import { changedKinds, worldLoadFiles } from "./world-load.js";
import { listWorlds, parseLog } from "./minecraft.js";

/** Looks up a known {@link VersionProfile} by its human id, e.g. "1.21.4". */
function versionById(id: string): VersionProfile {
  const found = knownVersions().find((known) => known.id === id);
  if (!found) {
    throw new Error(
      `helix: unknown --version "${id}" - known versions: ${knownVersions()
        .map((known) => known.id)
        .join(", ")}`,
    );
  }
  return found;
}

function knownVersions(): VersionProfile[] {
  return Object.values(versionProfiles);
}

// Colour only on a terminal; the codes are noise in files and pipes.
const color = !!process.stdout.isTTY && !process.env.NO_COLOR;

const USAGE = `usage: helix <command> [options]

  build [--prod]          write the datapack (and resource pack, if configured)
  dev                     build, then rebuild when files change
  report [--strict]       per-tick cost report; interactive in a terminal, --plain prints it;
                          --strict prints and exits 1 on warnings/lints
                          --json prints findings with their TS source lines (for editors)
  profile [dump.json]     measured profile from the newest /helixprof dump (or the given one);
                          interactive in a terminal, follows new dumps; --plain prints it
  validate                check emitted JSON against the vanilla schema
  worlds                  list the minecraft.dir instance's worlds (* = the one built into)
  log [--all]             datapack load errors from the game's latest.log, with TS lines;
                          only the last /reload unless --all
  versions                list known Minecraft versions (for --version)

  --out <path>            write the datapack here instead (CI); .zip zips
  --world <name>          build into this world of minecraft.dir instead of the config's
  --target <t>            build only this runtime target
  --pack <name>           build only this pack (the config's name or one of its packs); repeatable
  --only <name>           passed to the pack as build.only (twine: build only these modules); repeatable
  --prod                  prod mode (debug off, twine prunes dev modules)
  --version <id>          force a Minecraft version, e.g. "1.21.4" (overrides the config)
  --no-inline             disable inlining one-command and once-called functions
  --no-unroll             keep fixed-count loops as loops
  --no-group              disable the execute-prefix grouping pass
  --comments              write "# <file>:<line>" source comments above commands
  --no-comments           strip them, even if helix.config.ts turns them on`;

/** Runs a CLI invocation; resolves to the process exit code. */
export async function runCli(argv: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      prod: { type: "boolean" },
      strict: { type: "boolean" },
      json: { type: "boolean" },
      target: { type: "string" },
      only: { type: "string", multiple: true },
      pack: { type: "string", multiple: true },
      version: { type: "string" },
      "no-inline": { type: "boolean" },
      "no-group": { type: "boolean" },
      "no-unroll": { type: "boolean" },
      comments: { type: "boolean" },
      "no-comments": { type: "boolean" },
      out: { type: "string" },
      world: { type: "string" },
      all: { type: "boolean" },
      plain: { type: "boolean" },
      help: { type: "boolean", short: "h" },
    },
  });
  const [command, arg] = positionals;
  if (values.help || !command) {
    console.log(USAGE);
    return command || values.help ? 0 : 1;
  }
  const mode = values.prod ? "prod" : "dev";
  if (
    values.target &&
    !RUNTIME_TARGETS.includes(values.target as RuntimeTarget)
  ) {
    console.error(
      `helix: unknown --target "${values.target}" - expected one of ${RUNTIME_TARGETS.join(", ")} (for a Minecraft version, use --version)`,
    );
    return 1;
  }
  const target = values.target as RuntimeTarget | undefined;
  const version = values.version ? versionById(values.version) : undefined;
  const optimize = {
    ...(values["no-inline"] ? { inline: false } : {}),
    ...(values["no-group"] ? { group: false } : {}),
    ...(values["no-unroll"] ? { unroll: false } : {}),
  };
  const debug = values.comments
    ? { comments: true }
    : values["no-comments"]
      ? { sources: false, comments: false }
      : undefined;
  const only = values.only;
  const where = { out: values.out, world: values.world, pack: values.pack };
  const load = () =>
    loadPack({ mode, target, version, optimize, debug, only, ...where });
  // Source tracking is forced on so every finding carries its TS line.
  const reportJson = async (strict?: boolean) => {
    // Pack code that logs must not corrupt the JSON on stdout.
    const out = console.log;
    console.log = console.error;
    let warned = false;
    let failed = false;
    // A broken build still prints JSON, so the editor can show each error on its line.
    const errorsOf = (err: unknown): BuildProblem[] => {
      failed = true;
      if (err instanceof HelixBuildError) return [...err.errors];
      const error = err instanceof Error ? err : new Error(String(err));
      return [{ message: error.message, source: authorFrame(error.stack ?? "") }];
    };
    const empty = { lints: [], warnings: [], staleAllows: [] };
    let result;
    try {
      const { root, packs } = await loadPack({
        mode,
        target,
        version,
        optimize,
        only,
        debug: { sources: true },
        ...where,
      });
      result = {
        root,
        packs: packs.map(({ name, target, dp }) => {
          try {
            const { lints, warnings, staleAllows } = dp.report();
            warned =
              warnings.length + lints.length + staleAllows.length > 0 || warned;
            return { name, target, errors: [], lints, warnings, staleAllows };
          } catch (err) {
            return { name, target, errors: errorsOf(err), ...empty };
          }
        }),
      };
    } catch (err) {
      // The pack's own code threw while loading.
      result = {
        root: process.cwd(),
        packs: [
          { target: target ?? "vanilla", errors: errorsOf(err), ...empty },
        ],
      };
    } finally {
      console.log = out;
    }
    console.log(JSON.stringify(result));
    return failed || (strict && warned) ? 1 : 0;
  };

  switch (command) {
    case "versions":
      for (const known of knownVersions()) console.log(known.id);
      return 0;
    case "build":
    case "dev":
      return build(await load());
    case "report": {
      if (values.json) return reportJson(values.strict);
      const loaded = await load();
      if (interactive(values.plain) && !values.strict && loaded.packs.length === 1)
        return openTui(loaded, "report");
      let warned = false;
      for (const { dp } of loaded.packs) {
        const report = dp.report();
        console.log(formatCostReport(report, { color }));
        warned =
          report.warnings.length + report.lints.length + report.staleAllows.length > 0 ||
          warned;
      }
      return values.strict && warned ? 1 : 0;
    }
    case "profile":
      return profile(await load(), arg, values.plain);
    case "validate":
      return validate(await load());
    case "worlds":
      return worlds(await load());
    case "log":
      return log(await load(), values.all);
    default:
      console.error(`helix: unknown command "${command}"\n\n${USAGE}`);
      return 1;
  }
}

async function build({ packs }: LoadResult): Promise<number> {
  for (const { name, target, dp, out } of packs) {
    const zip = out.datapack.endsWith(".zip");
    const before = zip ? undefined : worldLoadFiles(out.datapack);
    await dp.writeDatapack(out.datapack, { zip });
    const changed = before
      ? changedKinds(before, worldLoadFiles(out.datapack))
      : [];
    if (changed.length) {
      console.warn(
        `[${name}:${target}] ${changed.join(", ")} changed - /reload can't load these, rejoin the world`,
      );
    }
    if (out.resourcePack) await dp.writeResourcePack(out.resourcePack);
    const rp = out.resourcePack
      ? `  (+ resource pack -> ${out.resourcePack})`
      : "";
    console.log(`[${name}:${target}] datapack -> ${out.datapack}${rp}`);
  }
  return 0;
}

async function profile(
  loaded: LoadResult,
  dumpFile?: string,
  plain?: boolean,
): Promise<number> {
  if (interactive(plain)) return openTui(loaded, "profile", dumpFile);
  const world = worldDir(loaded);
  const found = dumpFile
    ? {
        file: dumpFile,
        dump: JSON.parse(fs.readFileSync(dumpFile, "utf8")) as ProfileDump,
      }
    : latestProfile(world);
  if (!found) {
    console.error(
      `helix: no profile dump in ${world}/${PROFILE_DIR} - run /helixprof run in game`,
    );
    return 1;
  }
  console.log(`${found.file}  ${dumpTime(found.file)}`);
  for (const { dp } of loaded.packs)
    console.log(formatProfileReport(dp.profileReport(found.dump), { color }));
  return 0;
}

/** True when both ends are a terminal and `--plain` wasn't asked for. */
function interactive(plain?: boolean): boolean {
  return !plain && !!process.stdout.isTTY && !!process.stdin.isTTY;
}

async function openTui(loaded: LoadResult, view: "report" | "profile", file?: string) {
  const { runTui } = await import("./tui/index.js");
  // ponytail: first pack only; packs share a world, so pick one with --pack.
  return runTui({
    dp: loaded.packs[0].dp,
    root: loaded.root,
    worldDir: worldDir(loaded),
    view,
    file,
  });
}

async function validate({ packs }: LoadResult): Promise<number> {
  const { validateDatapack, formatMcdocDiagnostics } = await import("@helix-mc/helix");
  let errors = false;
  for (const { dp } of packs) {
    const problems = await validateDatapack(dp);
    console.log(formatMcdocDiagnostics(problems));
    errors = problems.some((problem) => problem.severity === "error") || errors;
  }
  return errors ? 1 : 0;
}

function worlds({ minecraft, packs }: LoadResult): number {
  if (!minecraft) {
    console.error("helix: worlds needs minecraft.dir in helix.config.ts");
    return 1;
  }
  for (const world of listWorlds(minecraft.dir)) {
    const mark =
      path.join(minecraft.dir, "saves", world.name) === minecraft.world ? "*" : " ";
    const names = [...new Set(packs.map((pack) => pack.name))];
    const found = names.filter((name) => world.datapacks.includes(name));
    const installed = found.length ? `${found.join(", ")} installed, ` : "";
    console.log(`${mark} ${world.name}  (${installed}played ${ago(world.playedMs)})`);
  }
  return 0;
}

function ago(ms: number): string {
  const mins = Math.round((Date.now() - ms) / 60000);
  if (mins < 60) return `${mins}m ago`;
  if (mins < 48 * 60) return `${Math.round(mins / 60)}h ago`;
  return `${Math.round(mins / 1440)}d ago`;
}

/** Prints the game's datapack load errors, each with its command and TS line; exits 1 on any. */
function log({ minecraft, packs }: LoadResult, all?: boolean): number {
  if (!minecraft) {
    console.error("helix: log needs minecraft.dir in helix.config.ts");
    return 1;
  }
  const file = path.join(minecraft.dir, "logs", "latest.log");
  if (!fs.existsSync(file)) {
    console.error(`helix: no ${file} - start the game first`);
    return 1;
  }
  const color = !!process.stdout.isTTY && !process.env.NO_COLOR;
  const paint = (code: string) => (text: string) =>
    color ? `\x1b[${code}m${text}\x1b[0m` : text;
  const [red, cyan, dim, green] = ["31", "36", "2", "32"].map(paint);
  const errors = parseLog(fs.readFileSync(file, "utf8"), { all });
  if (!errors.length) {
    console.log(green(`no datapack errors${all ? "" : " in the last load"}`));
    return 0;
  }
  // Read the installed packs, not a rebuild: line numbers are from what the game loaded.
  const sourceMaps = new Map<string, Record<string, Record<string, string>>>();
  const sourcesOf = (pack: string) => {
    if (!sourceMaps.has(pack)) {
      try {
        sourceMaps.set(pack, JSON.parse(fs.readFileSync(path.join(pack, "helix-sources.json"), "utf8")));
      } catch {
        sourceMaps.set(pack, {}); // built without debug sources: errors show without a TS line
      }
    }
    return sourceMaps.get(pack)!;
  };
  for (const error of errors) {
    const at = error.fn ? `${error.fn}${error.line ? `:${error.line}` : ""}` : "datapack";
    console.log(`${dim(`[${error.time}]`)} ${cyan(at)}  ${red(error.message)}`);
    if (!error.fn || !error.line) continue;
    const [ns, fnPath] = error.fn.split(":");
    // A pack's namespace is its name; an error elsewhere is looked up in the main pack.
    const pack = (packs.find(({ dp }) => dp.name === ns) ?? packs[0]).out.datapack;
    const mcf = path.join(pack, "data", ns, "function", `${fnPath}.mcfunction`);
    const command = fs.existsSync(mcf)
      ? fs.readFileSync(mcf, "utf8").split(/\r?\n/)[error.line - 1]
      : undefined;
    if (command) console.log(dim(`    ${command.trim()}`));
    const owner = packs.some(({ dp }) => dp.name === ns);
    const source = owner ? sourcesOf(pack)[fnPath]?.[error.line] : undefined;
    if (source) console.log(dim(`    ↳ ${source}`));
  }
  return 1;
}
