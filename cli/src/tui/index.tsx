// The interactive `helix report` and `helix profile`: one app, `v` switches views.
// Report groups warnings by the TS line behind them; profile walks a /helixprof dump's call
// tree, compares it with the previous dump and follows new ones.
//
//   helix report             opens on the report
//   helix profile            opens on the newest dump, following new ones
//   helix profile dump.json  that dump, compared with the one before it
//   --plain                  the printed report instead (also when not a TTY)
import fs from "fs";
import path from "path";
import { render } from "ink";
import type { CostReport, Datapack, ProfileDump } from "@helix-mc/helix";
import { dumpTime, listProfiles, PROFILE_DIR } from "../report/profile-file.js";
import { App, type View } from "./App.js";
import { openSource } from "./open-source.js";
import { root as profileRoot, type Data } from "./profile/model.js";
import { root as reportRoot } from "./report/model.js";

/** Runs the TUI until the user quits; resolves to the exit code. */
export async function runTui(opts: {
  dp: Datapack;
  root: string;
  worldDir: string;
  view: View;
  /** A dump to pin to; otherwise the newest, following new ones. */
  file?: string;
}): Promise<number> {
  const { dp, root, worldDir } = opts;
  const dumpDir = path.join(worldDir, PROFILE_DIR);
  const read = (file: string): Data => {
    const dump = JSON.parse(fs.readFileSync(file, "utf8")) as ProfileDump;
    return { dump, report: dp.profileReport(dump), ns: dp.name };
  };
  let file = opts.file ? path.resolve(opts.file) : listProfiles(worldDir)[0];
  const load = (dumpFile: string) => {
    file = dumpFile;
    const all = listProfiles(worldDir);
    const previous = all.indexOf(dumpFile) >= 0 ? all[all.indexOf(dumpFile) + 1] : undefined;
    return {
      data: { now: read(dumpFile), prev: previous ? read(previous) : undefined },
      status: `${dumpTime(dumpFile)}${previous ? `, Δ vs ${dumpTime(previous)}` : ", no earlier dump to compare"}`,
    };
  };

  const profileState = profileRoot();
  const reportState = reportRoot();
  let shown = file ? load(file) : undefined;
  let costReport: CostReport | undefined;
  // Errors from the editor arrive after the key, so they redraw as the status line.
  const opened = (source: string | undefined) =>
    openSource(root, source, (msg) => {
      if (shown) shown.status = msg;
      draw();
    });

  const app = () => (
    <App
      view={opts.view}
      report={() => ({
        report: (costReport ??= dp.report()),
        state: reportState,
        onEffect: (_effect, row) => opened(row?.source),
      })}
      profile={
        shown && {
          data: shown.data,
          status: shown.status,
          state: profileState,
          onEffect: (effect, row) => {
            if (effect === "open") return opened(row?.source);
            shown = load(opts.file ? file! : (listProfiles(worldDir)[0] ?? file!));
            shown.status = `reloaded ${shown.status}`;
            draw();
          },
        }
      }
      noProfile={`no profile dump in ${dumpDir} - run /helixprof run in game${fs.existsSync(dumpDir) ? "; it shows here when written" : ", then reopen"}`}
    />
  );

  // Alternate screen, so quitting gives the terminal back as it was.
  process.stdout.write("\x1b[?1049h");
  const ink = render(app(), { exitOnCtrlC: true });
  const draw = () => ink.rerender(app());

  // Follow new dumps unless pinned to one; wait a moment so a half-written file isn't read.
  let timer: NodeJS.Timeout | undefined;
  const watcher =
    opts.file || !fs.existsSync(dumpDir)
      ? undefined
      : fs.watch(dumpDir, () => {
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
