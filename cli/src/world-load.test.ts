import { describe, it, expect } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import { changedKinds, worldLoadFiles } from "./world-load.js";

describe("worldLoadFiles", () => {
  it("reports changed world-load kinds and ignores reloadable ones", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "helix-wl-"));
    const put = (rel: string, text: string) => {
      const file = path.join(root, "data", "ns", rel);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, text);
    };
    put("enchantment/a.json", "{}");
    put("function/f.mcfunction", "say 1");
    const before = worldLoadFiles(root);
    expect(changedKinds(before, worldLoadFiles(root))).toEqual([]);

    put("function/f.mcfunction", "say 2");
    put("enchantment/a.json", '{"x":1}');
    put("damage_type/sub/d.json", "{}");
    expect(changedKinds(before, worldLoadFiles(root))).toEqual([
      "damage_type",
      "enchantment",
    ]);
    fs.rmSync(root, { recursive: true, force: true });
  });
});
