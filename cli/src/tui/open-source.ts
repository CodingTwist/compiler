// Opens a finding's TS line (`file:line:col`) in the editor.
import { spawn } from "child_process";
import path from "path";

/**
 * Opens `source` in `$HELIX_EDITOR` (default `code`); returns the status line.
 * `failed` gets a message later if the editor can't be started.
 */
export function openSource(
  root: string,
  source: string | undefined,
  failed: (msg: string) => void,
): string {
  const match = source && /^(.*):(\d+):(\d+)$/.exec(source);
  if (!match) return "no TS line for this row (build with debug.sources)";
  // `@twine/src/x.ts` is under that package's folder, linked into node_modules.
  const pkg = /^@([^/]+)\/(.*)$/.exec(match[1]);
  const abs = pkg
    ? path.join(root, "node_modules", pkg[1], pkg[2])
    : path.resolve(root, match[1]);
  const editor = process.env.HELIX_EDITOR ?? "code";
  spawn(editor, ["-g", `${abs}:${match[2]}:${match[3]}`], {
    detached: true,
    stdio: "ignore",
  })
    .on("error", () =>
      failed(`couldn't run ${editor} (set HELIX_EDITOR): ${abs}:${match[2]}`),
    )
    .unref();
  return `opened ${abs}:${match[2]}`;
}
