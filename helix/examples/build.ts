// Compiles every example pack and writes its output under out/examples/<name>/.
//
//   npx tsx examples/build.ts
import { readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { Datapack, v26_2, type PackEntry } from "../src";

const root = join(__dirname, "../out/examples");
rmSync(root, { recursive: true, force: true });

void (async () => {
  for (const file of readdirSync(__dirname).filter((f) =>
    /^\d\d-.*\.ts$/.test(f),
  )) {
    const mod = await import(`./${file}`);
    // An example may export several entries (one per version) as `packs`.
    const packs: Record<string, PackEntry> = mod.packs ?? { "": mod.default };
    for (const [suffix, entry] of Object.entries(packs)) {
      const name = file.replace(/\.ts$/, "") + (suffix ? `-${suffix}` : "");
      const dp = new Datapack("example", entry.version ?? v26_2);
      await entry(dp, { mode: "dev", target: "vanilla" });
      await dp.writeDatapack(join(root, name));
      console.log(`${name}: ${dp.files.size} functions`);
    }
  }
})();
