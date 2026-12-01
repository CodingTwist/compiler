// Compiles one docs example: reads `{ "main.ts": src, ... }` as JSON on stdin and prints
// the emitted `[path, contents]` files as JSON. compile-helix.mjs runs it in a child
// process, so each example gets a fresh helix and the markdown hook can stay synchronous.
//
//   echo '{"main.ts":"..."}' | node compile-runner.mjs
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import * as esbuild from "esbuild-wasm";
import { bundle, evaluate } from "../playground/bundle.mjs";

const require = createRequire(import.meta.url);
const files = JSON.parse(readFileSync(0, "utf8"));
const { code } = await bundle(esbuild, files);
const dp = evaluate(code, require);
const { buildDatapack } = require("@helix-mc/helix");
process.stdout.write(JSON.stringify([...buildDatapack(dp)]));
