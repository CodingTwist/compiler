// Interactive `helix profile`: walk the call tree of a dump (per tick or worst tick), compare
// with the previous dump, see what each player did and what ran meanwhile, open the TS line,
// and reload when the mod writes a new dump.
//
//   helix profile            newest dump, follows new ones
//   helix profile dump.json  that dump, compared with the one before it
//   helix profile --plain    the printed report instead (also when not a TTY)
import { spawn } from "child_process";
import fs from "fs";
import path from "path";
import { render } from "ink";
import type { Datapack, ProfileDump } from "@helix-mc/helix";
import { dumpTime, listProfiles, PROFILE_DIR } from "../report/profile-file.js";
import { App } from "./App.js";
import { root as rootState, type Data, type Row } from "./model.js";

export { rowsOf, root, type Data, type ViewState } from "./model.js";
export { press } from "./nav.js";
export { App } from "./App.js";

/** Runs the TUI until the user quits; resolves to the exit code. */
export async function profileTui(opts: {
  dp: Datapack;
  root: string;
  worldDir: string;
  /** A dump to pin to; otherwise the newest, following new ones. */
  file?: string;
}): Promise<number> {
  const { dp, root, worldDir } = opts;
  const read = (file: string): Data => {
    const dump = JSON.parse(fs.readFileSync(file, "utf8")) as ProfileDump;
    return { dump, report: dp.profileReport(dump), ns: dp.name };
  };
  let file = opts.file ? path.resolve(opts.file) : listProfiles(worldDir)[0]!;
  const load = (f: string) => {
    file = f;
    const all = listProfiles(worldDir);
    const p = all.indexOf(f) >= 0 ? all[all.indexOf(f) + 1] : undefined;
    return {
      data: { now: read(f), prev: p ? read(p) : undefined },
      status: `${dumpTime(f)}${p ? `, Δ vs ${dumpTime(p)}` : ", no earlier dump to compare"}`,
    };
  };

  const state = rootState();
  let shown = load(file);
  const onEffect = (
    effect: "quit" | "open" | "reload",
    row: Row | undefined,
  ): string | void => {
    if (effect === "open")
      return open(root, row, (msg) => {
        shown.status = msg;
        draw();
      });
    shown = load(opts.file ? file : (listProfiles(worldDir)[0] ?? file));
    shown.status = `reloaded ${shown.status}`;
    draw();
  };
  const app = () => (
    <App
      data={shown.data}
      status={shown.status}
      state={state}
      onEffect={onEffect}
    />
  );

  // Alternate screen, so quitting gives the terminal back as it was.
  process.stdout.write("\x1b[?1049h");
  const ink = render(app(), { exitOnCtrlC: true });
  const draw = () => ink.rerender(app());

  // Follow new dumps unless pinned to one; wait a moment so a half-written file isn't read.
  let timer: NodeJS.Timeout | undefined;
  const watcher = opts.file
    ? undefined
    : fs.watch(path.join(worldDir, PROFILE_DIR), () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          const newest = listProfiles(worldDir)[0];
          if (!newest || newest === file) return;
          shown = load(newest);
          shown.status = `new dump: ${shown.status}`;
          draw();
        }, 300);
      });

  await ink.waitUntilExit();
  watcher?.close();
  clearTimeout(timer);
  process.stdout.write("\x1b[?1049l");
  return 0;
}

/** Opens the row's TS line in the editor; returns the status line. */
function open(
  root: string,
  r: Row | undefined,
  failed: (msg: string) => void,
): string {
  const m = r?.source && /^(.*):(\d+):(\d+)$/.exec(r.source);
  if (!m) return "no TS line for this row (build with debug.sources)";
  // `@twine/src/x.ts` is under that package's folder, linked into node_modules.
  const pkg = /^@([^/]+)\/(.*)$/.exec(m[1]);
  const abs = pkg
    ? path.join(root, "node_modules", pkg[1], pkg[2])
    : path.resolve(root, m[1]);
  const editor = process.env.HELIX_EDITOR ?? "code";
  spawn(editor, ["-g", `${abs}:${m[2]}:${m[3]}`], {
    detached: true,
    stdio: "ignore",
  })
    .on("error", () =>
      failed(`couldn't run ${editor} (set HELIX_EDITOR): ${abs}:${m[2]}`),
    )
    .unref();
  return `opened ${abs}:${m[2]}`;
}
