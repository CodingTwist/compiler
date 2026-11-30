import { describe, it, expect } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import { Datapack } from "../../ir/datapack";
import { v26_3 } from "../../../versions/profiles";
import { writeDatapack } from "./datapack";

describe("dp.template", () => {
  it("accepts shipped templates and fails on a missing one", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "helix-dp-"));
    const structures = path.join(tmp, "structures");
    fs.mkdirSync(structures);
    fs.writeFileSync(path.join(structures, "cog.nbt"), "");

    const dp = new Datapack("t", v26_3).addStructures(structures);
    expect(dp.template("cog").render()).toBe("t:cog");
    dp.template("other:thing"); // another namespace can't be shipped here, so it isn't checked
    writeDatapack(dp, path.join(tmp, "out"));

    dp.template("cgo");
    expect(() => writeDatapack(dp, path.join(tmp, "out"))).toThrow("t:cgo");
    fs.rmSync(tmp, { recursive: true });
  });

  it("is unchecked when the pack ships no structures", () => {
    const dp = new Datapack("t", v26_3);
    dp.template("anything");
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "helix-dp-"));
    writeDatapack(dp, path.join(tmp, "out"));
    fs.rmSync(tmp, { recursive: true });
  });
});

describe("dp.storage", () => {
  it("namespaces a bare name with the pack", () => {
    const dp = new Datapack("t", v26_3);
    expect(dp.storage("state").render()).toBe("t:state");
    expect(dp.storage("other:x").render()).toBe("other:x");
  });
});
