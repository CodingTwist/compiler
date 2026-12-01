import { describe, it, expect } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import { Datapack } from "../../ir/datapack";
import { v26_3 } from "../../../versions/profiles";
import { writeResourcePack } from "./resource-pack";

describe("dp.postEffect", () => {
  it("returns the id, and the write fails when its json is missing", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "helix-rp-"));
    const assets = path.join(tmp, "assets");
    fs.mkdirSync(path.join(assets, "t", "post_effect"), { recursive: true });
    fs.writeFileSync(path.join(assets, "t", "post_effect", "roll.json"), "{}");

    const dp = new Datapack("t", v26_3).addAssets(assets);
    expect(dp.postEffect("roll").render()).toBe("t:roll");
    await writeResourcePack(dp, path.join(tmp, "out"));

    dp.postEffect("rol");
    await expect(writeResourcePack(dp, path.join(tmp, "out"))).rejects.toThrow(
      "t:rol",
    );
    fs.rmSync(tmp, { recursive: true });
  });
});

describe("dp.texture", () => {
  it("returns the id, and the write fails when its png is missing", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "helix-rp-"));
    const assets = path.join(tmp, "assets");
    fs.mkdirSync(path.join(assets, "t", "textures", "item"), {
      recursive: true,
    });
    fs.writeFileSync(
      path.join(assets, "t", "textures", "item", "wand.png"),
      "",
    );

    const dp = new Datapack("t", v26_3).addAssets(assets);
    expect(dp.texture("item/wand").render()).toBe("t:item/wand");
    await writeResourcePack(dp, path.join(tmp, "out"));

    dp.texture("item/wnad");
    await expect(writeResourcePack(dp, path.join(tmp, "out"))).rejects.toThrow(
      "t:item/wnad",
    );
    fs.rmSync(tmp, { recursive: true });
  });
});
