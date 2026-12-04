#!/usr/bin/env node
// helix CLI - see src/run.ts. The command runs inside tsx (its CLI installs both the
// CJS and ESM hooks), so helix.config.ts and the pack entry load straight from source.
// `dev` is `build` under `tsx watch`, which re-runs on any file the pack imports.
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { totalmem } from "node:os";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
if (process.env.HELIX_CLI_CHILD) {
  const { runCli } = await import("../dist/run.js");
  process.exitCode = await runCli(args);
} else {
  const tsx = createRequire(import.meta.url).resolve("tsx/cli");
  const self = fileURLToPath(import.meta.url);
  const argv =
    args[0] === "dev"
      ? [tsx, "watch", "--clear-screen=false", self, "build", ...args.slice(1)]
      : [tsx, self, ...args];
  // Big generated packs need more than Node's default ~4 GB heap; past it, GC takes most of the run.
  // A bigger young generation cuts GC time too (a 250 MB pack built ~25% faster with it).
  // Passed through NODE_OPTIONS so tsx watch's own child process gets them as well.
  const options = process.env.NODE_OPTIONS ?? "";
  const flags = [
    !/max-old-space-size/.test(options) &&
      `--max-old-space-size=${Math.floor(totalmem() / 2 / 2 ** 20)}`,
    !/max-semi-space-size/.test(options) && "--max-semi-space-size=128",
  ].filter(Boolean);
  const child = spawn(process.execPath, argv, {
    stdio: "inherit",
    env: {
      ...process.env,
      NODE_OPTIONS: [options, ...flags].join(" ").trim(),
      HELIX_CLI_CHILD: "1",
    },
  });
  child.on("exit", (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
}
